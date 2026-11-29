import type ZEngine from "@fukutotojido/z-engine";
import type { Data as ZEngineData } from "@fukutotojido/z-engine";
import { loadPoolData } from "../data/poolLoader";
import type Test from "../Test";
import type { BeatmapInfo, BeatmapStats, Data } from "../types";

export enum PickAction {
	PICK_RED = 0,
	PICK_BLUE = 1,
	REMOVE_PICK = 2,
}

export default class BeatmapHandler {
	redPickedMaps: Set<string> = new Set();
	bluePickedMaps: Set<string> = new Set();
	currentMapMd5 = "";
	currentMapId = -1;
	poolStats: Map<string, BeatmapStats> = new Map();
	private _beatmapChangeListeners: Array<(md5: string, id: number) => void> =
		[];
	private lastNotifiedKey = "";
	private engine: ZEngine;

	addBeatmapChangeListener(listener: (md5: string, id: number) => void) {
		if (!this._beatmapChangeListeners.includes(listener)) {
			this._beatmapChangeListeners.push(listener);
		}
	}

	removeBeatmapChangeListener(listener: (md5: string, id: number) => void) {
		this._beatmapChangeListeners = this._beatmapChangeListeners.filter(
			(l) => l !== listener,
		);
	}

	private notifyBeatmapChange() {
		const key = `${this.currentMapMd5}|${this.currentMapId}`;
		if (key === this.lastNotifiedKey) return;
		this.lastNotifiedKey = key;

		for (const listener of this._beatmapChangeListeners) {
			try {
				listener(this.currentMapMd5, this.currentMapId);
			} catch (e) {
				console.error("Error in beatmap change listener:", e);
			}
		}
	}

	static map = [
		{
			id: "artist",
			key: "menu.bm.metadata.artist",
		},
		{
			id: "title",
			key: "menu.bm.metadata.title",
		},
		{
			id: "difficulty",
			key: "menu.bm.metadata.difficulty",
		},
		{
			id: "mapper",
			key: "menu.bm.metadata.mapper",
		},
		{
			id: "CS",
			key: "menu.bm.stats.CS",
		},
		{
			id: "AR",
			key: "menu.bm.stats.AR",
		},
		{
			id: "OD",
			key: "menu.bm.stats.OD",
		},
		{
			id: "BPM",
			key: "menu.bm.stats.BPM.common",
		},
		{
			id: "SR",
			key: "menu.bm.stats.fullSR",
		},
		{
			id: "length",
			key: "menu.bm.time.full",
		},
		{
			id: "metadata",
			key: "menu.bm.path.full",
		},
		{
			id: "picker",
			key: "menu.bm.id",
		},
	];

	constructor(engine: ZEngine, _?: Test) {
		this.engine = engine;
		void this.initDataJson();

		engine.register("menu.bm.md5", (_, newValue, data) => {
			if (typeof newValue !== "string") return;
			this.currentMapMd5 = newValue.toLowerCase();
			if (typeof data?.menu?.bm?.id === "number") {
				this.currentMapId = data.menu.bm.id;
			}
			this.updatePicker();
			this.applyCurrentMapStats(data);
			this.notifyBeatmapChange();
		});

		for (const value of BeatmapHandler.map) {
			const element: HTMLElement | null = document.querySelector(
				`#${value.id}`,
			);

			engine.register(value.key, (_, newValue, data) => {
				if (value.id === "picker") {
					if (typeof newValue !== "number") return;
					this.currentMapId = newValue;
					if (typeof data?.menu?.bm?.md5 === "string") {
						this.currentMapMd5 = data.menu.bm.md5.toLowerCase();
					}
					this.updatePicker();
					this.applyCurrentMapStats(data);
					this.notifyBeatmapChange();
					return;
				}

				if (element === null) return;
				switch (value.id) {
					case "CS": {
						if (this.hasCustomStat("cs")) {
							this.applyStat("cs");
							break;
						}
						if (typeof newValue !== "number") break;
						element.textContent = newValue.toFixed(1);
						break;
					}
					case "AR": {
						if (this.hasCustomStat("ar")) {
							this.applyStat("ar");
							break;
						}
						if (typeof newValue !== "number") break;
						element.textContent = newValue.toFixed(1);
						break;
					}
					case "OD": {
						if (this.hasCustomStat("od")) {
							this.applyStat("od");
							break;
						}
						if (typeof newValue !== "number") break;
						element.textContent = newValue.toFixed(1);
						break;
					}
					case "SR": {
						if (this.hasCustomStat("sr")) {
							this.applyStat("sr");
							break;
						}
						if (typeof newValue !== "number") break;
						element.textContent = newValue.toFixed(2);
						break;
					}
					case "length": {
						if (this.hasCustomStat("length")) {
							this.applyStat("length");
							break;
						}
						if (typeof newValue !== "number") break;
						element.textContent = this.formatLength(newValue, true);
						break;
					}
					case "BPM": {
						if (this.hasCustomStat("bpm")) {
							this.applyStat("bpm");
							break;
						}
						if (typeof newValue !== "number") break;
						element.textContent = newValue.toFixed(1).replace(".0", "");
						break;
					}
					case "metadata": {
						const rawPath = typeof newValue === "string" ? newValue.trim() : "";
						if (!rawPath) {
							element.style.backgroundImage = "";
							break;
						}
						const encodedPath = rawPath
							.split(/[\\/]/)
							.filter(Boolean)
							.map((seg) => encodeURIComponent(seg))
							.join("/");
						element.style.backgroundImage = encodedPath
							? `url("http://127.0.0.1:24050/Songs/${encodedPath}")`
							: "";
						break;
					}
					default: {
						element.textContent = typeof newValue === "string" ? newValue : "";
						break;
					}
				}
			});
		}
	}

