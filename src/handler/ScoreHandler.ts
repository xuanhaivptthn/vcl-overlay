import type ZEngine from "@fukutotojido/z-engine";
import type { Data } from "@fukutotojido/z-engine";
import { CountUp, type CountUpOptions } from "countup.js";
import { loadPoolData } from "../data/poolLoader";
import type Test from "../Test";
import type { Data as MappoolData } from "../types";
import type BeatmapHandler from "./BeatmapHandler";
import IPCClient from "./IPCClient";

export enum ScoringCondition {
	SCORE = "score",
	ACCURACY = "acc",
	MAX_COMBO = "combo",
	MISS_COUNT = "miss",
}

export default class ScoreHandler {
	scoreLeftElement: HTMLElement | null;
	scoreRightElement: HTMLElement | null;
	differenceElement: HTMLElement | null;
	barLeftElement: HTMLElement | null;
	barLeftContainerElement: HTMLElement | null;
	barRightElement: HTMLElement | null;
	barRightContainerElement: HTMLElement | null;
	countUpLeft: CountUp;
	countUpRight: CountUp;
	countUpDiff: CountUp;

	clients: IPCClient[] = [];
	engine: ZEngine;
	test?: Test;
	beatmapHandler?: BeatmapHandler;
	poolMapMods: Map<string, string> = new Map();

	is1v1 = false;
	scoringCondition = ScoringCondition.SCORE;

	COUNT_UP_BASE_OPTIONS: CountUpOptions = {
		duration: 0.5,
		useEasing: false,
		onCompleteCallback: () => this.onComplete(),
	};

	COUNT_UP_ACC_OPTIONS: CountUpOptions = {
		...this.COUNT_UP_BASE_OPTIONS,
		decimalPlaces: 2,
		suffix: "%",
	};

	COUNT_UP_X_OPTIONS: CountUpOptions = {
		...this.COUNT_UP_BASE_OPTIONS,
		suffix: "x",
	};

	constructor(engine: ZEngine, test?: Test, beatmapHandler?: BeatmapHandler) {
		this.engine = engine;
		this.test = test;
		this.beatmapHandler = beatmapHandler;

		this.scoreLeftElement = document.querySelector("#scoreLeft");
		this.scoreRightElement = document.querySelector("#scoreRight");
		this.differenceElement = document.querySelector("#difference");

		this.barLeftContainerElement = document.querySelector("#barLeftContainer");
		this.barLeftElement = document.querySelector("#barLeft");
		this.barRightContainerElement =
			document.querySelector("#barRightContainer");
		this.barRightElement = document.querySelector("#barRight");

		this.countUpLeft = new CountUp(
			this.scoreLeftElement ?? "#scoreLeft",
			0,
			this.COUNT_UP_BASE_OPTIONS,
		);
		this.countUpRight = new CountUp(
			this.scoreRightElement ?? "#scoreRight",
			0,
			this.COUNT_UP_BASE_OPTIONS,
		);
		this.countUpDiff = new CountUp(
			this.differenceElement ?? "#difference",
			0,
			this.COUNT_UP_BASE_OPTIONS,
		);
		this.countUpLeft.start();
		this.countUpRight.start();
		this.countUpDiff.start();

		for (const ele of document.querySelectorAll<HTMLInputElement>(
			"[name=scoring]",
		)) {
			const instance = this;
			ele.addEventListener("change", function () {
				instance.switchScoringCondition(this.value as ScoringCondition);
			});
		}

		engine.register("tourney.manager.gameplay.score.left", (_, __, data) =>
			this.update(data),
		);
		engine.register("tourney.manager.gameplay.score.right", (_, __, data) =>
			this.update(data),
		);
		engine.register("tourney.ipcClients.length", (_, newValue) => {
			if (typeof newValue === "number" && newValue >= 0) {
				this.updateIPCClients(newValue);
			}
		});

		engine.register("menu.bm.md5", (_, __, data) => {
			this.update(data);
		});

		const initialCount = engine.cache?.tourney?.ipcClients?.length ?? 4;
		this.updateIPCClients(initialCount);

		void loadPoolData().then((data) => {
			if (!data) return;
			this.parseDataJson(data);
			if (this.engine.cache) {
				this.update(this.engine.cache);
			}
		});
	}

	set1v1(is1v1: boolean) {
		if (this.is1v1 === is1v1) return;
		this.is1v1 = is1v1;
		this.update(this.engine.cache);
	}

