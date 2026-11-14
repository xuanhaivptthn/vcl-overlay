import type ZEngine from "@fukutotojido/z-engine";
import type Test from "../Test";

export enum PickAction {
	PICK_RED = 0,
	PICK_BLUE = 1,
	REMOVE_PICK = 2,
}

export default class BeatmapHandler {
	redPickedMaps: Set<string> = new Set();
	bluePickedMaps: Set<string> = new Set();
	currentMapMd5: string = "";
	currentMapId: number = -1;
	onBeatmapChange?: (md5: string, id: number) => void;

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
		engine.register("menu.bm.md5", (_, newValue) => {
			if (typeof newValue !== "string") return;
			this.currentMapMd5 = newValue.toLowerCase();
			this.updatePicker();
			this.onBeatmapChange?.(this.currentMapMd5, this.currentMapId);
		});

		for (const value of BeatmapHandler.map) {
			const element: HTMLElement | null = document.querySelector(
				`#${value.id}`,
			);

			engine.register(value.key, (_, newValue) => {
				if (element === null) return;
				switch (value.id) {
					case "CS":
					case "AR":
					case "OD": {
						if (typeof newValue !== "number") break;
						element.innerText = newValue.toFixed(1);
						break;
					}
					case "SR": {
						if (typeof newValue !== "number") break;
						element.innerText = newValue.toFixed(2);
						break;
					}
					case "length": {
						if (typeof newValue !== "number") break;
						element.innerText = this.toMinutes(newValue);
						break;
					}
					case "metadata": {
						element.style.backgroundImage = `url("http://127.0.0.1:24050/Songs/${encodeURIComponent(newValue)}")`;
						break;
					}
					case "picker": {
						if (typeof newValue !== "number") break;
						this.currentMapId = newValue;
						this.updatePicker();
						this.onBeatmapChange?.(this.currentMapMd5, this.currentMapId);
						break;
					}
					case "BPM": {
						if (typeof newValue !== "number") break;
						element.innerText = newValue.toFixed(1).replace(".0", "");
						break;
					}
					default: {
						element.innerText = newValue;
						break;
					}
				}
			});
		}
	}

	public updatePickedMaps(
		key: string | number,
		action: number,
		fallbackId?: number,
	) {
		const strKey = key.toString().toLowerCase();
		const strFallback = fallbackId ? fallbackId.toString() : "";

		switch (action) {
			case PickAction.REMOVE_PICK: {
				this.redPickedMaps.delete(strKey);
				this.bluePickedMaps.delete(strKey);
				if (strFallback) {
					this.redPickedMaps.delete(strFallback);
					this.bluePickedMaps.delete(strFallback);
				}
				break;
			}
			case PickAction.PICK_RED: {
				this.redPickedMaps.add(strKey);
				this.bluePickedMaps.delete(strKey);
				if (strFallback) {
					this.redPickedMaps.add(strFallback);
					this.bluePickedMaps.delete(strFallback);
				}
				break;
			}
			case PickAction.PICK_BLUE: {
				this.bluePickedMaps.add(strKey);
				this.redPickedMaps.delete(strKey);
				if (strFallback) {
					this.bluePickedMaps.add(strFallback);
					this.redPickedMaps.delete(strFallback);
				}
				break;
			}
		}
		this.updatePicker();
	}

	private updatePicker() {
		const element: HTMLElement | null = document.querySelector(`#picker`);
		if (element === null) return;

		const currentMd5 = this.currentMapMd5.toLowerCase();
		const currentIdStr =
			this.currentMapId > 0 ? this.currentMapId.toString() : "";

		const hasRed =
			(currentMd5 !== "" && this.redPickedMaps.has(currentMd5)) ||
			(currentIdStr !== "" && this.redPickedMaps.has(currentIdStr));
		const hasBlue =
			(currentMd5 !== "" && this.bluePickedMaps.has(currentMd5)) ||
			(currentIdStr !== "" && this.bluePickedMaps.has(currentIdStr));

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

	private toMinutes(miliseconds: number) {
		const seconds = Math.round(miliseconds / 1000);
		const minutes = Math.floor(seconds / 60);

		return `${minutes.toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
	}
}