	async initDataJson() {
		const json = await loadPoolData();
		if (!json) return;
		this.parseDataJson(json);
		this.applyCurrentMapStats();
	}

	parseDataJson(json: Data | Record<string, unknown>) {
		this.poolStats.clear();
		if (!json) return;

		const registerEntry = (key: string, val: unknown) => {
			const rawVal = val as Record<string, unknown>;
			const info = (rawVal?.info || rawVal || {}) as Partial<BeatmapInfo>;
			const rawStats = (info?.stats || info) as Partial<BeatmapStats>;

			if (
				rawStats?.cs !== undefined ||
				rawStats?.ar !== undefined ||
				rawStats?.od !== undefined ||
				rawStats?.bpm !== undefined ||
				rawStats?.sr !== undefined ||
				rawStats?.length !== undefined
			) {
				const stats: BeatmapStats = {
					cs: typeof rawStats.cs === "number" ? rawStats.cs : undefined,
					ar: typeof rawStats.ar === "number" ? rawStats.ar : undefined,
					od: typeof rawStats.od === "number" ? rawStats.od : undefined,
					bpm: typeof rawStats.bpm === "number" ? rawStats.bpm : undefined,
					sr: typeof rawStats.sr === "number" ? rawStats.sr : undefined,
					length: rawStats.length,
					hp: typeof rawStats.hp === "number" ? rawStats.hp : undefined,
				};

				const cleanKey = (key || info.md5 || "").toString().toLowerCase();
				if (cleanKey) {
					this.poolStats.set(cleanKey, stats);
				}
				if (info.id) {
					this.poolStats.set(String(info.id), stats);
				}
			}
		};

		const pools = [json.main, json.extra];
		for (const pool of pools) {
			if (!pool) continue;
			if (Array.isArray(pool)) {
				for (const item of pool) {
					if (!item) continue;
					if ("md5" in item && typeof item.md5 === "string") {
						registerEntry(item.md5, item);
					} else {
						for (const [k, v] of Object.entries(item)) {
							registerEntry(k, v);
						}
					}
				}
			} else if (typeof pool === "object") {
				for (const [k, v] of Object.entries(pool)) {
					registerEntry(k, v);
				}
			}
		}
	}

	getCurrentMapStats(): BeatmapStats | null {
		const md5 = this.currentMapMd5.toLowerCase();
		if (md5 && this.poolStats.has(md5)) {
			return this.poolStats.get(md5) ?? null;
		}
		if (
			this.currentMapId > 0 &&
			this.poolStats.has(String(this.currentMapId))
		) {
			return this.poolStats.get(String(this.currentMapId)) ?? null;
		}
		return null;
	}

	hasCustomStat(statKey: keyof BeatmapStats): boolean {
		const stats = this.getCurrentMapStats();
		return Boolean(stats && stats[statKey] !== undefined);
	}

