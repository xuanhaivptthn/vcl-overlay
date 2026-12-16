import type ZEngine from "@fukutotojido/z-engine";
import axios from "axios";
import { loadPoolData } from "../data/poolLoader";
import type { Beatmap, Data } from "../types";
import type AutoPickHandler from "./AutoPickHandler";
import type AutoSwitchHandler from "./AutoSwitchHandler";
import type BeatmapHandler from "./BeatmapHandler";
import { PickAction } from "./BeatmapHandler";
import type FormatHandler from "./FormatHandler";

export enum Status {
	NIL = 0,
	PICKED = 1,
	BANNED = 2,
	PROTECTED = 3,
	SWAPPED = 4,
}

export enum Side {
	NIL = 0,
	LEFT = 1,
	RIGHT = 2,
}

// Temporary: flag to disable mod icons and fallback to text
const ENABLE_MOD_ICONS = false;

function getModColorClass(mod: string): string {
	const modUpper = mod.toUpperCase();
	if (modUpper.startsWith("EX")) return "text-[#eba0ac] border-[#eba0ac]/40";
	if (modUpper.includes("DT") || modUpper.includes("NC"))
		return "text-[#cba6f7] border-[#cba6f7]/40";
	if (modUpper.includes("HR")) return "text-red border-red/40";
	if (modUpper.includes("HD")) return "text-yellow border-yellow/40";
	if (modUpper.includes("FM")) return "text-green border-green/40";
	if (modUpper.includes("TB")) return "text-[#fab387] border-[#fab387]/40";
	if (modUpper.includes("EZ")) return "text-green border-green/40";
	if (modUpper.includes("RX")) return "text-[#94e2d5] border-[#94e2d5]/40";
	if (modUpper.includes("SD") || modUpper.includes("PF"))
		return "text-yellow border-yellow/40";
	if (modUpper.includes("NM")) return "text-blue border-blue/40";
	return "text-text border-surface-1/50";
}

function cleanMod(mod?: string, pick?: string): string {
	if (!mod) return "";
	const isExPick =
		pick?.toUpperCase().startsWith("EX") || mod.toUpperCase().startsWith("EX");
	if (isExPick) {
		return mod.replace(/^EX/i, "").trim();
	}
	return mod;
}

function isSafeImageSrc(url: string): boolean {
	if (!url) return false;
	if (
		url.startsWith("assets/") ||
		url.startsWith("./") ||
		url.startsWith("/")
	) {
		return !url.startsWith("//");
	}
	try {
		const parsed = new URL(url);
		return parsed.protocol === "https:" || parsed.protocol === "http:";
	} catch {
		return false;
	}
}

function createModBadgeElement(
	mod?: string,
	icon?: string,
	pick?: string,
): HTMLElement | null {
	const displayMod = cleanMod(mod, pick);
	let textBadge: HTMLDivElement | null = null;
	if (displayMod) {
		textBadge = document.createElement("div");
		textBadge.className = `px-2.5 py-1 text-sm leading-none font-bold tracking-wider rounded-md bg-surface-0/90 ${getModColorClass(displayMod)} border shrink-0 select-none`;
		textBadge.textContent = displayMod;
	}

	if (ENABLE_MOD_ICONS && icon && isSafeImageSrc(icon)) {
		const wrapper = document.createElement("div");
		wrapper.className = "relative flex items-center justify-center";

		const img = document.createElement("img");
		img.src = icon;
		img.className = "relative w-[42px] object-contain object-center";

		const fallback = document.createElement("div");
		fallback.className = "hidden";
		if (textBadge) fallback.append(textBadge);

		img.addEventListener("error", () => {
			img.style.display = "none";
			fallback.classList.remove("hidden");
		});

		wrapper.append(img, fallback);
		return wrapper;
	}

	return textBadge;
}

export class BeatmapContainer {
	beatmapHandler: BeatmapHandler;
	mappoolHandler?: MappoolHandler;
	data: Beatmap;
	status = Status.NIL;
	side = Side.NIL;
	switchedExName: string | null = null;
	ele: HTMLDivElement;
	md5: string;
	mod: string;
	pick?: string;
	teamsize?: number;

