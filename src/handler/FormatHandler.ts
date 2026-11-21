import type ZEngine from "@fukutotojido/z-engine";
import axios from "axios";
import type { BeatmapInfo, Data } from "../types";
import type BeatmapHandler from "./BeatmapHandler";
import type MappoolHandler from "./MappoolHandler";
import type ScoreHandler from "./ScoreHandler";

export type FormatMode = "auto" | "1v1" | "2v2";

export interface PoolMapItem {
	teamsize?: number;
	pick?: string;
	mod?: string;
	id?: number;
}

export default class FormatHandler {
	engine: ZEngine;
	scoreHandler: ScoreHandler;
	beatmapHandler: BeatmapHandler;
	mappoolHandler?: MappoolHandler;

	mode: FormatMode = "auto";
	is1v1 = false;

	// Tournament client resolution and aspect ratio formula:
	// clientHeight = (res * 2/3) / rows
	// With full streamable area res = 1080 and rows = 2:
	// clientHeight = (1080 * 2/3) / 2 = 360px
	// Top bar = 100px -> Cutoff Y = 100 + 360 = 460px
	readonly res = 1080;
	readonly rows = 2;
	readonly clientHeight = Math.round((1080 * (2 / 3)) / 2); // 360px
	readonly cutoffY = 460; // 100px top + 360px clientHeight
	readonly cutoutTopY = 100;

	poolMapInfo: Map<string, PoolMapItem> = new Map();
	backgroundElement: HTMLElement | null = null;
	badgeElement: HTMLElement | null = null;

	constructor(
		engine: ZEngine,
		scoreHandler: ScoreHandler,
		beatmapHandler: BeatmapHandler,
	) {
		this.engine = engine;
		this.scoreHandler = scoreHandler;
		this.beatmapHandler = beatmapHandler;

		this.backgroundElement = document.querySelector("#background");
		this.badgeElement = document.querySelector("#formatStatusBadge");

		this.loadSavedSettings();
		this.initDataJson();
		this.setupUI();

		this.beatmapHandler.addBeatmapChangeListener((md5, id) => {
			this.checkCurrentBeatmap(md5, id);
		});

		// Initial evaluation
		this.checkCurrentBeatmap(
			this.beatmapHandler.currentMapMd5,
			this.beatmapHandler.currentMapId,
		);
	}

	loadSavedSettings() {
		const savedMode = localStorage.getItem("vcl_format_mode");
		if (savedMode === "auto" || savedMode === "1v1" || savedMode === "2v2") {
			this.mode = savedMode;
		}
	}

	async initDataJson() {
		try {
			const res = await axios.get("./data.json");
			const json = res.data;
			this.parseDataJson(json);
			this.checkCurrentBeatmap(
				this.beatmapHandler.currentMapMd5,
				this.beatmapHandler.currentMapId,
			);
		} catch (e) {
			console.warn("Could not load data.json in FormatHandler:", e);
		}
	}

	parseDataJson(json: Data) {
		const registerEntry = (
			key: string,
			val: Record<string, unknown> | BeatmapInfo | { info: BeatmapInfo },
		) => {
			const rawVal = val as Record<string, unknown>;
			const info = (rawVal?.info || rawVal || {}) as Partial<BeatmapInfo>;
			const item: PoolMapItem = {
				teamsize:
					typeof info.teamsize === "number" ? info.teamsize : undefined,
				pick: info.pick,
				mod: info.mod,
				id: Number(info.id || 0),
			};
			if (key) {
				this.poolMapInfo.set(key.toLowerCase(), item);
			}
			if (item.id && item.id > 0) {
				this.poolMapInfo.set(item.id.toString(), item);
			}
		};

		if (json?.main) {
			if (Array.isArray(json.main)) {
				for (const entry of json.main) {
					if ("md5" in entry && typeof entry.md5 === "string") {
						registerEntry(entry.md5, entry);
					} else {
						for (const [k, v] of Object.entries(entry)) {
							registerEntry(k, v as BeatmapInfo);
						}
					}
				}
			} else if (typeof json.main === "object") {
				for (const [k, v] of Object.entries(json.main)) {
					registerEntry(k, v);
				}
			}
		}

		if (json?.extra) {
			if (Array.isArray(json.extra)) {
				for (const entry of json.extra) {
					if ("md5" in entry && typeof entry.md5 === "string") {
						registerEntry(entry.md5, entry);
					} else {
						for (const [k, v] of Object.entries(entry)) {
							registerEntry(k, v as BeatmapInfo);
						}
					}
				}
			} else if (typeof json.extra === "object") {
				for (const [k, v] of Object.entries(json.extra)) {
					registerEntry(k, v);
				}
			}
		}
	}

