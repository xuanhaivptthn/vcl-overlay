import axios from "axios";
import type { Beatmap, Data, Modpool } from "../types";
import type BeatmapHandler from "./BeatmapHandler";
import { PickAction } from "./BeatmapHandler";
import type ZEngine from "@fukutotojido/z-engine";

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

class BeatmapContainer {
	beatmapHandler: BeatmapHandler;
	data: Beatmap;
	status = Status.NIL;
	side = Side.NIL;
	ele: HTMLDivElement;

	constructor(data: Beatmap, icon: string, beatmapHandler: BeatmapHandler) {
		this.beatmapHandler = beatmapHandler;
		this.data = data;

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

		this.ele.innerHTML = `
		<div 
			class="flex justify-center w-[0px] bg-white text-[10px] font-medium leading-none text-center align-center overflow-hidden transition-all indicator"
		></div>
		<div 
			class="relative flex-1 h-full bg-white flex justify-between items-center gap-5 p-2.5 px-5 text-white overflow-hidden"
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
			<img src="${icon}" class="relative w-[40px] object-contain object-center" />
			<div class="absolute top-0 left-0 w-full h-full bg-black/50 opacity-0 transition-all overlay"></div>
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
		const { shiftKey, ctrlKey, altKey, type } = event;

		switch (type) {
			case "click": {
				if (shiftKey) {
					this.side = Side.LEFT;
					this.status = Status.BANNED;
					this.updateStatus();
					return;
				}

				if (ctrlKey) {
					this.side = Side.NIL;
					this.status = Status.NIL;
					this.updateStatus();
					return;
				}

				if (altKey) {
					this.side = Side.LEFT;
					this.status = Status.PROTECTED;
					this.updateStatus();
					return;
				}

				this.side = Side.LEFT;
				this.status = Status.PICKED;
				this.updateStatus();
				break;
			}
			case "contextmenu": {
				if (shiftKey) {
					this.side = Side.RIGHT;
					this.status = Status.BANNED;
					this.updateStatus();
					return;
				}

				if (ctrlKey) {
					this.side = Side.NIL;
					this.status = Status.NIL;
					this.updateStatus();
					return;
				}

				if (altKey) {
					this.side = Side.RIGHT;
					this.status = Status.PROTECTED;
					this.updateStatus();
					return;
				}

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
								this.data.id,
								PickAction.PICK_RED,
							);
							indicator.style.backgroundColor =
								"var(--color-custom-side-left)";
							break;
						}
						case Side.RIGHT: {
							this.beatmapHandler.updatePickedMaps(
								this.data.id,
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
					indicator.innerHTML = `<span style="writing-mode: vertical-lr; text-orientation: upright;">BAN</span>`;
					indicator.style.width = "20px";
					indicator.style.backgroundColor = "var(--color-custom-ban-badge)";

					switch (this.side) {
						case Side.LEFT: {
							this.beatmapHandler.updatePickedMaps(
								this.data.id,
								PickAction.REMOVE_PICK,
							);
							indicator.style.color = "var(--color-custom-side-left)";
							break;
						}
						case Side.RIGHT: {
							this.beatmapHandler.updatePickedMaps(
								this.data.id,
								PickAction.REMOVE_PICK,
							);
							indicator.style.color = "var(--color-custom-side-right)";
							break;
						}
						default: {
							indicator.style.color = "";
						}
					}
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
								this.data.id,
								PickAction.REMOVE_PICK,
							);
							break;
						}
						case Side.RIGHT: {
							this.beatmapHandler.updatePickedMaps(
								this.data.id,
								PickAction.REMOVE_PICK,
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
						this.data.id,
						PickAction.REMOVE_PICK,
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
					overlay.style.opacity = "100%";
					break;
				}
				default: {
					overlay.style.opacity = "";
				}
			}
		}
	}
}

class ModContainer {
	mod: string;
	icon: string;
	beatmaps: BeatmapContainer[] = [];
	ele: HTMLDivElement;

	constructor(
		{ maps, mod, icon }: Modpool,
		mapsData: Beatmap[],
		beatmapHandler: BeatmapHandler,
	) {
		this.mod = mod;
		this.icon = icon;

		const ele = document.createElement("div");
		ele.classList.add("w-full", "flex", "flex-wrap", "gap-3", "justify-center");
		this.ele = ele;

		for (const id of maps) {
			const mapData = mapsData.find((map) => map.id === id);
			if (!mapData) continue;

			const beatmapContainer = new BeatmapContainer(
				mapData,
				this.icon,
				beatmapHandler,
			);
			this.ele.append(beatmapContainer.ele);
			this.beatmaps.push(beatmapContainer);
		}
	}
}

class CustomSelect {
	container: HTMLElement;
	input: HTMLInputElement;
	optionsEl: HTMLElement;
	value: string = "";
	placeholder: string;
	options: { id: number; label: string }[] = [];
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
		document
			.querySelectorAll(".select-options")
			.forEach((el) => el.classList.add("hidden"));
		this.optionsEl.classList.remove("hidden");
	}

	close() {
		this.optionsEl.classList.add("hidden");
		if (this.value) {
			const current = this.options.find(
				(o) => o.id.toString() === this.value,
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

	setOptions(options: { id: number; label: string }[]) {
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
			item.dataset.value = opt.id.toString();
			item.textContent = opt.label;
			item.addEventListener("click", (e) => {
				e.stopPropagation();
				this.setValue(opt.id.toString(), opt.label);
				this.close();
			});
			this.optionsEl.appendChild(item);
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
				const opt = this.options.find((o) => o.id.toString() === val);
				this.input.value = opt?.label || "";
			}
		}
		if (this.onChange) {
			this.onChange(val);
		}
	}

	setDisabledValues(disabledVals: number[]) {
		this.optionsEl
			.querySelectorAll<HTMLElement>("[data-value]")
			.forEach((el) => {
				const val = Number(el.dataset.value);
				const isDisabled =
					disabledVals.includes(val) && val.toString() !== this.value;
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
	beatmapContainers: Map<number, BeatmapContainer> = new Map();
	showMappool = false;

	slots: { mainId: number | null; exId: number | null }[] = [
		{ mainId: null, exId: null },
		{ mainId: null, exId: null },
		{ mainId: null, exId: null },
		{ mainId: null, exId: null },
	];

	mainSelects: CustomSelect[] = [];
	extraSelects: CustomSelect[] = [];

	constructor(beatmapHandler: BeatmapHandler, engine?: ZEngine) {
		this.init(beatmapHandler);
		document
			.querySelector("#toggleMappool")
			?.addEventListener("click", () => this.toggleMappool());

		if (engine) {
			engine.register("tourney.manager.teamName.left", (_, name) => {
				if (typeof name === "string" && name) {
					const l1 = document.querySelector<HTMLDivElement>("#switchLabel1");
					const l3 = document.querySelector<HTMLDivElement>("#switchLabel3");
					if (l1) l1.textContent = name;
					if (l3) l3.textContent = name;
				}
			});

			engine.register("tourney.manager.teamName.right", (_, name) => {
				if (typeof name === "string" && name) {
					const l2 = document.querySelector<HTMLDivElement>("#switchLabel2");
					const l4 = document.querySelector<HTMLDivElement>("#switchLabel4");
					if (l2) l2.textContent = name;
					if (l4) l4.textContent = name;
				}
			});
		}

		// Initial sync from existing label text if available
		const leftEl = document.querySelector("#nameLeft");
		const rightEl = document.querySelector("#nameRight");
		if (leftEl && leftEl.textContent?.trim()) {
			const l1 = document.querySelector<HTMLDivElement>("#switchLabel1");
			const l3 = document.querySelector<HTMLDivElement>("#switchLabel3");
			if (l1) l1.textContent = leftEl.textContent.trim();
			if (l3) l3.textContent = leftEl.textContent.trim();
		}
		if (rightEl && rightEl.textContent?.trim()) {
			const l2 = document.querySelector<HTMLDivElement>("#switchLabel2");
			const l4 = document.querySelector<HTMLDivElement>("#switchLabel4");
			if (l2) l2.textContent = rightEl.textContent.trim();
			if (l4) l4.textContent = rightEl.textContent.trim();
		}
	}

	toggleMappool() {
		this.showMappool = !this.showMappool;

		const mappoolContainer =
			document.querySelector<HTMLDivElement>("#mappoolContainer");
		const background = document.querySelector<HTMLDivElement>("#background");

		if (!mappoolContainer || !background) return;

		if (this.showMappool) {
			mappoolContainer.style.clipPath =
				"polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)";

			background.style.clipPath =
				"polygon(0% 0%, 100% 0%, 100% 100px, 100% 100px, 100% 820px, 100% 820px, 100% 100%, 0% 100%)";
		}

		if (!this.showMappool) {
			mappoolContainer.style.clipPath =
				"polygon(0% 0%, 0% 0%, 0% 100%, 0% 100%)";
			background.style.clipPath =
				"polygon(0% 0%, 100% 0%, 100% 100px, 0% 100px, 0% 820px, 100% 820px, 100% 100%, 0% 100%)";
		}
	}

	async init(beatmapHandler: BeatmapHandler) {
		try {
			const json: Data = (await axios.get("./data.json")).data;
			const mapIds: number[] = json.mappool.reduce((acc, currMod) => {
				acc.push(...currMod.maps);
				return acc;
			}, [] as number[]);

			const query = new URLSearchParams();
			for (const id of mapIds) {
				query.append("ids", id.toString());
			}

			const {
				data: { beatmaps },
			} = await axios.get(`https://api.try-z.net/beatmaps?${query.toString()}`);
			this.beatmaps = beatmaps;

			const mappoolContainer = document.querySelector("#mappoolContainer");

			const mainMods: Modpool[] = [];
			const extraMods: Modpool[] = [];

			for (const mod of json.mappool) {
				if (mod.mod.toUpperCase().startsWith("EX")) {
					extraMods.push(mod);
				} else {
					mainMods.push(mod);
				}
			}

			for (const mod of mainMods) {
				const modContainer = new ModContainer(
					mod,
					this.beatmaps,
					beatmapHandler,
				);
				if (mappoolContainer) mappoolContainer.append(modContainer.ele);
				this.mods.push(modContainer);
				for (const bc of modContainer.beatmaps) {
					this.beatmapContainers.set(bc.data.id, bc);
				}
			}

			if (extraMods.length > 0 && mappoolContainer) {
				const divider = document.createElement("div");
				divider.className = "w-[90%] h-[1px] bg-surface-0 my-1";
				mappoolContainer.append(divider);

				for (const mod of extraMods) {
					const modContainer = new ModContainer(
						mod,
						this.beatmaps,
						beatmapHandler,
					);
					mappoolContainer.append(modContainer.ele);
					this.mods.push(modContainer);
					for (const bc of modContainer.beatmaps) {
						this.beatmapContainers.set(bc.data.id, bc);
					}
				}
			}

			this.setupMapSwitch(mainMods, extraMods);
		} catch (e) {
			console.error((e as Error).message);
		}
	}

	setupMapSwitch(mainMods: Modpool[], extraMods: Modpool[]) {
		const mainOptions: { id: number; label: string }[] = [];
		for (const m of mainMods) {
			m.maps.forEach((id, idx) => {
				const bm = this.beatmaps.find((b) => b.id === id);
				if (!bm) return;
				const code = m.maps.length > 1 ? `${m.mod}${idx + 1}` : m.mod;
				mainOptions.push({
					id,
					label: `${code} ${bm.beatmapset.title} - ${bm.version}`,
				});
			});
		}

		const extraOptions: { id: number; label: string }[] = [];
		for (const m of extraMods) {
			m.maps.forEach((id, idx) => {
				const bm = this.beatmaps.find((b) => b.id === id);
				if (!bm) return;
				const code = m.maps.length > 1 ? `${m.mod}${idx + 1}` : m.mod;
				extraOptions.push({
					id,
					label: `${code} ${bm.beatmapset.title} - ${bm.version}`,
				});
			});
		}

		// Close open dropdowns on outside click
		document.addEventListener("click", () => {
			document
				.querySelectorAll(".select-options")
				.forEach((el) => el.classList.add("hidden"));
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

		document
			.querySelector("#resetSwitches")
			?.addEventListener("click", () => this.resetSwitches());
	}

	handleSlotChange(slotIndex: number) {
		const newMainId = this.mainSelects[slotIndex]?.value
			? Number(this.mainSelects[slotIndex].value)
			: null;
		const newExId = this.extraSelects[slotIndex]?.value
			? Number(this.extraSelects[slotIndex].value)
			: null;

		const isLeft = slotIndex === 0 || slotIndex === 2;
		const side = isLeft ? Side.LEFT : Side.RIGHT;

		// Revert previous main map if changed
		if (
			this.slots[slotIndex].mainId !== null &&
			this.slots[slotIndex].mainId !== newMainId
		) {
			const prevMain = this.beatmapContainers.get(
				this.slots[slotIndex].mainId!,
			);
			if (prevMain && prevMain.status === Status.BANNED) {
				prevMain.status = Status.NIL;
				prevMain.side = Side.NIL;
				prevMain.updateStatus();
			}
		}

		// Revert previous EX map if changed
		if (
			this.slots[slotIndex].exId !== null &&
			this.slots[slotIndex].exId !== newExId
		) {
			const prevEx = this.beatmapContainers.get(this.slots[slotIndex].exId!);
			if (prevEx && prevEx.status === Status.SWAPPED) {
				prevEx.status = Status.NIL;
				prevEx.side = Side.NIL;
				prevEx.updateStatus();
			}
		}

		// Apply new main map
		this.slots[slotIndex].mainId = newMainId;
		if (newMainId !== null) {
			const currMain = this.beatmapContainers.get(newMainId);
			if (currMain) {
				currMain.side = side;
				currMain.status = Status.BANNED;
				currMain.updateStatus();
			}
		}

		// Apply new EX map
		this.slots[slotIndex].exId = newExId;
		if (newExId !== null) {
			const currEx = this.beatmapContainers.get(newExId);
			if (currEx) {
				currEx.side = side;
				currEx.status = Status.SWAPPED;
				currEx.updateStatus();
			}
		}

		this.updateDisabledOptions();
	}

	resetSwitches() {
		for (let i = 0; i < 4; i++) {
			this.mainSelects[i]?.setValue("");
			this.extraSelects[i]?.setValue("");

			if (this.slots[i].mainId !== null) {
				const mainContainer = this.beatmapContainers.get(
					this.slots[i].mainId!,
				);
				if (mainContainer && mainContainer.status === Status.BANNED) {
					mainContainer.status = Status.NIL;
					mainContainer.side = Side.NIL;
					mainContainer.updateStatus();
				}
				this.slots[i].mainId = null;
			}

			if (this.slots[i].exId !== null) {
				const exContainer = this.beatmapContainers.get(this.slots[i].exId!);
				if (exContainer && exContainer.status === Status.SWAPPED) {
					exContainer.status = Status.NIL;
					exContainer.side = Side.NIL;
					exContainer.updateStatus();
				}
				this.slots[i].exId = null;
			}
		}

		this.updateDisabledOptions();
	}

	updateDisabledOptions() {
		const selectedMainIds = this.slots
			.map((s) => s.mainId)
			.filter((id): id is number => id !== null);
		const selectedExIds = this.slots
			.map((s) => s.exId)
			.filter((id): id is number => id !== null);

		this.mainSelects.forEach((s) => s.setDisabledValues(selectedMainIds));
		this.extraSelects.forEach((s) => s.setDisabledValues(selectedExIds));
	}
}