	private applyStat(statKey: keyof BeatmapStats) {
		const stats = this.getCurrentMapStats();
		if (!stats) return;

		switch (statKey) {
			case "cs": {
				const el = document.querySelector("#CS");
				if (el && typeof stats.cs === "number")
					el.textContent = stats.cs.toFixed(1);
				break;
			}
			case "ar": {
				const el = document.querySelector("#AR");
				if (el && typeof stats.ar === "number")
					el.textContent = stats.ar.toFixed(1);
				break;
			}
			case "od": {
				const el = document.querySelector("#OD");
				if (el && typeof stats.od === "number")
					el.textContent = stats.od.toFixed(1);
				break;
			}
			case "bpm": {
				const el = document.querySelector("#BPM");
				if (el && typeof stats.bpm === "number")
					el.textContent = stats.bpm.toFixed(1).replace(".0", "");
				break;
			}
			case "sr": {
				const el = document.querySelector("#SR");
				if (el && typeof stats.sr === "number")
					el.textContent = stats.sr.toFixed(2);
				break;
			}
			case "length": {
				const el = document.querySelector("#length");
				if (el && stats.length !== undefined)
					el.textContent = this.formatLength(stats.length, false);
				break;
			}
		}
	}

	private formatLength(
		length: number | string,
		isMilliseconds = false,
	): string {
		if (typeof length === "string") {
			if (length.includes(":")) return length;
			const num = Number(length);
			if (!Number.isNaN(num)) return this.formatLength(num, isMilliseconds);
			return length;
		}
		if (typeof length === "number" && Number.isFinite(length)) {
			const totalSec = isMilliseconds
				? Math.max(0, Math.round(length / 1000))
				: Math.max(0, Math.round(length));
			const minutes = Math.floor(totalSec / 60);
			const seconds = totalSec % 60;
			return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
		}
		return "";
	}

	public applyCurrentMapStats(data?: ZEngineData) {
		const stats = this.getCurrentMapStats();
		if (stats) {
			if (typeof stats.cs === "number") this.applyStat("cs");
			if (typeof stats.ar === "number") this.applyStat("ar");
			if (typeof stats.od === "number") this.applyStat("od");
			if (typeof stats.bpm === "number") this.applyStat("bpm");
			if (typeof stats.sr === "number") this.applyStat("sr");
			if (stats.length !== undefined) this.applyStat("length");
			return;
		}

		// Fallback to live data or tosu cache for maps not in data.json
		const source = data ?? this.engine?.cache;
		const tosuStats = source?.menu?.bm?.stats;
		const tosuTime = source?.menu?.bm?.time?.full;

		if (tosuStats) {
			if (typeof tosuStats.CS === "number") {
				const el = document.querySelector("#CS");
				if (el) el.textContent = tosuStats.CS.toFixed(1);
			}
			if (typeof tosuStats.AR === "number") {
				const el = document.querySelector("#AR");
				if (el) el.textContent = tosuStats.AR.toFixed(1);
			}
			if (typeof tosuStats.OD === "number") {
				const el = document.querySelector("#OD");
				if (el) el.textContent = tosuStats.OD.toFixed(1);
			}
			if (typeof tosuStats.BPM?.common === "number") {
				const el = document.querySelector("#BPM");
				if (el)
					el.textContent = tosuStats.BPM.common.toFixed(1).replace(".0", "");
			}
			if (typeof tosuStats.fullSR === "number") {
				const el = document.querySelector("#SR");
				if (el) el.textContent = tosuStats.fullSR.toFixed(2);
			}
			if (typeof tosuTime === "number") {
				const el = document.querySelector("#length");
				if (el) el.textContent = this.formatLength(tosuTime, true);
			}
		}
	}

	public updatePickedMaps(key: string | number, action: number) {
		const strKey = key.toString().toLowerCase();

		switch (action) {
			case PickAction.REMOVE_PICK: {
				this.redPickedMaps.delete(strKey);
				this.bluePickedMaps.delete(strKey);
				break;
			}
			case PickAction.PICK_RED: {
				this.redPickedMaps.add(strKey);
				this.bluePickedMaps.delete(strKey);
				break;
			}
			case PickAction.PICK_BLUE: {
				this.bluePickedMaps.add(strKey);
				this.redPickedMaps.delete(strKey);
				break;
			}
		}
		this.updatePicker();
	}

	updatePicker() {
		const element: HTMLElement | null = document.querySelector("#picker");
		if (element === null) return;

		const currentMd5 = this.currentMapMd5.toLowerCase();
		const hasRed = currentMd5 !== "" && this.redPickedMaps.has(currentMd5);
		const hasBlue = currentMd5 !== "" && this.bluePickedMaps.has(currentMd5);

		if (hasRed || hasBlue) {
			element.innerHTML = `<span style="writing-mode: vertical-lr; text-orientation: upright;">PICK</span>`;
			element.style.width = "28px";
			element.style.color = "white";
			element.style.backgroundColor = hasRed
				? "var(--color-custom-side-left)"
				: "var(--color-custom-side-right)";
			return;
		}
		element.innerHTML = "";
		element.style.width = "0px";
		element.style.color = "";
	}
}