	constructor(
		data: Beatmap,
		icon: string,
		beatmapHandler: BeatmapHandler,
		md5: string,
		mod: string,
		pick?: string,
		teamsize?: number,
		mappoolHandler?: MappoolHandler,
	) {
		this.beatmapHandler = beatmapHandler;
		this.mappoolHandler = mappoolHandler;
		this.data = data;
		this.md5 = md5;
		this.mod = mod;
		this.pick = pick;
		this.teamsize = teamsize;

		const ele = document.createElement("div");
		ele.classList.add(
			"w-[440px]",
			"h-[60px]",
			"flex",
			"rounded-xl",
			"overflow-hidden",
			"border-[length:var(--spacing-custom-border)]",
			"border-surface-0",
			"select-none",
		);
		this.ele = ele;

		const indicator = document.createElement("div");
		indicator.className =
			"flex items-center justify-center w-[0px] bg-white text-[10px] font-medium leading-none text-center overflow-hidden transition-all indicator";

		const body = document.createElement("div");
		body.className =
			"relative flex-1 h-full bg-white flex justify-between items-center gap-3 py-1.5 px-4 text-white overflow-hidden";

		const coverUrl = data.beatmapset?.covers?.slimcover || "";
		if (isSafeImageSrc(coverUrl)) {
			const cover = document.createElement("img");
			cover.src = coverUrl;
			cover.className =
				"absolute top-0 left-0 w-full h-full object-cover object-center";
			body.append(cover);
		}

		const dimOverlay = document.createElement("div");
		dimOverlay.className = "absolute top-0 left-0 w-full h-full bg-crust/70";

		const titleCol = document.createElement("div");
		titleCol.className = "relative truncate shrink-0 flex-1";
		const artistEl = document.createElement("div");
		artistEl.className = "text-xs truncate";
		artistEl.textContent = data.beatmapset?.artist || "";
		const titleEl = document.createElement("div");
		titleEl.className = "font-medium truncate text-[16px]";
		titleEl.textContent = data.beatmapset?.title || "";
		titleCol.append(artistEl, titleEl);

		const diffCol = document.createElement("div");
		diffCol.className =
			"relative truncate text-xs flex flex-col shrink-0 flex-1";
		const versionRow = document.createElement("div");
		versionRow.className = "w-full text-right overflow-hidden flex justify-end";
		const versionSpan = document.createElement("span");
		versionSpan.className = "font-medium truncate";
		versionSpan.textContent = data.version || "";
		versionRow.append("[", versionSpan, "]");

		const ownersRow = document.createElement("div");
		ownersRow.className = "truncate w-full text-right";
		const ownersSpan = document.createElement("span");
		ownersSpan.className = "font-medium";
		const ownerNames = Array.isArray(data.owners)
			? data.owners.map((owner) => owner?.username || "").filter(Boolean)
			: [];
		ownersSpan.textContent =
			ownerNames.length > 0 ? ownerNames.join(", ") : "Unknown";
		ownersRow.append("by ", ownersSpan);
		diffCol.append(versionRow, ownersRow);

		const badgesCol = document.createElement("div");
		badgesCol.className =
			"relative flex flex-col items-center justify-center gap-1 shrink-0";
		const modBadge = createModBadgeElement(mod, icon, pick);
		if (modBadge) badgesCol.append(modBadge);
		if (teamsize) {
			const tsBadge = document.createElement("div");
			tsBadge.className =
				"px-2 py-0.5 text-xs leading-none font-semibold tracking-wider rounded bg-surface-0/90 text-text border border-surface-1/50 shrink-0 select-none";
			tsBadge.textContent = `TS${teamsize}`;
			badgesCol.append(tsBadge);
		}

		const banOverlay = document.createElement("div");
		banOverlay.className = "ban-overlay overlay";
		const banOverlayText = document.createElement("span");
		banOverlayText.className = "ban-overlay-text overlay-text";
		banOverlay.append(banOverlayText);

		body.append(dimOverlay, titleCol, diffCol, badgesCol, banOverlay);
		this.ele.append(indicator, body);

		this.ele.addEventListener("click", (event: MouseEvent) =>
			this.handleClick(event),
		);
		this.ele.addEventListener("contextmenu", (event: MouseEvent) =>
			event.preventDefault(),
		);
	}

	handleClick(event: MouseEvent) {
		event.preventDefault();
		const { shiftKey, ctrlKey } = event;

		const prevStatus = this.status;
		const prevSide = this.side;
		const prevSwitched = this.switchedExName;

		if (shiftKey || ctrlKey) {
			if (this.status === Status.NIL && this.side === Side.NIL) return;

			if (
				(this.status === Status.BANNED || this.status === Status.SWAPPED) &&
				this.mappoolHandler?.clearSwitchByMd5(this.md5)
			) {
				return;
			}

			this.side = Side.NIL;
			this.status = Status.NIL;
			this.switchedExName = null;
			this.updateStatus();
			this.mappoolHandler?.autoPickHandler?.recordAction({
				md5: this.md5,
				previousStatus: prevStatus,
				previousSide: prevSide,
				previousSwitchedExName: prevSwitched,
				newStatus: this.status,
				newSide: this.side,
				newSwitchedExName: this.switchedExName,
				source: "manual",
				timestamp: Date.now(),
			});
			this.mappoolHandler?.updateDisabledOptions();
			return;
		}

		if (this.status === Status.BANNED || this.status === Status.PICKED) {
			return;
		}

		const newSide = this.mappoolHandler?.autoPickHandler
			? this.mappoolHandler.autoPickHandler.getNextSide()
			: this.mappoolHandler?.firstPick === "right"
				? Side.RIGHT
				: Side.LEFT;

		this.side = newSide;
		this.status = Status.PICKED;
		this.updateStatus();

		this.mappoolHandler?.autoPickHandler?.recordAction({
			md5: this.md5,
			previousStatus: prevStatus,
			previousSide: prevSide,
			previousSwitchedExName: prevSwitched,
			newStatus: this.status,
			newSide: this.side,
			newSwitchedExName: this.switchedExName,
			source: "manual",
			timestamp: Date.now(),
		});
		this.mappoolHandler?.updateDisabledOptions();
	}

