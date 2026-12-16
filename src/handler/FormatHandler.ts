import type ZEngine from "@fukutotojido/z-engine";
import { loadPoolData } from "../data/poolLoader";
import type { BeatmapInfo, Data } from "../types";
import type BeatmapHandler from "./BeatmapHandler";
import type MappoolHandler from "./MappoolHandler";
import type ScoreHandler from "./ScoreHandler";

export type FormatMode = "auto" | "1v1" | "2v2";
type VisualState = "2v2" | "1v1" | "mappool";

export interface PoolMapItem {
	teamsize?: number;
	pick?: string;
	mod?: string;
	id?: number;
}

export default class FormatHandler {
	static readonly WIPE_OUT_MS = 250;
	static readonly WIPE_IN_MS = 350;

	private static readonly CLIP_FULL = "inset(0% 0% 0% 0%)";
	private static readonly CLIP_HIDE_LEFT = "inset(0% 100% 0% 0%)";
	private static readonly CLIP_HIDE_RIGHT = "inset(0% 0% 0% 100%)";
	private static readonly MAPPOOL_OPEN =
		"polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)";
	private static readonly MAPPOOL_CLOSED =
		"polygon(0% 0%, 0% 0%, 0% 100%, 0% 100%)";

	engine: ZEngine;
	scoreHandler: ScoreHandler;
	beatmapHandler: BeatmapHandler;
	mappoolHandler?: MappoolHandler;

	mode: FormatMode = "auto";
	is1v1 = false;

	// Stack 2 1440x540 clients on the left.
	// Info lives in the 480px info column on the right.
	readonly cutoutTopY = 100;
	readonly oneVOneClientHeight = 1080 / 2;
	readonly oneVOneClientWidth = Math.round(
		this.oneVOneClientHeight * (8 / 3),
	);

	poolMapInfo: Map<string, PoolMapItem> = new Map();
	appElement: HTMLElement | null = null;
	backgroundElement: HTMLElement | null = null;
	badgeElement: HTMLElement | null = null;
	topBarElement: HTMLElement | null = null;
	bottomBarElement: HTMLElement | null = null;
	mappoolContainerElement: HTMLElement | null = null;

	private visualState: VisualState = "2v2";
	private pendingState: VisualState | null = null;
	private hasRenderedState = false;
	private transitionTimer: ReturnType<typeof setTimeout> | null = null;

	constructor(
		engine: ZEngine,
		scoreHandler: ScoreHandler,
		beatmapHandler: BeatmapHandler,
	) {
		this.engine = engine;
		this.scoreHandler = scoreHandler;
		this.beatmapHandler = beatmapHandler;

		this.appElement = document.querySelector("#app");
		this.backgroundElement = document.querySelector("#background");
		this.badgeElement = document.querySelector("#formatStatusBadge");
		this.topBarElement = document.querySelector("#topBar");
		this.bottomBarElement = document.querySelector("#bottomBar");
		this.mappoolContainerElement = document.querySelector("#mappoolContainer");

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
		const json = await loadPoolData();
		if (!json) return;
		this.parseDataJson(json);
		this.checkCurrentBeatmap(
			this.beatmapHandler.currentMapMd5,
			this.beatmapHandler.currentMapId,
		);
	}

