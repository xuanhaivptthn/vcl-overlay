import axios from "axios";
import type { Beatmap, Data } from "../types";
import type BeatmapHandler from "./BeatmapHandler";
import { PickAction } from "./BeatmapHandler";
import type ZEngine from "@fukutotojido/z-engine";
import type FormatHandler from "./FormatHandler";

enum Status {
	NIL = 0,
	PICKED = 1,
	BANNED = 2,
	PROTECTED = 3,
	SWAPPED = 4,
}

enum Side {
	NIL = 0,
	LEFT = 1,
	RIGHT = 2,
}

// Temporary: flag to disable mod icons and fallback to text
const ENABLE_MOD_ICONS = false;

function getModColorClass(mod: string): string {
	const modUpper = mod.toUpperCase();
	if (modUpper.startsWith("EX")) return "text-[#eba0ac] border-[#eba0ac]/40";
	if (modUpper.includes("DT") || modUpper.includes("NC")) return "text-[#cba6f7] border-[#cba6f7]/40";
	if (modUpper.includes("HR")) return "text-red border-red/40";
	if (modUpper.includes("HD")) return "text-yellow border-yellow/40";
	if (modUpper.includes("FM")) return "text-green border-green/40";
	if (modUpper.includes("TB")) return "text-[#fab387] border-[#fab387]/40";
	if (modUpper.includes("EZ")) return "text-green border-green/40";
	if (modUpper.includes("RX")) return "text-[#94e2d5] border-[#94e2d5]/40";
	if (modUpper.includes("SD") || modUpper.includes("PF")) return "text-yellow border-yellow/40";
	if (modUpper.includes("NM")) return "text-blue border-blue/40";
	return "text-text border-surface-1/50";
}

function cleanMod(mod?: string, pick?: string): string {
	if (!mod) return "";
	const isExPick =
		(pick && pick.toUpperCase().startsWith("EX")) ||
		mod.toUpperCase().startsWith("EX");
	if (isExPick) {
		return mod.replace(/^EX/i, "").trim();
	}
	return mod;
}

function renderModBadge(mod?: string, icon?: string, pick?: string): string {
	const displayMod = cleanMod(mod, pick);
	const textBadge = displayMod
		? `<div class="px-1.5 py-0.5 text-[10px] leading-none font-bold tracking-wider rounded bg-surface-0/90 ${getModColorClass(displayMod)} border shrink-0 select-none">${displayMod}</div>`
		: "";

	if (ENABLE_MOD_ICONS && icon) {
		return `
			<div class="relative flex items-center justify-center">
				<img src="${icon}" class="relative w-[34px] object-contain object-center" onerror="this.style.display='none'; this.nextElementSibling?.classList.remove('hidden');" />
				<div class="hidden">${textBadge}</div>
			</div>
		`;
	}

	return textBadge;
}