	updateStatus() {
		const indicator: HTMLDivElement | null =
			this.ele.querySelector(".indicator");
		const overlay: HTMLDivElement | null = this.ele.querySelector(".overlay");

		if (indicator) {
			switch (this.status) {
				case Status.PICKED: {
					indicator.innerHTML = `<span style="writing-mode: vertical-lr; text-orientation: upright;">PICK</span>`;
					indicator.style.width = "20px";
					indicator.style.color = "white";

					switch (this.side) {
						case Side.LEFT: {
							this.beatmapHandler.updatePickedMaps(
								this.md5,
								PickAction.PICK_RED,
							);
							indicator.style.backgroundColor = "var(--color-custom-side-left)";
							break;
						}
						case Side.RIGHT: {
							this.beatmapHandler.updatePickedMaps(
								this.md5,
								PickAction.PICK_BLUE,
							);
							indicator.style.backgroundColor =
								"var(--color-custom-side-right)";
							break;
						}
						default: {
							indicator.style.backgroundColor = "white";
						}
					}
					break;
				}
				case Status.BANNED: {
					this.beatmapHandler.updatePickedMaps(
						this.md5,
						PickAction.REMOVE_PICK,
					);
					indicator.innerHTML = "";
					indicator.style.width = "0px";
					indicator.style.color = "";
					indicator.style.backgroundColor = "";
					break;
				}
				case Status.PROTECTED: {
					this.beatmapHandler.updatePickedMaps(
						this.md5,
						PickAction.REMOVE_PICK,
					);
					indicator.innerHTML = `<span style="writing-mode: vertical-lr; text-orientation: upright;">PROT</span>`;
					indicator.style.width = "20px";
					indicator.style.backgroundColor = "var(--color-custom-protect-badge)";
					indicator.style.color = "var(--color-custom-protect-badge-text)";
					break;
				}
				case Status.SWAPPED: {
					this.beatmapHandler.updatePickedMaps(
						this.md5,
						PickAction.REMOVE_PICK,
					);
					indicator.innerHTML = `<span style="writing-mode: vertical-lr; text-orientation: upright;">IN</span>`;
					indicator.style.width = "20px";
					indicator.style.color = "white";

					switch (this.side) {
						case Side.LEFT: {
							indicator.style.backgroundColor = "var(--color-custom-side-left)";
							break;
						}
						case Side.RIGHT: {
							indicator.style.backgroundColor =
								"var(--color-custom-side-right)";
							break;
						}
						default: {
							indicator.style.backgroundColor = "white";
						}
					}
					break;
				}
				default: {
					this.beatmapHandler.updatePickedMaps(
						this.md5,
						PickAction.REMOVE_PICK,
					);
					indicator.textContent = "";
					indicator.style.width = "0px";
					indicator.style.color = "";
					indicator.style.backgroundColor = "";
				}
			}
		}

		if (overlay) {
			switch (this.status) {
				case Status.BANNED: {
					overlay.classList.add("active");
					const overlayText = overlay.querySelector(".overlay-text");
					const sideColor =
						this.side === Side.LEFT
							? "var(--color-custom-side-left)"
							: this.side === Side.RIGHT
								? "var(--color-custom-side-right)"
								: "white";

					if (overlayText) {
						overlayText.textContent = this.switchedExName
							? `Switched - ${this.switchedExName}`
							: "BANNED";
					}
					overlay.style.color = sideColor;
					break;
				}
				default: {
					overlay.classList.remove("active");
					setTimeout(() => {
						if (!overlay.classList.contains("active")) {
							overlay.style.color = "";
						}
					}, 400);
					break;
				}
			}
		}
	}
}

interface PoolEntry {
	md5: string;
	id: number;
	mod: string;
	icon: string;
	pick?: string;
	teamsize?: number;
	beatmap?: Beatmap;
}

interface PoolBeatmapItem {
	md5: string;
	data: Beatmap;
	mod: string;
	icon: string;
	pick?: string;
	teamsize?: number;
}

class ModContainer {
	mod: string;
	icon: string;
	beatmaps: BeatmapContainer[] = [];
	ele: HTMLDivElement;

	constructor(
		mod: string,
		icon: string,
		items: PoolBeatmapItem[],
		beatmapHandler: BeatmapHandler,
		mappoolHandler?: MappoolHandler,
	) {
		this.mod = mod;
		this.icon = icon;

		const ele = document.createElement("div");
		ele.classList.add("w-full", "flex", "flex-wrap", "gap-3", "justify-center");
		this.ele = ele;

		for (const item of items) {
			const beatmapContainer = new BeatmapContainer(
				item.data,
				item.icon || this.icon,
				beatmapHandler,
				item.md5,
				item.mod || this.mod,
				item.pick,
				item.teamsize,
				mappoolHandler,
			);
			this.ele.append(beatmapContainer.ele);
			this.beatmaps.push(beatmapContainer);
		}
	}
}

class CustomSelect {
	static instances: CustomSelect[] = [];
	static listenerAttached = false;

	container: HTMLElement;
	input: HTMLInputElement | null;
	optionsEl: HTMLElement | null;
	value = "";
	placeholder: string;
	options: { key: string; label: string }[] = [];
	onChange?: (val: string) => void;
	private isOpen = false;

