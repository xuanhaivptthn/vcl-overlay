import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Load environment variables from scripts/.env file
function loadEnv() {
	const envPath = path.join(__dirname, ".env");

	if (fs.existsSync(envPath)) {
		const content = fs.readFileSync(envPath, "utf-8");
		for (const line of content.split(/\r?\n/)) {
			const trimmed = line.trim();
			if (!trimmed || trimmed.startsWith("#")) continue;
			const eqIdx = trimmed.indexOf("=");
			if (eqIdx !== -1) {
				const key = trimmed.slice(0, eqIdx).trim();
				let val = trimmed.slice(eqIdx + 1).trim();
				if (
					(val.startsWith('"') && val.endsWith('"')) ||
					(val.startsWith("'") && val.endsWith("'"))
				) {
					val = val.slice(1, -1);
				}
				if (!process.env[key]) {
					process.env[key] = val;
				}
			}
		}
	}
}

loadEnv();

// Official osu! API v2 client using OAuth 2 Client Credentials Grant
// Documentation: https://docs.ppy.sh/
class OsuApiClient {
	constructor(clientId, clientSecret) {
		this.clientId = clientId;
		this.clientSecret = clientSecret;
		this.accessToken = null;
		this.tokenExpiresAt = 0;
	}

	async fetchWithRetry(url, options = {}, { allowTokenRetry = true } = {}) {
		const maxAttempts = 4;
		for (let attempt = 1; attempt <= maxAttempts; attempt++) {
			const res = await fetch(url, {
				...options,
				signal: AbortSignal.timeout(15000),
			});

			if (res.status === 401 && allowTokenRetry && this.accessToken) {
				this.accessToken = null;
				this.tokenExpiresAt = 0;
				const newToken = await this.getAccessToken();
				const nextHeaders = {
					...(options.headers || {}),
					Authorization: `Bearer ${newToken}`,
				};
				return this.fetchWithRetry(
					url,
					{ ...options, headers: nextHeaders },
					{ allowTokenRetry: false },
				);
			}

			if (
				(res.status === 429 || (res.status >= 500 && res.status < 600)) &&
				attempt < maxAttempts
			) {
				const retryAfter = Number(res.headers.get("retry-after"));
				const delayMs =
					Number.isFinite(retryAfter) && retryAfter > 0
						? retryAfter * 1000
						: 500 * 2 ** (attempt - 1);
				await sleep(delayMs);
				continue;
			}

			return res;
		}
		throw new Error(`Request failed after retries: ${url}`);
	}

	async getAccessToken() {
		if (this.accessToken && Date.now() < this.tokenExpiresAt) {
			return this.accessToken;
		}

		console.log("Authenticating with osu! API v2 OAuth 2 token endpoint...");
		const res = await this.fetchWithRetry(
			"https://osu.ppy.sh/oauth/token",
			{
				method: "POST",
				headers: {
					Accept: "application/json",
					"Content-Type": "application/json",
					"User-Agent": "vcl-overlay/1.0",
				},
				body: JSON.stringify({
					client_id: Number(this.clientId),
					client_secret: this.clientSecret,
					grant_type: "client_credentials",
					scope: "public",
				}),
			},
			{ allowTokenRetry: false },
		);

		if (!res.ok) {
			const err = await res.json().catch(() => ({}));
			const msg =
				err.error_description ||
				err.error ||
				err.message ||
				`HTTP ${res.status} ${res.statusText}`;
			throw new Error(`osu! OAuth 2 authentication failed: ${msg}`);
		}

		const data = await res.json();
		if (!data.access_token) {
			throw new Error("osu! OAuth 2 response missing access_token");
		}
		this.accessToken = data.access_token;
		const expiresIn =
			typeof data.expires_in === "number" && Number.isFinite(data.expires_in)
				? data.expires_in
				: 3600;
		// Refresh 60 seconds before actual expiration
		this.tokenExpiresAt = Date.now() + Math.max(60, expiresIn - 60) * 1000;
		console.log("Successfully authenticated with osu! API v2.");
		return this.accessToken;
	}