class BeatmapContainer {
	beatmapHandler: BeatmapHandler;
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
	) {
		this.beatmapHandler = beatmapHandler;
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
			"border-spacing-custom-border",
			"border-surface-0",
			"select-none",
		);
		this.ele = ele;

		const teamsizeBadge = teamsize
			? `<div class="px-1.5 py-0.5 text-[9px] leading-none font-semibold tracking-wider rounded bg-surface-0/90 text-text border border-surface-1/50 shrink-0 select-none">TS${teamsize}</div>`
			: "";

		const modBadge = renderModBadge(mod, icon, pick);

		this.ele.innerHTML = `
		<div 
			class="flex justify-center w-[0px] bg-white text-[10px] font-medium leading-none text-center align-center overflow-hidden transition-all indicator"
		></div>
		<div 
			class="relative flex-1 h-full bg-white flex justify-between items-center gap-4 p-2.5 px-4 text-white overflow-hidden"
		>
			<img src="${data.beatmapset.covers.slimcover}" class="absolute top-0 left-0 w-full h-full object-cover object-center"/>
			<div class="absolute top-0 left-0 w-full h-full bg-crust/70"></div>
			<div class="relative truncate shrink-0 flex-1">
				<div class="text-xs truncate">${data.beatmapset.artist}</div>
				<div class="font-medium truncate text-md">${data.beatmapset.title}</div>
			</div>
			<div class="relative truncate text-xs flex flex-col shrink-0 flex-1">
				<div class="w-full text-right overflow-hidden flex justify-end">[<span class="font-medium truncate">${data.version}</span>]</div> 
				<div class="truncate w-full text-right">by <span class="font-medium">${data.owners.map((owner) => owner.username).join(", ")}</span></div>
			</div>
			<div class="relative flex flex-col items-center justify-center gap-0.5 shrink-0">
				${modBadge}
				${teamsizeBadge}
			</div>
			<div class="ban-overlay overlay">
				<span class="ban-overlay-text overlay-text"></span>
			</div>
		</div>
		`;

		this.ele.addEventListener("click", (event: MouseEvent) =>
			this.handleClick(event),
		);
		this.ele.addEventListener("contextmenu", (event: MouseEvent) =>
			this.handleClick(event),
		);
	}

	handleClick(event: MouseEvent) {
		event.preventDefault();
		const { shiftKey, ctrlKey, type } = event;

		if (shiftKey || ctrlKey) {
			this.side = Side.NIL;
			this.status = Status.NIL;
			this.switchedExName = null;
			this.updateStatus();
			return;
		}

		if (this.status === Status.BANNED) {
			return;
		}

		switch (type) {
			case "click": {
				this.side = Side.LEFT;
				this.status = Status.PICKED;
				this.updateStatus();
				break;
			}
			case "contextmenu": {
				this.side = Side.RIGHT;
				this.status = Status.PICKED;
				this.updateStatus();
				break;
			}
		}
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
								this.data.id,
							);
							indicator.style.backgroundColor =
								"var(--color-custom-side-left)";
							break;
						}
						case Side.RIGHT: {
							this.beatmapHandler.updatePickedMaps(
								this.md5,
								PickAction.PICK_BLUE,
								this.data.id,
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
						this.data.id,
					);
					indicator.innerHTML = "";
					indicator.style.width = "0px";
					indicator.style.color = "";
					indicator.style.backgroundColor = "";
					break;
				}
				case Status.PROTECTED: {
					indicator.innerHTML = `<span style="writing-mode: vertical-lr; text-orientation: upright;">PROT</span>`;
					indicator.style.width = "20px";
					indicator.style.backgroundColor = "var(--color-custom-protect-badge)";
					indicator.style.color = "var(--color-custom-protect-badge-text)";

					switch (this.side) {
						case Side.LEFT: {
							this.beatmapHandler.updatePickedMaps(
								this.md5,
								PickAction.REMOVE_PICK,
								this.data.id,
							);
							break;
						}
						case Side.RIGHT: {
							this.beatmapHandler.updatePickedMaps(
								this.md5,
								PickAction.REMOVE_PICK,
								this.data.id,
							);
							break;
						}
					}
					break;
				}
				case Status.SWAPPED: {
					indicator.innerHTML = `<span style="writing-mode: vertical-lr; text-orientation: upright;">IN</span>`;
					indicator.style.width = "20px";
					indicator.style.color = "white";

					switch (this.side) {
						case Side.LEFT: {
							indicator.style.backgroundColor =
								"var(--color-custom-side-left)";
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
						this.data.id,
					);
					indicator.textContent = "";
					indicator.style.width = "0px";
					indicator.style.color = "";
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
					overlay.style.color = "";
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
	input: HTMLInputElement;
	optionsEl: HTMLElement;
	value: string = "";
	placeholder: string;
	options: { key: string; label: string }[] = [];
	onChange?: (val: string) => void;

	constructor(
		container: HTMLElement,
		placeholder: string,
		onChange?: (val: string) => void,
	) {
		this.container = container;
		this.placeholder = placeholder;
		this.onChange = onChange;
		this.input = container.querySelector(".select-input") as HTMLInputElement;
		this.optionsEl = container.querySelector(".select-options") as HTMLElement;

		CustomSelect.instances.push(this);
		if (!CustomSelect.listenerAttached) {
			CustomSelect.listenerAttached = true;
			document.addEventListener("click", () => {
				for (const cs of CustomSelect.instances) {
					cs.close();
				}
			});
		}

		this.input.addEventListener("focus", () => {
			this.open();
		});

		this.input.addEventListener("click", (e) => {
			e.stopPropagation();
			this.open();
		});

		this.input.addEventListener("input", () => {
			this.open();
			this.filter(this.input.value);
		});

		this.input.addEventListener("keydown", (e: KeyboardEvent) => {
			if (e.key === "Enter") {
				e.preventDefault();
				const firstVisible = this.optionsEl.querySelector<HTMLElement>(
					".select-option:not(.hidden):not(.pointer-events-none)",
				);
				if (firstVisible) {
					firstVisible.click();
				}
			} else if (e.key === "Escape") {
				this.close();
				this.input.blur();
			}
		});

		container
			.querySelector(".select-trigger")
			?.addEventListener("click", (e) => {
				e.stopPropagation();
				if (this.optionsEl.classList.contains("hidden")) {
					this.open();
					this.input.focus();
				} else {
					this.close();
				}
			});
	}

	open() {
		for (const cs of CustomSelect.instances) {
			if (cs !== this) cs.close();
		}
		this.filter("");
		this.optionsEl.classList.remove("hidden");
	}

	close() {
		this.optionsEl.classList.add("hidden");
		if (this.value) {
			const current = this.options.find(
				(o) => o.key === this.value,
			);
			this.input.value = current?.label || "";
		} else {
			this.input.value = "";
		}
		this.filter("");
	}

	filter(query: string) {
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
		this.options = options;
		this.optionsEl.innerHTML = "";

		const def = document.createElement("div");
		def.className =
			"select-option px-2.5 py-1.5 text-xs text-overlay-0 cursor-pointer hover:bg-surface-0 transition-colors";
		def.textContent = "-- Clear Selection --";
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
			item.addEventListener("click", (e) => {
				e.stopPropagation();
				this.setValue(opt.key, opt.label);
				this.close();
			});
			this.optionsEl.appendChild(item);
		}

		if (this.value) {
			const current = this.options.find((o) => o.key === this.value);
			if (current) {
				this.input.value = current.label;
			}
		}
	}

	setValue(val: string, label?: string) {
		this.value = val;
		if (!val) {
			this.input.value = "";
		} else {
			if (label) {
				this.input.value = label;
			} else {
				const opt = this.options.find((o) => o.key === val);
				this.input.value = opt?.label || "";
			}
		}
		if (this.onChange) {
			this.onChange(val);
		}
	}

	setDisabledValues(disabledVals: string[]) {
		this.optionsEl
			.querySelectorAll<HTMLElement>("[data-value]")
			.forEach((el) => {
				const val = el.dataset.value || "";
				const isDisabled =
					disabledVals.includes(val) && val !== this.value;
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

	slotSides: Side[] = [Side.LEFT, Side.RIGHT, Side.LEFT, Side.RIGHT];

	firstBan: "left" | "right" | null = null;
	firstPick: "left" | "right" | null = null;

	slots: { mainKey: string | null; exKey: string | null }[] = [
		{ mainKey: null, exKey: null },
		{ mainKey: null, exKey: null },
		{ mainKey: null, exKey: null },
		{ mainKey: null, exKey: null },
	];

	mainSelects: CustomSelect[] = [];
	extraSelects: CustomSelect[] = [];

	constructor(
		beatmapHandler: BeatmapHandler,
		_engine?: ZEngine,
		formatHandler?: FormatHandler,
	) {
		this.beatmapHandler = beatmapHandler;
		this.formatHandler = formatHandler;

		this.setupOrderControls();
		this.init(beatmapHandler);

		document
			.querySelector("#toggleMappool")
			?.addEventListener("click", () => this.toggleMappool());
		document
			.querySelector("#resetAll")
			?.addEventListener("click", () => this.resetAll());
		document
			.querySelector("#resetSwitches")
			?.addEventListener("click", () => this.resetSwitches());
	}

	setupOrderControls() {
		const firstBanRadios = document.querySelectorAll<HTMLInputElement>(
			'input[name="firstBan"]',
		);
		firstBanRadios.forEach((radio) => {
			radio.addEventListener("change", () => {
				if (radio.checked) {
					this.setFirstBan(radio.value as "left" | "right");
				}
			});
			radio.addEventListener("click", () => {
				if (this.firstBan === radio.value) {
					radio.checked = false;
					this.setFirstBan(null);
				}
			});
		});

		const firstPickRadios = document.querySelectorAll<HTMLInputElement>(
			'input[name="firstPick"]',
		);
		firstPickRadios.forEach((radio) => {
			radio.addEventListener("change", () => {
				if (radio.checked) {
					this.setFirstPick(radio.value as "left" | "right");
				}
			});
			radio.addEventListener("click", () => {
				if (this.firstPick === radio.value) {
					radio.checked = false;
					this.setFirstPick(null);
				}
			});
		});

		this.updateMapSwitchOrder();
	}

	setFirstBan(val: "left" | "right" | null) {
		this.firstBan = val;
		const firstBanRadios = document.querySelectorAll<HTMLInputElement>(
			'input[name="firstBan"]',
		);
		firstBanRadios.forEach((radio) => {
			radio.checked = radio.value === val;
		});
		this.updateMapSwitchOrder();
	}

	setFirstPick(val: "left" | "right" | null) {
		this.firstPick = val;
		const firstPickRadios = document.querySelectorAll<HTMLInputElement>(
			'input[name="firstPick"]',
		);
		firstPickRadios.forEach((radio) => {
			radio.checked = radio.value === val;
		});
	}

	updateMapSwitchOrder() {
		let sides: Side[];

		if (this.firstBan === "left") {
			sides = [Side.LEFT, Side.RIGHT, Side.RIGHT, Side.LEFT];
		} else if (this.firstBan === "right") {
			sides = [Side.RIGHT, Side.LEFT, Side.LEFT, Side.RIGHT];
		} else {
			sides = [Side.LEFT, Side.RIGHT, Side.LEFT, Side.RIGHT];
		}

		this.slotSides = sides;

		for (let i = 0; i < 4; i++) {
			const side = sides[i];
			const labelEl = document.querySelector<HTMLDivElement>(
				`#switchLabel${i + 1}`,
			);
			if (labelEl) {
				const isLeft = side === Side.LEFT;
				labelEl.textContent = isLeft ? "Team Left" : "Team Right";
				if (isLeft) {
					labelEl.classList.remove("text-custom-side-right");
					labelEl.classList.add("text-custom-side-left");
				} else {
					labelEl.classList.remove("text-custom-side-left");
					labelEl.classList.add("text-custom-side-right");
				}
			}

			// Update any already selected maps in this slot
			if (this.slots[i]?.mainKey !== null && this.slots[i]?.mainKey !== undefined) {
				const currMain = this.beatmapContainers.get(this.slots[i].mainKey!);
				if (currMain) {
					currMain.side = side;
					currMain.updateStatus();
				}
			}

			if (this.slots[i]?.exKey !== null && this.slots[i]?.exKey !== undefined) {
				const currEx = this.beatmapContainers.get(this.slots[i].exKey!);
				if (currEx) {
					currEx.side = side;
					currEx.updateStatus();
				}
			}
		}
	}

	toggleMappool() {
		this.showMappool = !this.showMappool;

		const mappoolContainer =
			document.querySelector<HTMLDivElement>("#mappoolContainer");

		if (!mappoolContainer) return;

		if (this.showMappool) {
			mappoolContainer.style.clipPath =
				"polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)";
		} else {
			mappoolContainer.style.clipPath =
				"polygon(0% 0%, 0% 0%, 0% 100%, 0% 100%)";
		}

		if (this.formatHandler) {
			this.formatHandler.updateClipPath(this.showMappool);
		} else {
			const background = document.querySelector<HTMLDivElement>("#background");
			if (background) {
				background.style.clipPath = this.showMappool
					? "polygon(0% 0%, 100% 0%, 100% 100px, 100% 100px, 100% 820px, 100% 820px, 100% 100%, 0% 100%)"
					: "polygon(0% 0%, 100% 0%, 100% 100px, 0% 100px, 0% 820px, 100% 820px, 100% 100%, 0% 100%)";
			}
		}
	}

	private normalizePoolEntries(
		pool: any,
		defaultMod: string,
		defaultIcon: string,
	): PoolEntry[] {
		if (!pool) return [];

		if (Array.isArray(pool)) {
			const results: PoolEntry[] = [];
			for (const item of pool) {
				if (!item) continue;
				if (item.md5) {
					const info = item.info || item;
					results.push({
						md5: item.md5.toLowerCase(),
						id: Number(info.id || 0),
						mod: info.mod || defaultMod,
						icon: info.icon || defaultIcon,
						pick: info.pick,
						teamsize:
							typeof info.teamsize === "number"
								? info.teamsize
								: undefined,
					});
				} else {
					const entries = Object.entries(item);
					if (entries.length > 0) {
						const [key, val] = entries[0];
						const info = (val as any)?.info || val || {};
						results.push({
							md5: key.toLowerCase(),
							id: Number(info.id || 0),
							mod: info.mod || defaultMod,
							icon: info.icon || defaultIcon,
							pick: info.pick,
							teamsize:
								typeof info.teamsize === "number"
									? info.teamsize
									: undefined,
						});
					}
				}
			}
			return results;
		}

		if (typeof pool === "object") {
			return Object.entries(pool).map(([key, val]: [string, any]) => {
				const info = val?.info || val || {};
				return {
					md5: key.toLowerCase(),
					id: Number(info.id || 0),
					mod: info.mod || defaultMod,
					icon: info.icon || defaultIcon,
					pick: info.pick,
					teamsize:
						typeof info.teamsize === "number"
							? info.teamsize
							: undefined,
				};
			});
		}

		return [];
	}

	async init(beatmapHandler: BeatmapHandler) {
		try {
			const json: Data = (await axios.get("./data.json")).data;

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

			const query = new URLSearchParams();
			for (const id of mapIds) {
				query.append("ids", id.toString());
			}

			const {
				data: { beatmaps },
			} = await axios.get(`https://api.try-z.net/beatmaps?${query.toString()}`);
			this.beatmaps = beatmaps;

			const mappoolContainer = document.querySelector("#mappoolContainer");

			const mainPoolItems: PoolBeatmapItem[] = [];
			for (const entry of mainEntries) {
				const bm = this.beatmaps.find(
					(b) =>
						(entry.md5 &&
							b.checksum &&
							b.checksum.toLowerCase() === entry.md5) ||
						(entry.id > 0 && b.id === entry.id),
				);
				if (!bm) continue;
				mainPoolItems.push({
					md5: entry.md5 || (bm.checksum ? bm.checksum.toLowerCase() : ""),
					data: bm,
					mod: entry.mod,
					icon: entry.icon,
					pick: entry.pick,
					teamsize: entry.teamsize,
				});
			}

			const extraPoolItems: PoolBeatmapItem[] = [];
			for (let i = 0; i < extraEntries.length; i++) {
				const entry = extraEntries[i];
				const bm = this.beatmaps.find(
					(b) =>
						(entry.md5 &&
							b.checksum &&
							b.checksum.toLowerCase() === entry.md5) ||
						(entry.id > 0 && b.id === entry.id),
				);
				if (!bm) continue;
				const fallbackPick =
					extraEntries.length > 1 ? `${entry.mod}${i + 1}` : entry.mod;
				extraPoolItems.push({
					md5: entry.md5 || (bm.checksum ? bm.checksum.toLowerCase() : ""),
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
				);
				mappoolContainer.append(extraContainer.ele);
				this.mods.push(extraContainer);
				for (const bc of extraContainer.beatmaps) {
					this.beatmapContainers.set(bc.md5, bc);
				}
			}

			this.setupMapSwitch(mainPoolItems, extraPoolItems);
			this.formatHandler?.checkCurrentBeatmap();
		} catch (e) {
			console.error((e as Error).message);
		}
	}

	setupMapSwitch(
		mainItems: PoolBeatmapItem[],
		extraItems: PoolBeatmapItem[],
	) {
		const mainOptions: { key: string; label: string }[] = [];
		mainItems.forEach((item, idx) => {
			const bm = item.data;
			const code =
				item.pick ||
				(mainItems.length > 1 ? `${item.mod}${idx + 1}` : item.mod);
			mainOptions.push({
				key: item.md5,
				label: `${code} ${bm.beatmapset.title} - ${bm.version}`,
			});
		});

		const extraOptions: { key: string; label: string }[] = [];
		extraItems.forEach((item, idx) => {
			const bm = item.data;
			const code =
				item.pick ||
				(extraItems.length > 1 ? `${item.mod}${idx + 1}` : item.mod);
			extraOptions.push({
				key: item.md5,
				label: `${code} ${bm.beatmapset.title} - ${bm.version}`,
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

	handleSlotChange(slotIndex: number) {
		const newMainKey = this.mainSelects[slotIndex]?.value || null;
		const newExKey = this.extraSelects[slotIndex]?.value || null;

		const side =
			this.slotSides[slotIndex] ??
			(slotIndex % 2 === 0 ? Side.LEFT : Side.RIGHT);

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
			this.mainSelects[i]?.setValue("");
			this.extraSelects[i]?.setValue("");

			if (this.slots[i].mainKey !== null) {
				const mainContainer = this.beatmapContainers.get(
					this.slots[i].mainKey!,
				);
				if (mainContainer && mainContainer.status === Status.BANNED) {
					mainContainer.status = Status.NIL;
					mainContainer.side = Side.NIL;
					mainContainer.switchedExName = null;
					mainContainer.updateStatus();
				}
				this.slots[i].mainKey = null;
			}

			if (this.slots[i].exKey !== null) {
				const exContainer = this.beatmapContainers.get(this.slots[i].exKey!);
				if (exContainer && exContainer.status === Status.SWAPPED) {
					exContainer.status = Status.NIL;
					exContainer.side = Side.NIL;
					exContainer.updateStatus();
				}
				this.slots[i].exKey = null;
			}
		}

		this.updateDisabledOptions();
	}

	resetAll() {
		this.setFirstBan(null);
		this.setFirstPick(null);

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

		this.mainSelects.forEach((s) => s.setDisabledValues(selectedMainKeys));
		this.extraSelects.forEach((s) => s.setDisabledValues(selectedExKeys));
	}
}