	constructor(
		container: HTMLElement,
		placeholder: string,
		onChange?: (val: string) => void,
	) {
		this.container = container;
		this.placeholder = placeholder;
		this.onChange = onChange;
		this.input = container.querySelector<HTMLInputElement>(".select-input");
		this.optionsEl = container.querySelector<HTMLElement>(".select-options");

		CustomSelect.instances.push(this);
		if (!CustomSelect.listenerAttached) {
			CustomSelect.listenerAttached = true;
			document.addEventListener("click", () => {
				for (const cs of CustomSelect.instances) {
					cs.close();
				}
			});
		}

		if (!this.input || !this.optionsEl) return;

		this.input.addEventListener("focus", () => {
			this.open();
		});

		this.input.addEventListener("click", (e) => {
			e.stopPropagation();
			this.open();
		});

		this.input.addEventListener("input", () => {
			if (!this.isOpen) this.open();
			this.filter(this.input?.value || "");
		});

		this.input.addEventListener("keydown", (e: KeyboardEvent) => {
			if (e.key === "Enter") {
				e.preventDefault();
				const firstVisible = this.optionsEl?.querySelector<HTMLElement>(
					".select-option:not(.hidden):not(.pointer-events-none)",
				);
				if (firstVisible) {
					firstVisible.click();
				}
			} else if (e.key === "Escape") {
				this.close();
				this.input?.blur();
			}
		});

		this.container.addEventListener("focusout", (e: FocusEvent) => {
			const nextTarget = e.relatedTarget as Node | null;
			if (nextTarget && !this.container.contains(nextTarget)) {
				this.close();
			}
		});

		this.optionsEl.addEventListener("click", (e) => {
			e.stopPropagation();
		});

		container
			.querySelector(".select-trigger")
			?.addEventListener("click", (e) => {
				e.stopPropagation();
				if (!this.isOpen) {
					this.open();
					this.input?.focus();
				} else {
					this.close();
				}
			});
	}

	open() {
		if (!this.optionsEl || !this.input) return;
		for (const cs of CustomSelect.instances) {
			if (cs !== this) cs.close();
		}
		const wasOpen = this.isOpen;
		this.isOpen = true;
		if (!wasOpen && this.value) {
			const current = this.options.find((o) => o.key === this.value);
			if (current) {
				this.input.placeholder = current.label;
			}
			this.input.value = "";
		}
		this.filter("");
		this.optionsEl.classList.remove("hidden");
	}

	close() {
		if (!this.optionsEl || !this.input) return;
		this.isOpen = false;
		this.optionsEl.classList.add("hidden");
		this.input.placeholder = this.placeholder;
		if (this.value) {
			const current = this.options.find((o) => o.key === this.value);
			this.input.value = current?.label || "";
		} else {
			this.input.value = "";
		}
		this.filter("");
	}

	filter(query: string) {
		if (!this.optionsEl) return;
		const q = query.toLowerCase().trim();
		this.optionsEl
			.querySelectorAll<HTMLElement>(".select-option")
			.forEach((el) => {
				const txt = el.textContent?.toLowerCase() || "";
				if (!q || txt.includes(q)) {
					el.classList.remove("hidden");
				} else {
					el.classList.add("hidden");
				}
			});
	}

	setOptions(options: { key: string; label: string }[]) {
		if (!this.optionsEl) return;
		this.options = options;
		this.optionsEl.innerHTML = "";

		const def = document.createElement("div");
		def.className =
			"select-option px-2.5 py-1.5 text-xs text-overlay-0 cursor-pointer hover:bg-surface-0 transition-colors";
		def.textContent = "-- Clear Selection --";
		def.addEventListener("mousedown", (e) => e.preventDefault());
		def.addEventListener("click", (e) => {
			e.stopPropagation();
			this.setValue("");
			this.close();
		});
		this.optionsEl.appendChild(def);

		for (const opt of options) {
			const item = document.createElement("div");
			item.className =
				"select-option px-2.5 py-1.5 text-xs text-text cursor-pointer hover:bg-surface-0 transition-colors truncate";
			item.dataset.value = opt.key;
			item.textContent = opt.label;
			item.addEventListener("mousedown", (e) => e.preventDefault());
			item.addEventListener("click", (e) => {
				e.stopPropagation();
				this.setValue(opt.key, opt.label);
				this.close();
			});
			this.optionsEl.appendChild(item);
		}

		if (this.value && this.input) {
			const current = this.options.find((o) => o.key === this.value);
			if (current) {
				this.input.value = current.label;
			}
		}
	}

	setValue(val: string, label?: string, silent = false) {
		this.value = val;
		if (this.input) {
			if (!val) {
				this.input.value = "";
			} else if (label) {
				this.input.value = label;
			} else {
				const opt = this.options.find((o) => o.key === val);
				this.input.value = opt?.label || "";
			}
		}
		if (!silent && this.onChange) {
			this.onChange(val);
		}
	}

	setDisabledValues(disabledVals: string[]) {
		if (!this.optionsEl) return;
		this.optionsEl
			.querySelectorAll<HTMLElement>("[data-value]")
			.forEach((el) => {
				const val = el.dataset.value || "";
				const isDisabled = disabledVals.includes(val) && val !== this.value;
				if (isDisabled) {
					el.classList.add("opacity-30", "pointer-events-none");
				} else {
					el.classList.remove("opacity-30", "pointer-events-none");
				}
			});
	}
}