	// Fetch beatmap extended metadata for a list of beatmap IDs (GET /beatmaps)
	async getBeatmaps(ids) {
		const token = await this.getAccessToken();
		const uniqueIds = Array.from(new Set(ids));
		const beatmapMap = new Map();
		const batchSize = 50;

		for (let i = 0; i < uniqueIds.length; i += batchSize) {
			if (i > 0) await sleep(100);
			const batch = uniqueIds.slice(i, i + batchSize);
			const query = batch.map((id) => `ids[]=${id}`).join("&");
			const url = `https://osu.ppy.sh/api/v2/beatmaps?${query}`;

			const res = await this.fetchWithRetry(url, {
				headers: {
					Authorization: `Bearer ${token}`,
					Accept: "application/json",
					"Content-Type": "application/json",
					"User-Agent": "vcl-overlay/1.0",
				},
			});

			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				const msg =
					err.error || err.message || `HTTP ${res.status} ${res.statusText}`;
				throw new Error(`osu! API v2 /beatmaps request failed: ${msg}`);
			}

			const data = await res.json();
			const list = data.beatmaps || [];
			for (const b of list) {
				beatmapMap.set(b.id, b);
			}
		}

		return beatmapMap;
	}

	// Fetch mod-adjusted difficulty attributes directly from osu! API v2
	// Reference: https://docs.ppy.sh/#beatmaps-POSTapi-v2-beatmaps--beatmap--attributes
	async getBeatmapAttributes(beatmapId, mods = [], rulesetId = 0) {
		const token = await this.getAccessToken();
		const url = `https://osu.ppy.sh/api/v2/beatmaps/${beatmapId}/attributes`;

		const res = await this.fetchWithRetry(url, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${token}`,
				Accept: "application/json",
				"Content-Type": "application/json",
				"User-Agent": "vcl-overlay/1.0",
			},
			body: JSON.stringify({
				mods,
				ruleset_id: rulesetId,
			}),
		});

		if (!res.ok) {
			const err = await res.json().catch(() => ({}));
			const msg =
				err.error || err.message || `HTTP ${res.status} ${res.statusText}`;
			throw new Error(
				`osu! API v2 POST /beatmaps/${beatmapId}/attributes failed: ${msg}`,
			);
		}

		const data = await res.json();
		return data.attributes || {};
	}
}

// Convert tournament mod string (e.g. EXDT, DTHR, DT+HR, NM) to standard osu! mod acronyms
export function parseModAcronyms(modStr) {
	if (!modStr) return [];
	const clean = modStr.trim().toUpperCase().replace(/^EX/, "").trim();
	if (
		!clean ||
		clean === "NM" ||
		clean === "FM" ||
		clean === "TB" ||
		clean === "SD" ||
		clean === "RX"
	) {
		return [];
	}

	const validMods = new Set([
		"DT",
		"HR",
		"HD",
		"EZ",
		"FL",
		"HT",
		"NC",
		"SO",
		"NF",
	]);
	const tokens = clean.split(/[\s+,/]+/).filter(Boolean);
	const result = [];

	for (const token of tokens) {
		if (validMods.has(token)) {
			if (!result.includes(token)) result.push(token);
			continue;
		}
		for (let i = 0; i + 2 <= token.length; i += 2) {
			const part = token.slice(i, i + 2);
			if (validMods.has(part) && !result.includes(part)) {
				result.push(part);
			}
		}
	}

	return result;
}

// Resolve icon path based on mod name and available icons
function getModIcon(mod) {
	const upper = mod.trim().toUpperCase();
	const candidate = path.join(
		rootDir,
		"public",
		"assets",
		"mods",
		`${upper}.png`,
	);
	if (fs.existsSync(candidate)) {
		return `assets/mods/${upper}.png`;
	}

	if (upper.startsWith("EX")) return "assets/mods/EX.png";
	if (upper.startsWith("DT")) return "assets/mods/DT.png";
	if (upper.startsWith("HD")) return "assets/mods/HD.png";
	if (upper.startsWith("HR")) return "assets/mods/HR.png";
	if (upper.startsWith("NM")) return "assets/mods/NM.png";
	if (upper.startsWith("FM")) return "assets/mods/FM.png";
	if (upper.startsWith("EZ")) return "assets/mods/EZ.png";
	if (upper.startsWith("SD")) return "assets/mods/SD.png";
	if (upper.startsWith("RX")) return "assets/mods/RX.png";
	if (upper.startsWith("TB")) return "assets/mods/TB.png";
	if (upper.startsWith("CHYM")) return "assets/mods/CHYM.png";

	return "assets/mods/NM.png";
}

// Pull modded statistics directly from osu! API v2 attributes endpoint
async function pullModStatsFromOsuApi(beatmapId, modStr, apiBm, osuApi) {
	const modAcronyms = parseModAcronyms(modStr);
	let attributes = {};
	let attributesFailed = false;

	// Query osu! API v2 /beatmaps/{beatmap}/attributes endpoint
	try {
		attributes = await osuApi.getBeatmapAttributes(beatmapId, modAcronyms, 0);
	} catch (e) {
		attributesFailed = true;
		console.warn(
			`[Warning] Could not fetch attributes for map ${beatmapId}: ${e.message}`,
		);
	}

	// 1. Star Rating directly from osu! API v2 difficulty calculation
	const starRating = attributes.star_rating ?? apiBm.difficulty_rating;

	// 2. Mod adjustments for clock rate (BPM / Length)
	const hasDT = modAcronyms.includes("DT") || modAcronyms.includes("NC");
	const hasHT = modAcronyms.includes("HT");
	const hasHR = modAcronyms.includes("HR");
	const hasEZ = modAcronyms.includes("EZ");
	const clockRate = hasDT ? 1.5 : hasHT ? 0.75 : 1.0;

	let bpm = apiBm.bpm;
	let length = apiBm.total_length;
	if (clockRate !== 1.0) {
		bpm = Math.round(bpm * clockRate * 10) / 10;
		length = Math.round(length / clockRate);
	}

	// 3. Difficulty stats (use API attributes directly when available, otherwise base beatmap stats)
	let cs = attributes.circle_size ?? apiBm.cs;
	let ar = attributes.approach_rate ?? apiBm.ar;
	let od = attributes.overall_difficulty ?? apiBm.accuracy;
	let hp = attributes.drain_rate ?? apiBm.drain;

	// Mod scaling for attributes not serialized in standard DifficultyAttributes
	if (attributes.circle_size === undefined) {
		if (hasHR) cs = Math.min(10, cs * 1.3);
		if (hasEZ) cs = cs * 0.5;
	}

	if (attributes.drain_rate === undefined) {
		if (hasHR) hp = Math.min(10, hp * 1.4);
		if (hasEZ) hp = hp * 0.5;
	}

	if (attributes.approach_rate === undefined) {
		let arBase = ar;
		if (hasHR) arBase = Math.min(10, arBase * 1.4);
		if (hasEZ) arBase = arBase * 0.5;
		if (clockRate !== 1.0) {
			const arMs =
				(arBase <= 5 ? 1800 - 120 * arBase : 1200 - 150 * (arBase - 5)) /
				clockRate;
			ar = arMs < 1200 ? 5 + (1200 - arMs) / 150 : (1800 - arMs) / 120;
		} else {
			ar = arBase;
		}
	}

	if (attributes.overall_difficulty === undefined) {
		let odBase = od;
		if (hasHR) odBase = Math.min(10, odBase * 1.4);
		if (hasEZ) odBase = odBase * 0.5;
		if (clockRate !== 1.0) {
			const odMs = (80 - 6 * odBase) / clockRate;
			od = (80 - odMs) / 6;
		} else {
			od = odBase;
		}
	}

	return {
		stats: {
			cs: Math.round(cs * 10) / 10,
			ar: Math.round(ar * 10) / 10,
			od: Math.round(od * 10) / 10,
			hp: Math.round(hp * 10) / 10,
			bpm: Math.round(bpm * 10) / 10,
			sr: Math.round(starRating * 100) / 100,
			length,
		},
		attributesFailed,
	};
}

// Parse CSV line handling quotes and commas
function parseCsvLine(line) {
	const result = [];
	let current = "";
	let inQuotes = false;
	for (let i = 0; i < line.length; i++) {
		const char = line[i];
		if (char === '"') {
			if (inQuotes && line[i + 1] === '"') {
				current += '"';
				i++;
			} else {
				inQuotes = !inQuotes;
			}
		} else if (char === "," && !inQuotes) {
			result.push(current.trim());
			current = "";
		} else {
			current += char;
		}
	}
	if (inQuotes) {
		return null;
	}
	result.push(current.trim());
	return result;
}

// Parse CSV content strictly (mod,pick,id,teamsize)
export function parseInputCsv(text) {
	const cleanText = text.replace(/^\uFEFF/, "");
	const lines = cleanText.split(/\r?\n/);
	const rows = [];
	let checkedHeader = false;

	for (let idx = 0; idx < lines.length; idx++) {
		const line = lines[idx].trim();
		if (!line || line.startsWith("#")) continue;

		const parts = parseCsvLine(line);
		if (parts === null) {
			console.warn(`[Warning] Skipping CSV line ${idx + 1}: unclosed quote`);
			continue;
		}
		if (parts.length < 3) {
			console.warn(
				`[Warning] Skipping CSV line ${idx + 1}: fewer than 3 columns`,
			);
			continue;
		}

		if (!checkedHeader) {
			checkedHeader = true;
			if (
				parts[0].toLowerCase() === "mod" &&
				parts[1].toLowerCase() === "pick"
			) {
				continue;
			}
		}

		const mod = parts[0];
		const pick = parts[1];
		const idRaw = parts[2];
		if (!/^\d+$/.test(idRaw)) {
			console.warn(
				`[Warning] Skipping CSV line ${idx + 1}: invalid beatmap ID '${idRaw}'`,
			);
			continue;
		}
		const id = Number(idRaw);

		let teamsize;
		if (parts[3] !== undefined && parts[3] !== "") {
			if (!/^\d+$/.test(parts[3]) || Number(parts[3]) <= 0) {
				console.warn(
					`[Warning] CSV line ${idx + 1}: ignoring invalid teamsize '${parts[3]}'`,
				);
			} else {
				teamsize = Number(parts[3]);
			}
		}

		rows.push({
			mod,
			pick,
			id,
			teamsize,
		});
	}

	return rows;
}

function formatLength(sec) {
	const minutes = Math.floor(sec / 60);
	const seconds = sec % 60;
	return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

async function main() {
	const args = process.argv.slice(2);
	let inputFile = args[0];

	if (inputFile) {
		if (!inputFile.toLowerCase().endsWith(".csv")) {
			console.error(`\n[Error] Invalid input file '${inputFile}'.`);
			console.error("The input file must be a .csv file (e.g. pool.csv).");
			console.error("Usage: node scripts/fetch-pool.js [path/to/pool.csv]\n");
			process.exit(1);
		}
		if (!fs.existsSync(inputFile)) {
			const altRoot = path.join(rootDir, inputFile);
			const altScript = path.join(__dirname, inputFile);
			if (fs.existsSync(altRoot)) {
				inputFile = altRoot;
			} else if (fs.existsSync(altScript)) {
				inputFile = altScript;
			}
		}
	} else {
		const candidates = [
			path.join(__dirname, "pool.csv"),
			path.join(rootDir, "pool.csv"),
			"pool.csv",
		];
		for (const cand of candidates) {
			if (fs.existsSync(cand)) {
				inputFile = cand;
				break;
			}
		}
	}

	if (!inputFile || !fs.existsSync(inputFile)) {
		console.error(
			`\n[Error] CSV input file '${args[0] || "pool.csv"}' not found.`,
		);
		console.error(
			"Please provide a valid .csv file containing pool data (e.g. scripts/pool.csv).",
		);
		console.error("Usage: node scripts/fetch-pool.js [path/to/pool.csv]\n");
		process.exit(1);
	}

	console.log(`Reading CSV pool entries from: ${inputFile}`);
	const content = fs.readFileSync(inputFile, "utf-8");
	const rows = parseInputCsv(content);

	if (rows.length === 0) {
		console.error("No valid beatmap entries found in CSV input file.");
		process.exit(1);
	}

	console.log(`Found ${rows.length} beatmap entries.`);

	const clientId = process.env.OSU_CLIENT_ID?.trim();
	const clientSecret = process.env.OSU_CLIENT_SECRET?.trim();

	if (
		!clientId ||
		!/^\d+$/.test(clientId) ||
		!clientSecret ||
		clientSecret === "your_client_secret_here"
	) {
		console.error(
			"\n================================================================================",
		);
		console.error(" [Error] osu! API v2 credentials not found or invalid.");
		console.error(
			"================================================================================",
		);
		console.error(
			"Please configure numeric OSU_CLIENT_ID and OSU_CLIENT_SECRET in scripts/.env.\n",
		);
		console.error("How to get your credentials (OAuth 2 Client Credentials):");
		console.error(
			"1. Go to: https://osu.ppy.sh/home/account/edit#new-oauth-application",
		);
		console.error(
			"2. Register a new OAuth application (Name: e.g. 'VCL Overlay')",
		);
		console.error("3. Save your Client ID and Client Secret in scripts/.env:");
		console.error("   OSU_CLIENT_ID=12345");
		console.error("   OSU_CLIENT_SECRET=abcdef1234567890...\n");
		console.error("Official documentation: https://docs.ppy.sh/");
		console.error(
			"================================================================================",
		);
		process.exit(1);
	}

	const osuApi = new OsuApiClient(clientId, clientSecret);

	console.log(
		"Fetching beatmap metadata directly from osu! API v2 (GET /beatmaps)...",
	);
	const beatmapMap = await osuApi.getBeatmaps(rows.map((r) => r.id));

	const poolJson = {
		main: {},
		extra: {},
	};
	let fallbackCount = 0;

	console.log(
		"\nPulling mod attributes directly from osu! API v2 (POST /beatmaps/{id}/attributes):",
	);
	console.log(
		"--------------------------------------------------------------------------------",
	);

	for (const row of rows) {
		const bm = beatmapMap.get(row.id);
		if (!bm) {
			console.warn(
				`WARNING: Beatmap ID ${row.id} (${row.pick}) was not found in osu! API!`,
			);
			continue;
		}

		const checksum = (bm.checksum || "").toLowerCase();
		if (!checksum) {
			console.warn(`WARNING: Beatmap ID ${row.id} has no checksum!`);
			continue;
		}

		const isExtra =
			row.pick.toUpperCase().startsWith("EX") ||
			row.mod.toUpperCase().startsWith("EX");

		// Pull modded attributes directly from osu! API v2
		const { stats, attributesFailed } = await pullModStatsFromOsuApi(
			row.id,
			row.mod,
			bm,
			osuApi,
		);
		if (attributesFailed) fallbackCount++;

		// Small delay to respect osu! API rate limits
		await sleep(100);

		const entry = {
			id: row.id,
			pick: row.pick,
			teamsize: row.teamsize ?? (isExtra ? 1 : 2),
			mod: row.mod,
			icon: getModIcon(row.mod),
			stats,
			beatmap: {
				id: bm.id,
				checksum,
				version: bm.version,
				owners:
					Array.isArray(bm.owners) && bm.owners.length > 0
						? bm.owners.map((o) => ({ username: o.username }))
						: [{ username: bm.beatmapset?.creator || "Unknown" }],
				beatmapset: {
					artist: bm.beatmapset?.artist || "",
					title: bm.beatmapset?.title || "",
					covers: {
						slimcover: bm.beatmapset?.covers?.slimcover || "",
					},
				},
			},
		};

		const targetPool = isExtra ? poolJson.extra : poolJson.main;
		if (Object.hasOwn(targetPool, checksum)) {
			console.warn(
				`WARNING: Duplicate beatmap checksum ${checksum} (${row.pick}) overwrites previous entry (${targetPool[checksum].pick}).`,
			);
		}
		targetPool[checksum] = entry;

		const title = bm.beatmapset?.title || "Unknown Title";
		const artist = bm.beatmapset?.artist || "Unknown Artist";
		const diff = bm.version || "Unknown";
		console.log(
			`[${row.pick.padEnd(6)}] ${row.mod.padEnd(5)} | TS${entry.teamsize} | CS: ${stats.cs.toFixed(1)} AR: ${stats.ar.toFixed(1)} OD: ${stats.od.toFixed(1)} BPM: ${String(stats.bpm).padEnd(5)} SR: ${stats.sr.toFixed(2)}* Length: ${formatLength(stats.length)} | ${artist} - ${title} [${diff}]`,
		);
	}

	const jsonString = `${JSON.stringify(poolJson, null, 4)}\n`;

	// Write to public/data.json for overlay runtime
	const publicPath = path.join(rootDir, "public", "data.json");
	fs.writeFileSync(publicPath, jsonString, "utf-8");
	console.log(`\nSuccessfully updated: ${path.relative(rootDir, publicPath)}`);

	// Also write to dist/data.json if dist exists
	const distPath = path.join(rootDir, "dist", "data.json");
	if (fs.existsSync(path.dirname(distPath))) {
		fs.writeFileSync(distPath, jsonString, "utf-8");
		console.log(`Successfully updated: ${path.relative(rootDir, distPath)}`);
	}

	if (fallbackCount > 0) {
		console.warn(
			`\n[Warning] ${fallbackCount} beatmap(s) fell back to approximated mod stats due to /attributes errors.`,
		);
	}

	console.log("Done! All pool data with mod attributes successfully loaded.");
}

if (
	process.argv[1] &&
	path.resolve(process.argv[1]) === path.resolve(__filename)
) {
	main().catch((err) => {
		console.error("Fatal error:", err.message || err);
		process.exit(1);
	});
}