	update(data: Data) {
		if (this.test?.testMode) {
			this.test.testAll();
			return;
		}

		// unassigned clients split the lobby in half, so a 2-client 1v1 lobby
		// (idx 0/1) still gives one player per side instead of an empty right
		const half = Math.max(1, Math.round(this.clients.length / 2));

		const leftClients = this.clients.filter(
			(client) =>
				client.team === "left" ||
				((client.team === "" || client.team === "unknown") &&
					client.idx < half),
		);
		const rightClients = this.clients.filter(
			(client) =>
				client.team === "right" ||
				((client.team === "" || client.team === "unknown") &&
					client.idx >= half),
		);

		const activeLeft = this.is1v1 ? leftClients.slice(0, 1) : leftClients;
		const activeRight = this.is1v1 ? rightClients.slice(0, 1) : rightClients;

		switch (this.scoringCondition) {
			case ScoringCondition.SCORE: {
				const isMapHd = this.isCurrentMapHd(data);
				const isMapFm = this.isCurrentMapFm(data);
				const getAdjustedScore = (curr: IPCClient) =>
					curr.hasHD() && !isMapHd && !isMapFm
						? Math.round((curr.score || 0) / 1.06)
						: curr.score || 0;

				const scoreLeft = activeLeft.length
					? activeLeft.reduce((acc, curr) => acc + getAdjustedScore(curr), 0)
					: (data?.tourney?.manager?.gameplay?.score?.left ?? 0);
				const scoreRight = activeRight.length
					? activeRight.reduce((acc, curr) => acc + getAdjustedScore(curr), 0)
					: (data?.tourney?.manager?.gameplay?.score?.right ?? 0);

				this.updateScoring(scoreLeft, scoreRight, data);
				break;
			}
			case ScoringCondition.ACCURACY: {
				const accuracyLeft =
					activeLeft.length > 0
						? activeLeft.reduce(
								(acc, curr, _, arr) => acc + (curr.accuracy || 0) / arr.length,
								0,
							)
						: 100;
				const accuracyRight =
					activeRight.length > 0
						? activeRight.reduce(
								(acc, curr, _, arr) => acc + (curr.accuracy || 0) / arr.length,
								0,
							)
						: 100;

				this.updateScoring(accuracyLeft, accuracyRight, data);
				break;
			}
			case ScoringCondition.MAX_COMBO: {
				const maxComboLeft =
					activeLeft.length > 0
						? Math.max(...activeLeft.map((client) => client.maxCombo || 0))
						: 0;
				const maxComboRight =
					activeRight.length > 0
						? Math.max(...activeRight.map((client) => client.maxCombo || 0))
						: 0;
				this.updateScoring(maxComboLeft, maxComboRight, data);
				break;
			}
			case ScoringCondition.MISS_COUNT: {
				const missCountLeft = activeLeft.reduce(
					(acc, curr) => acc + (curr.h0 || 0),
					0,
				);
				const missCountRight = activeRight.reduce(
					(acc, curr) => acc + (curr.h0 || 0),
					0,
				);
				this.updateScoring(missCountLeft, missCountRight, data);
				break;
			}
		}
	}