export default class MappoolHandler {
	beatmaps: Beatmap[] = [];
	mods: ModContainer[] = [];
	beatmapContainers: Map<string, BeatmapContainer> = new Map();
	showMappool = false;
	beatmapHandler?: BeatmapHandler;
	formatHandler?: FormatHandler;
	autoPickHandler?: AutoPickHandler;
	autoSwitchHandler?: AutoSwitchHandler;

	slotSides: Side[] = [Side.LEFT, Side.LEFT, Side.RIGHT, Side.RIGHT];
	firstPick: "left" | "right" | null = null;

	slots: { mainKey: string | null; exKey: string | null }[] = [
		{ mainKey: null, exKey: null },
		{ mainKey: null, exKey: null },
		{ mainKey: null, exKey: null },
		{ mainKey: null, exKey: null },
	];

	mainSelects: CustomSelect[] = [];
	extraSelects: CustomSelect[] = [];
	private teamNameObserver: MutationObserver | null = null;

	constructor(
		beatmapHandler: BeatmapHandler,
		_engine?: ZEngine,
		formatHandler?: FormatHandler,
	) {
		this.beatmapHandler = beatmapHandler;
		this.formatHandler = formatHandler;

		this.setupOrderControls();
		this.setupTeamLabelSync();
		void this.init(beatmapHandler);

		document
			.querySelector("#toggleMappool")
			?.addEventListener("click", () => this.toggleMappool());
		document
			.querySelector("#resetAll")
			?.addEventListener("click", () => this.resetAll());
		document
			.querySelector("#resetPicks")
			?.addEventListener("click", () => this.resetPicks());
		document
			.querySelector("#resetSwitches")
			?.addEventListener("click", () => this.resetSwitches());
	}

	private setupTeamLabelSync() {
		const nameLeft = document.querySelector("#nameLeft");
		const nameRight = document.querySelector("#nameRight");
		const sync = () => this.syncTeamLabels();

		if (nameLeft && nameRight && window.MutationObserver) {
			this.teamNameObserver = new MutationObserver(sync);
			this.teamNameObserver.observe(nameLeft, {
				childList: true,
				characterData: true,
				subtree: true,
			});
			this.teamNameObserver.observe(nameRight, {
				childList: true,
				characterData: true,
				subtree: true,
			});
		}
		sync();
	}

	syncTeamLabels() {
		const leftName =
			document.querySelector("#nameLeft")?.textContent?.trim() || "Team Left";
		const rightName =
			document.querySelector("#nameRight")?.textContent?.trim() || "Team Right";

		const fpLeft = document.querySelector("#firstPickLeft");
		const fpRight = document.querySelector("#firstPickRight");
		if (fpLeft) fpLeft.textContent = leftName;
		if (fpRight) fpRight.textContent = rightName;

		for (let i = 1; i <= 4; i++) {
			const label = document.querySelector(`#switchLabel${i}`);
			if (label) {
				label.textContent = i <= 2 ? leftName : rightName;
			}
		}
	}

	setupOrderControls() {
		document
			.querySelector("#firstPickLeft")
			?.addEventListener("click", () =>
				this.setFirstPick(this.firstPick === "left" ? null : "left"),
			);
		document
			.querySelector("#firstPickRight")
			?.addEventListener("click", () =>
				this.setFirstPick(this.firstPick === "right" ? null : "right"),
			);

		this.updateOrderButtons();
	}

	setFirstPick(val: "left" | "right" | null) {
		this.firstPick = val;
		this.updateOrderButtons();
		this.autoPickHandler?.updateNextPickIndicator();
	}

	private getOrderButtonClass(side: "left" | "right", active: boolean): string {
		const base =
			"flex-1 px-2.5 py-1.5 text-xs rounded-lg cursor-pointer truncate transition-all";
		if (active) {
			const activeColor =
				side === "left"
					? "bg-custom-side-left border-custom-side-left"
					: "bg-custom-side-right border-custom-side-right";
			return `${base} font-bold text-white border-1 shadow-sm ${activeColor}`;
		}
		const inactiveColor =
			side === "left" ? "text-custom-side-left" : "text-custom-side-right";
		return `${base} font-medium bg-base border-1 border-surface-0 hover:bg-surface-0 ${inactiveColor}`;
	}

	updateOrderButtons() {
		const fpLeft = document.querySelector<HTMLButtonElement>("#firstPickLeft");
		const fpRight =
			document.querySelector<HTMLButtonElement>("#firstPickRight");

		if (fpLeft) {
			fpLeft.className = this.getOrderButtonClass(
				"left",
				this.firstPick === "left",
			);
		}
		if (fpRight) {
			fpRight.className = this.getOrderButtonClass(
				"right",
				this.firstPick === "right",
			);
		}
	}