	parseDataJson(json: Data) {
		this.poolMapInfo.clear();
		const registerEntry = (
			key: string,
			val: Record<string, unknown> | BeatmapInfo | { info: BeatmapInfo },
		) => {
			const rawVal = val as Record<string, unknown>;
			const info = (rawVal?.info || rawVal || {}) as Partial<BeatmapInfo>;
			const item: PoolMapItem = {
				teamsize: typeof info.teamsize === "number" ? info.teamsize : undefined,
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

		for (const pool of [json?.main, json?.extra]) {
			if (!pool) continue;
			if (Array.isArray(pool)) {
				for (const entry of pool) {
					if ("md5" in entry && typeof entry.md5 === "string") {
						registerEntry(entry.md5, entry);
					} else {
						for (const [k, v] of Object.entries(entry)) {
							registerEntry(k, v as BeatmapInfo);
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

		this.badgeElement.textContent = is1v1 ? `1v1 - ${label}` : `2v2 - ${label}`;
		if (is1v1) {
			this.badgeElement.className =
				"px-2 py-0.5 text-xs font-semibold rounded bg-custom-side-left/20 text-custom-side-left border border-custom-side-left/40";
		} else {
			this.badgeElement.className =
				"px-2 py-0.5 text-xs font-semibold rounded bg-surface-0 border border-surface-1 text-subtext-0";
		}
	}

	// Every state emits the same 8 vertices in the same order, otherwise
	// clip-path cannot interpolate and the format switch would snap
	private buildBackgroundClipPath(edgeX: string, innerX: string): string {
		const topY = this.cutoutTopY;
		return `polygon(${edgeX} 0%, 100% 0%, 100% ${topY}px, ${innerX} ${topY}px, ${innerX} 820px, 100% 820px, 100% 100%, ${edgeX} 100%)`;
	}

	private backgroundClipForState(state: VisualState): string {
		if (state === "mappool") {
			return this.buildBackgroundClipPath("0px", "100%");
		}
		if (state === "1v1") {
			return this.buildBackgroundClipPath(`${this.oneVOneClientWidth}px`, "100%");
		}
		return this.buildBackgroundClipPath("0px", "0%");
	}

	private clearTransition() {
		if (this.transitionTimer !== null) {
			clearTimeout(this.transitionTimer);
			this.transitionTimer = null;
		}
		this.pendingState = null;
	}

	private setBarsClipPath(clip: string) {
		if (this.topBarElement) {
			this.topBarElement.style.clipPath = clip;
		}
		if (this.bottomBarElement) {
			this.bottomBarElement.style.clipPath = clip;
		}
	}

	private setWipeDuration(ms: number) {
		this.appElement?.style.setProperty("--wipe-duration", `${ms}ms`);
	}

	private applyImmediateState(state: VisualState) {
		this.appElement?.classList.add("wipe-instant");
		this.appElement?.classList.toggle("format-1v1", this.is1v1);
		this.appElement?.classList.toggle("mappool-open", state === "mappool");

		if (this.backgroundElement) {
			this.backgroundElement.style.clipPath =
				this.backgroundClipForState(state);
		}
		if (this.mappoolContainerElement) {
			this.mappoolContainerElement.style.clipPath =
				state === "mappool"
					? FormatHandler.MAPPOOL_OPEN
					: FormatHandler.MAPPOOL_CLOSED;
		}
		this.setBarsClipPath(FormatHandler.CLIP_FULL);

		void this.appElement?.offsetWidth;
		this.appElement?.classList.remove("wipe-instant");
	}

	updateClipPath(showMappool?: boolean) {
		const mappoolVisible =
			showMappool !== undefined
				? showMappool
				: (this.mappoolHandler?.showMappool ?? false);
		const toState: VisualState = mappoolVisible
			? "mappool"
			: this.is1v1
				? "1v1"
				: "2v2";

		if (!this.hasRenderedState) {
			this.applyImmediateState(toState);
			this.visualState = toState;
			this.hasRenderedState = true;
			return;
		}

		if (toState === (this.pendingState ?? this.visualState)) {
			if (toState === "mappool") {
				this.appElement?.classList.toggle("format-1v1", this.is1v1);
			}
			return;
		}

		this.clearTransition();

		const fromState = this.visualState;
		const isCrossLayout = (fromState === "1v1") !== (toState === "1v1");

		if (!isCrossLayout) {
			// Same layout family (2v2 <-> mappool, or reversing a mid-flight wipe):
			// single-phase horizontal clip-path wipe.
			this.setWipeDuration(FormatHandler.WIPE_IN_MS);
			this.appElement?.classList.toggle("format-1v1", this.is1v1);
			this.appElement?.classList.toggle("mappool-open", toState === "mappool");
			this.setBarsClipPath(FormatHandler.CLIP_FULL);

			if (this.backgroundElement) {
				this.backgroundElement.style.clipPath =
					this.backgroundClipForState(toState);
			}
			if (this.mappoolContainerElement) {
				this.mappoolContainerElement.style.clipPath =
					toState === "mappool"
						? FormatHandler.MAPPOOL_OPEN
						: FormatHandler.MAPPOOL_CLOSED;
			}
			this.visualState = toState;
			return;
		}

		// Cross-layout transitions (1v1 <-> mappool, 1v1 <-> 2v2):
		// Phase 1 wipes the outgoing screen closed, then swaps layout classes
		// invisibly at the midpoint before Phase 2 wipes the incoming screen open.
		this.pendingState = toState;
		this.setWipeDuration(FormatHandler.WIPE_OUT_MS);

		if (this.backgroundElement) {
			this.backgroundElement.style.clipPath =
				this.buildBackgroundClipPath("0px", "100%");
		}

		if (fromState === "1v1") {
			// Info column wipes out R->L as background expands R->L from 1440px -> 0px
			this.setBarsClipPath(FormatHandler.CLIP_HIDE_LEFT);
		} else if (fromState === "mappool") {
			// Mappool and bars wipe out R->L in lockstep
			if (this.mappoolContainerElement) {
				this.mappoolContainerElement.style.clipPath =
					FormatHandler.MAPPOOL_CLOSED;
			}
			this.setBarsClipPath(FormatHandler.CLIP_HIDE_LEFT);
		} else {
			// 2v2 bars wipe out L->R in lockstep with background's 0% -> 100% wipe
			this.setBarsClipPath(FormatHandler.CLIP_HIDE_RIGHT);
		}

		this.transitionTimer = setTimeout(() => {
			this.transitionTimer = null;
			this.pendingState = null;
			this.visualState = toState;

			this.appElement?.classList.add("wipe-prep");
			this.appElement?.classList.toggle("format-1v1", this.is1v1);
			this.appElement?.classList.toggle("mappool-open", toState === "mappool");

			const phase2StartClip =
				toState === "2v2"
					? FormatHandler.CLIP_HIDE_RIGHT
					: FormatHandler.CLIP_HIDE_LEFT;
			this.setBarsClipPath(phase2StartClip);

			void this.appElement?.offsetWidth;
			this.appElement?.classList.remove("wipe-prep");

			this.setWipeDuration(FormatHandler.WIPE_IN_MS);
			this.setBarsClipPath(FormatHandler.CLIP_FULL);

			if (this.backgroundElement) {
				this.backgroundElement.style.clipPath =
					this.backgroundClipForState(toState);
			}
			if (this.mappoolContainerElement) {
				this.mappoolContainerElement.style.clipPath =
					toState === "mappool"
						? FormatHandler.MAPPOOL_OPEN
						: FormatHandler.MAPPOOL_CLOSED;
			}
		}, FormatHandler.WIPE_OUT_MS);
	}
}