	parseDataJson(
		json: MappoolData | Record<string, unknown> | null | undefined,
	) {
		this.poolMapMods.clear();
		if (!json) return;
		const registerEntry = (key: string, val: unknown) => {
			const valObj = (val && typeof val === "object" ? val : {}) as Record<
				string,
				unknown
			>;
			const info = (
				valObj.info && typeof valObj.info === "object" ? valObj.info : valObj
			) as Record<string, unknown>;
			const mod = info?.mod ? String(info.mod) : "";
			if (!mod) return;
			if (key) {
				this.poolMapMods.set(key.toLowerCase(), mod);
			}
			if (info.md5) {
				this.poolMapMods.set(String(info.md5).toLowerCase(), mod);
			}
			if (info.id) {
				this.poolMapMods.set(String(info.id), mod);
			}
		};

		const pools = [json.main, json.extra];
		for (const pool of pools) {
			if (!pool) continue;
			if (Array.isArray(pool)) {
				for (const entry of pool) {
					if (!entry || typeof entry !== "object") continue;
					const entryObj = entry as Record<string, unknown>;
					if (entryObj.md5) {
						registerEntry(String(entryObj.md5), entry);
					} else {
						for (const [k, v] of Object.entries(entryObj)) {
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

		if (Array.isArray(json.mappool)) {
			for (const modpool of json.mappool) {
				if (Array.isArray(modpool.maps) && modpool.mod) {
					for (const mapId of modpool.maps) {
						this.poolMapMods.set(String(mapId), String(modpool.mod));
					}
				}
			}
		}
	}

	getCurrentMapMod(data?: Data): string | null {
		const source = data ?? this.engine.cache;
		const md5 = (
			source?.menu?.bm?.md5 ||
			this.beatmapHandler?.currentMapMd5 ||
			""
		).toLowerCase();
		const id =
			source?.menu?.bm?.id && source.menu.bm.id > 0
				? source.menu.bm.id
				: this.beatmapHandler?.currentMapId;

		if (md5 && this.poolMapMods.has(md5)) {
			return this.poolMapMods.get(md5) ?? null;
		}
		if (id && this.poolMapMods.has(String(id))) {
			return this.poolMapMods.get(String(id)) ?? null;
		}

		return null;
	}

	isCurrentMapFm(data?: Data): boolean {
		const mod = this.getCurrentMapMod(data);
		if (!mod) return false;
		return mod.toUpperCase().includes("FM");
	}

	isCurrentMapHd(data?: Data): boolean {
		const mod = this.getCurrentMapMod(data);
		if (!mod) return false;
		return mod.toUpperCase().includes("HD");
	}

	updateIPCClients(numClients: number) {
		for (const client of this.clients) {
			client.destruct();
		}

		const count =
			Number.isFinite(numClients) && numClients >= 0 ? numClients : 0;
		this.clients = [...Array(count)].map((_, idx) => {
			const client = new IPCClient(this.engine, idx);
			client.onUpdate = (data: Data) => {
				this.update(data);
			};
			return client;
		});
	}

	onComplete() {
		if (
			!this.barLeftContainerElement ||
			!this.barRightContainerElement ||
			!this.scoreLeftElement ||
			!this.scoreRightElement
		)
			return;

		this.barLeftContainerElement.style.minWidth = `calc(${
			getComputedStyle(this.scoreLeftElement).width
		} / 2)`;
		this.barRightContainerElement.style.minWidth = `calc(${
			getComputedStyle(this.scoreRightElement).width
		} / 2)`;
	}

	getLineDiffFactor(
		difference: number,
		left: number,
		right: number,
		data?: Data,
	) {
		const scoreScale = this.is1v1 ? 750000 : 1500000;
		const source = data ?? this.engine.cache;
		switch (this.scoringCondition) {
			case ScoringCondition.SCORE: {
				return Math.min(0.4, (Math.abs(difference) / scoreScale) ** 0.5 / 2);
			}
			case ScoringCondition.ACCURACY: {
				return Math.min(0.4, (Math.abs(difference) / 1) ** 0.5 / 2);
			}
			case ScoringCondition.MAX_COMBO: {
				return Math.min(
					0.4,
					(Math.abs(difference) /
						Math.max(1, source?.menu?.bm?.stats?.maxCombo ?? 1)) **
						0.5 /
						2,
				);
			}
			case ScoringCondition.MISS_COUNT: {
				return Math.min(0.6, Math.abs(difference) / Math.max(1, left + right));
			}
		}
	}

	updateScoring(scoringLeft: number, scoringRight: number, data?: Data) {
		const difference = scoringLeft - scoringRight;
		const lineDiffFactor = this.getLineDiffFactor(
			difference,
			scoringLeft,
			scoringRight,
			data,
		);

		if (
			!this.barLeftElement ||
			!this.barLeftContainerElement ||
			!this.barRightElement ||
			!this.barRightContainerElement ||
			!this.scoreLeftElement ||
			!this.scoreRightElement
		)
			return;

		this.countUpLeft.update(scoringLeft);
		this.countUpRight.update(scoringRight);
		this.countUpDiff.update(Math.abs(difference));

		this.barLeftContainerElement.style.minWidth = `calc(${
			getComputedStyle(this.scoreLeftElement).width
		} / 2)`;
		this.barRightContainerElement.style.minWidth = `calc(${
			getComputedStyle(this.scoreRightElement).width
		} / 2)`;

		const isLeftLeading =
			difference > 0 ===
			(this.scoringCondition !== ScoringCondition.MISS_COUNT);
		const isRightLeading =
			difference < 0 ===
			(this.scoringCondition !== ScoringCondition.MISS_COUNT);

		// in 1v1 the bar is rotated vertical inside the 480px info column, so it
		// grows along a much shorter base than the 2v2 full-width bar
		const barBase = this.is1v1 ? 200 : 960;
		this.barLeftElement.style.width = isLeftLeading
			? `calc(${Math.min(1, lineDiffFactor)} * ${barBase}px)`
			: "0px";
		this.barRightElement.style.width = isRightLeading
			? `calc(${Math.min(1, lineDiffFactor)} * ${barBase}px)`
			: "0px";

		if (isLeftLeading) {
			this.differenceElement?.classList.remove("right-[50%]");
			this.differenceElement?.classList.add("left-[50%]");
		} else {
			this.differenceElement?.classList.add("right-[50%]");
			this.differenceElement?.classList.remove("left-[50%]");
		}
	}

	switchScoringCondition(type: ScoringCondition) {
		let countUpOptions = this.COUNT_UP_BASE_OPTIONS;
		switch (type) {
			case ScoringCondition.SCORE: {
				countUpOptions = this.COUNT_UP_BASE_OPTIONS;
				break;
			}
			case ScoringCondition.ACCURACY: {
				countUpOptions = this.COUNT_UP_ACC_OPTIONS;
				break;
			}
			case ScoringCondition.MAX_COMBO:
			case ScoringCondition.MISS_COUNT: {
				countUpOptions = this.COUNT_UP_X_OPTIONS;
				break;
			}
		}

		this.countUpLeft?.pauseResume();
		this.countUpRight?.pauseResume();
		this.countUpDiff?.pauseResume();

		this.countUpLeft = new CountUp(
			this.scoreLeftElement ?? "#scoreLeft",
			0,
			countUpOptions,
		);
		this.countUpRight = new CountUp(
			this.scoreRightElement ?? "#scoreRight",
			0,
			countUpOptions,
		);
		this.countUpDiff = new CountUp(
			this.differenceElement ?? "#difference",
			0,
			countUpOptions,
		);
		this.countUpLeft.start();
		this.countUpRight.start();
		this.countUpDiff.start();

		this.scoringCondition = type;
		this.update(this.engine.cache);
	}
}