	setMappoolVisible(visible: boolean) {
		this.showMappool = visible;

		if (this.formatHandler) {
			this.formatHandler.updateClipPath(visible);
			return;
		}

		const mappoolContainer =
			document.querySelector<HTMLDivElement>("#mappoolContainer");

		if (mappoolContainer) {
			if (this.showMappool) {
				mappoolContainer.style.clipPath =
					"polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)";
			} else {
				mappoolContainer.style.clipPath =
					"polygon(0% 0%, 0% 0%, 0% 100%, 0% 100%)";
			}
		}
	}

	toggleMappool() {
		this.autoSwitchHandler?.clearMpMapTimer();
		this.setMappoolVisible(!this.showMappool);
	}

	private normalizePoolEntries(
		pool: unknown,
		defaultMod: string,
		defaultIcon: string,
	): PoolEntry[] {
		if (!pool) return [];

		const toEntry = (md5: string, raw: unknown): PoolEntry => {
			const valObj = (raw && typeof raw === "object" ? raw : {}) as Record<
				string,
				unknown
			>;
			const info = (
				valObj.info && typeof valObj.info === "object" ? valObj.info : valObj
			) as Record<string, unknown>;
			return {
				md5: md5.toLowerCase(),
				id: Number(info.id || 0),
				mod: (info.mod as string) || defaultMod,
				icon: (info.icon as string) || defaultIcon,
				pick: info.pick as string | undefined,
				teamsize: typeof info.teamsize === "number" ? info.teamsize : undefined,
				beatmap: info.beatmap as Beatmap | undefined,
			};
		};

		if (Array.isArray(pool)) {
			const results: PoolEntry[] = [];
			for (const item of pool) {
				if (!item || typeof item !== "object") continue;
				const itemObj = item as Record<string, unknown>;
				if (itemObj.md5) {
					results.push(toEntry(String(itemObj.md5), itemObj));
				} else {
					for (const [key, val] of Object.entries(itemObj)) {
						results.push(toEntry(key, val));
					}
				}
			}
			return results;
		}

		if (typeof pool === "object") {
			return Object.entries(pool as Record<string, unknown>).map(([key, val]) =>
				toEntry(key, val),
			);
		}

		return [];
	}

	async init(beatmapHandler: BeatmapHandler) {
		try {
			const json: Data | null = await loadPoolData();
			if (!json) return;

			let mainEntries: PoolEntry[] = [];
			let extraEntries: PoolEntry[] = [];

			if (json.main || json.extra) {
				mainEntries = this.normalizePoolEntries(
					json.main,
					"NM",
					"assets/mods/NM.png",
				);
				extraEntries = this.normalizePoolEntries(
					json.extra,
					"EX",
					"assets/mods/EX.png",
				);
			} else if (json.mappool) {
				for (const modpool of json.mappool) {
					const isEx = modpool.mod.toUpperCase().startsWith("EX");
					for (const id of modpool.maps) {
						const entry: PoolEntry = {
							md5: "",
							id,
							mod: modpool.mod,
							icon: modpool.icon,
						};
						if (isEx) {
							extraEntries.push(entry);
						} else {
							mainEntries.push(entry);
						}
					}
				}
			}

			const mapIds: number[] = Array.from(
				new Set(
					[...mainEntries, ...extraEntries]
						.map((e) => e.id)
						.filter((id) => id > 0),
				),
			);

			const embeddedMap = new Map<number, Beatmap>();
			for (const entry of [...mainEntries, ...extraEntries]) {
				if (entry.beatmap && entry.beatmap.id > 0) {
					embeddedMap.set(entry.beatmap.id, entry.beatmap);
				}
			}
			const missingIds = mapIds.filter((id) => !embeddedMap.has(id));

			if (missingIds.length === 0) {
				this.beatmaps = Array.from(embeddedMap.values());
			} else {
				try {
					const query = new URLSearchParams();
					for (const id of missingIds) {
						query.append("ids", id.toString());
					}

					const {
						data: { beatmaps },
					} = await axios.get(
						`https://api.try-z.net/beatmaps?${query.toString()}`,
					);
					const beatmapMap = new Map<number, Beatmap>(embeddedMap);
					if (Array.isArray(beatmaps)) {
						for (const bm of beatmaps as Beatmap[]) {
							beatmapMap.set(bm.id, bm);
						}
					}
					this.beatmaps = Array.from(beatmapMap.values());
				} catch (e) {
					console.error("Failed to fetch beatmaps from try-z API:", e);
					this.beatmaps = Array.from(embeddedMap.values());
				}
			}

			const mappoolContainer = document.querySelector("#mappoolContainer");

			const createFallbackBeatmap = (entry: PoolEntry): Beatmap => ({
				id: entry.id,
				checksum: entry.md5,
				version: entry.pick || `Map ${entry.id}`,
				owners: [{ username: "Unknown" }],
				beatmapset: {
					artist: "Unknown Artist",
					title: entry.pick || `Map ${entry.id}`,
					covers: {
						slimcover: "",
					},
				},
			});

			const resolveKey = (
				entry: PoolEntry,
				bm: Beatmap,
				fallbackIndex: number,
			): string => {
				const md5 = entry.md5 || (bm.checksum ? bm.checksum.toLowerCase() : "");
				if (md5) return md5;
				if (entry.id > 0) return `id:${entry.id}`;
				if (entry.pick) return `pick:${entry.pick}`;
				return `idx:${fallbackIndex}`;
			};

			const mainPoolItems: PoolBeatmapItem[] = [];
			mainEntries.forEach((entry, idx) => {
				const bm =
					this.beatmaps.find(
						(b) =>
							(entry.md5 &&
								b.checksum &&
								b.checksum.toLowerCase() === entry.md5) ||
							(entry.id > 0 && b.id === entry.id),
					) || createFallbackBeatmap(entry);
				mainPoolItems.push({
					md5: resolveKey(entry, bm, idx),
					data: bm,
					mod: entry.mod,
					icon: entry.icon,
					pick: entry.pick,
					teamsize: entry.teamsize,
				});
			});

			const extraPoolItems: PoolBeatmapItem[] = [];
			for (let i = 0; i < extraEntries.length; i++) {
				const entry = extraEntries[i];
				const bm =
					this.beatmaps.find(
						(b) =>
							(entry.md5 &&
								b.checksum &&
								b.checksum.toLowerCase() === entry.md5) ||
							(entry.id > 0 && b.id === entry.id),
					) || createFallbackBeatmap(entry);
				const fallbackPick =
					extraEntries.length > 1 ? `${entry.mod}${i + 1}` : entry.mod;
				extraPoolItems.push({
					md5: resolveKey(entry, bm, mainEntries.length + i),
					data: bm,
					mod: entry.mod,
					icon: entry.icon,
					pick: entry.pick || fallbackPick,
					teamsize: entry.teamsize,
				});
			}

			if (mainPoolItems.length > 0 && mappoolContainer) {
				const mainContainer = new ModContainer(
					"main",
					"",
					mainPoolItems,
					beatmapHandler,
					this,
				);
				mappoolContainer.append(mainContainer.ele);
				this.mods.push(mainContainer);
				for (const bc of mainContainer.beatmaps) {
					this.beatmapContainers.set(bc.md5, bc);
				}
			}

			if (extraPoolItems.length > 0 && mappoolContainer) {
				const divider = document.createElement("div");
				divider.className = "w-[90%] h-[1px] bg-surface-0 my-1";
				mappoolContainer.append(divider);

				const extraContainer = new ModContainer(
					"extra",
					"",
					extraPoolItems,
					beatmapHandler,
					this,
				);
				mappoolContainer.append(extraContainer.ele);
				this.mods.push(extraContainer);
				for (const bc of extraContainer.beatmaps) {
					this.beatmapContainers.set(bc.md5, bc);
				}
			}

			this.setupMapSwitch(mainPoolItems, extraPoolItems);
			this.formatHandler?.checkCurrentBeatmap();
			this.autoPickHandler?.checkCurrentBeatmap();
		} catch (e) {
			console.error((e as Error).message);
		}
	}