	setupUI() {
		// Radio buttons for formatMode
		const radios = document.querySelectorAll<HTMLInputElement>(
			'input[name="formatMode"]',
		);
		radios.forEach((radio) => {
			if (radio.value === this.mode) {
				radio.checked = true;
			}
			radio.addEventListener("change", () => {
				if (radio.checked) {
					this.setMode(radio.value as FormatMode);
				}
			});
		});
	}

	setMode(mode: FormatMode) {
		this.mode = mode;
		localStorage.setItem("vcl_format_mode", mode);
		this.checkCurrentBeatmap(
			this.beatmapHandler.currentMapMd5,
			this.beatmapHandler.currentMapId,
		);
	}

	checkCurrentBeatmap(md5?: string, id?: number) {
		const cleanMd5 = (
			md5 ||
			this.beatmapHandler.currentMapMd5 ||
			""
		).toLowerCase();
		const numId = id ?? this.beatmapHandler.currentMapId;

		let item: PoolMapItem | undefined;
		if (cleanMd5 && this.poolMapInfo.has(cleanMd5)) {
			item = this.poolMapInfo.get(cleanMd5);
		} else if (numId && numId > 0 && this.poolMapInfo.has(numId.toString())) {
			item = this.poolMapInfo.get(numId.toString());
		} else if (this.mappoolHandler) {
			const found = this.mappoolHandler.beatmapContainers.get(cleanMd5);
			if (found) {
				item = {
					teamsize: found.teamsize,
					pick: found.pick,
					mod: found.mod,
					id: found.data.id,
				};
			}
		}

		if (this.mode === "1v1") {
			this.applyFormat(true, "Forced 1v1");
		} else if (this.mode === "2v2") {
			this.applyFormat(false, "Forced 2v2");
		} else {
			// Auto mode: detect based on teamsize from pool
			const is1v1Map = item?.teamsize === 1;
			const label = item?.pick
				? `${item.pick} (TS${item.teamsize ?? 2})`
				: is1v1Map
					? "Auto 1v1"
					: "Auto 2v2";
			this.applyFormat(is1v1Map, label);
		}
	}

	applyFormat(is1v1: boolean, label: string) {
		this.is1v1 = is1v1;
		this.scoreHandler.set1v1(is1v1);
		this.updateClipPath();
		this.updateBadge(is1v1, label);
	}

	updateBadge(is1v1: boolean, label: string) {
		if (!this.badgeElement) return;

		this.badgeElement.textContent = is1v1
			? `1v1 - ${label}`
			: `2v2 - ${label}`;
		if (is1v1) {
			this.badgeElement.className =
				"px-2 py-0.5 text-xs font-semibold rounded bg-custom-side-left/20 text-custom-side-left border border-custom-side-left/40";
		} else {
			this.badgeElement.className =
				"px-2 py-0.5 text-xs font-semibold rounded bg-surface-0 border border-surface-1 text-subtext-0";
		}
	}

	updateClipPath(showMappool?: boolean) {
		if (!this.backgroundElement) return;

		const isMappoolVisible =
			showMappool !== undefined
				? showMappool
				: (this.mappoolHandler?.showMappool ?? false);

		if (isMappoolVisible) {
			const bottomY = this.is1v1 ? this.cutoffY : 820;
			this.backgroundElement.style.clipPath = `polygon(0% 0%, 100% 0%, 100% ${this.cutoutTopY}px, 100% ${this.cutoutTopY}px, 100% ${bottomY}px, 100% ${bottomY}px, 100% 100%, 0% 100%)`;
			return;
		}

		if (this.is1v1) {
			// In 1v1, cut out only top clients (clients 0 and 2): from 100px down to cutoffY (460px).
			// Area between 460px and 820px is covered by #background, seamlessly hiding bottom clients 1 & 3.
			this.backgroundElement.style.clipPath = `polygon(0% 0%, 100% 0%, 100% ${this.cutoutTopY}px, 0% ${this.cutoutTopY}px, 0% ${this.cutoffY}px, 100% ${this.cutoffY}px, 100% 100%, 0% 100%)`;
		} else {
			// In 2v2, cut out all 4 clients (from 100px to 820px).
			this.backgroundElement.style.clipPath = `polygon(0% 0%, 100% 0%, 100% ${this.cutoutTopY}px, 0% ${this.cutoutTopY}px, 0% 820px, 100% 820px, 100% 100%, 0% 100%)`;
		}
	}
}