	setupMapSwitch(mainItems: PoolBeatmapItem[], extraItems: PoolBeatmapItem[]) {
		const mainOptions: { key: string; label: string }[] = [];
		mainItems.forEach((item, idx) => {
			const code =
				item.pick ||
				(mainItems.length > 1 ? `${item.mod}${idx + 1}` : item.mod);
			mainOptions.push({
				key: item.md5,
				label: code,
			});
		});

		const extraOptions: { key: string; label: string }[] = [];
		extraItems.forEach((item, idx) => {
			const code =
				item.pick ||
				(extraItems.length > 1 ? `${item.mod}${idx + 1}` : item.mod);
			extraOptions.push({
				key: item.md5,
				label: code,
			});
		});

		this.mainSelects = [];
		this.extraSelects = [];

		for (let i = 1; i <= 4; i++) {
			const mainEl = document.querySelector<HTMLElement>(`#switchMain${i}`);
			if (mainEl) {
				const cs = new CustomSelect(mainEl, "-- Main Map --", () =>
					this.handleSlotChange(i - 1),
				);
				cs.setOptions(mainOptions);
				this.mainSelects.push(cs);
			}

			const extraEl = document.querySelector<HTMLElement>(`#switchExtra${i}`);
			if (extraEl) {
				const cs = new CustomSelect(extraEl, "-- EX Map --", () =>
					this.handleSlotChange(i - 1),
				);
				cs.setOptions(extraOptions);
				this.extraSelects.push(cs);
			}
		}
	}

	clearSwitchByMd5(md5: string): boolean {
		const norm = md5.toLowerCase();
		let cleared = false;

		for (let i = 0; i < this.slots.length; i++) {
			const slot = this.slots[i];
			let changed = false;
			if (slot.mainKey?.toLowerCase() === norm) {
				this.mainSelects[i]?.setValue("", undefined, true);
				changed = true;
			}
			if (slot.exKey?.toLowerCase() === norm) {
				this.extraSelects[i]?.setValue("", undefined, true);
				changed = true;
			}
			if (changed) {
				this.handleSlotChange(i);
				cleared = true;
			}
		}

		return cleared;
	}

	handleSlotChange(slotIndex: number) {
		const newMainKey = this.mainSelects[slotIndex]?.value || null;
		const newExKey = this.extraSelects[slotIndex]?.value || null;

		const side =
			this.slotSides[slotIndex] ?? (slotIndex < 2 ? Side.LEFT : Side.RIGHT);

		const prevMainKey = this.slots[slotIndex].mainKey;
		const prevExKey = this.slots[slotIndex].exKey;

		// Revert previous main map if changed
		if (prevMainKey !== null && prevMainKey !== newMainKey) {
			const prevMain = this.beatmapContainers.get(prevMainKey);
			if (prevMain && prevMain.status === Status.BANNED) {
				prevMain.status = Status.NIL;
				prevMain.side = Side.NIL;
				prevMain.switchedExName = null;
				prevMain.updateStatus();
			}
		}

		// Revert previous EX map if changed
		if (prevExKey !== null && prevExKey !== newExKey) {
			const prevEx = this.beatmapContainers.get(prevExKey);
			if (prevEx && prevEx.status === Status.SWAPPED) {
				prevEx.status = Status.NIL;
				prevEx.side = Side.NIL;
				prevEx.updateStatus();
			}
		}

		this.slots[slotIndex].mainKey = newMainKey;
		this.slots[slotIndex].exKey = newExKey;

		// Resolve EX map name if selected
		let exName: string | null = null;
		if (newExKey !== null) {
			const currEx = this.beatmapContainers.get(newExKey);
			if (currEx) {
				if (currEx.status === Status.PICKED) {
					this.autoPickHandler?.removeHistoryForMd5(currEx.md5);
				}
				exName = currEx.pick || currEx.mod || "EX";
				currEx.side = side;
				currEx.status = Status.SWAPPED;
				currEx.updateStatus();
			}
		}

		// Apply new main map
		if (newMainKey !== null) {
			const currMain = this.beatmapContainers.get(newMainKey);
			if (currMain) {
				if (currMain.status === Status.PICKED) {
					this.autoPickHandler?.removeHistoryForMd5(currMain.md5);
				}
				currMain.side = side;
				currMain.status = Status.BANNED;
				currMain.switchedExName = exName;
				currMain.updateStatus();
			}
		}

		this.updateDisabledOptions();
	}

	resetSwitches() {
		for (let i = 0; i < 4; i++) {
			this.mainSelects[i]?.setValue("", undefined, true);
			this.extraSelects[i]?.setValue("", undefined, true);

			const slot = this.slots[i];
			if (slot.mainKey !== null) {
				const mainContainer = this.beatmapContainers.get(slot.mainKey);
				if (mainContainer && mainContainer.status === Status.BANNED) {
					mainContainer.status = Status.NIL;
					mainContainer.side = Side.NIL;
					mainContainer.switchedExName = null;
					mainContainer.updateStatus();
				}
				slot.mainKey = null;
			}

			if (slot.exKey !== null) {
				const exContainer = this.beatmapContainers.get(slot.exKey);
				if (exContainer && exContainer.status === Status.SWAPPED) {
					exContainer.status = Status.NIL;
					exContainer.side = Side.NIL;
					exContainer.updateStatus();
				}
				slot.exKey = null;
			}
		}

		this.updateDisabledOptions();
	}

	resetPicks() {
		const activeExSides = new Map<string, Side>();
		this.slots.forEach((slot, idx) => {
			if (slot.exKey) {
				const side = this.slotSides[idx] ?? (idx < 2 ? Side.LEFT : Side.RIGHT);
				activeExSides.set(slot.exKey, side);
			}
		});

		for (const container of this.beatmapContainers.values()) {
			if (container.status === Status.PICKED) {
				const swappedSide = activeExSides.get(container.md5);
				if (swappedSide !== undefined) {
					container.status = Status.SWAPPED;
					container.side = swappedSide;
				} else {
					container.status = Status.NIL;
					container.side = Side.NIL;
				}
				container.updateStatus();
			}
		}

		if (this.beatmapHandler) {
			this.beatmapHandler.redPickedMaps.clear();
			this.beatmapHandler.bluePickedMaps.clear();
			this.beatmapHandler.updatePicker();
		}

		this.autoPickHandler?.reset();
		this.updateDisabledOptions();

		if (this.formatHandler) {
			this.formatHandler.checkCurrentBeatmap();
		}
	}

	resetAll() {
		this.setFirstPick(null);
		this.autoPickHandler?.reset();

		this.resetSwitches();

		for (const container of this.beatmapContainers.values()) {
			if (container.status !== Status.NIL || container.side !== Side.NIL) {
				container.status = Status.NIL;
				container.side = Side.NIL;
				container.switchedExName = null;
				container.updateStatus();
			}
		}

		if (this.beatmapHandler) {
			this.beatmapHandler.redPickedMaps.clear();
			this.beatmapHandler.bluePickedMaps.clear();
			this.beatmapHandler.updatePicker();
		}

		this.updateDisabledOptions();

		if (this.formatHandler) {
			this.formatHandler.checkCurrentBeatmap();
		}
	}

	updateDisabledOptions() {
		const selectedMainKeys = this.slots
			.map((s) => s.mainKey)
			.filter((k): k is string => k !== null);
		const selectedExKeys = this.slots
			.map((s) => s.exKey)
			.filter((k): k is string => k !== null);

		for (const s of this.mainSelects) {
			s.setDisabledValues(selectedMainKeys);
		}
		for (const s of this.extraSelects) {
			s.setDisabledValues(selectedExKeys);
		}
	}
}
