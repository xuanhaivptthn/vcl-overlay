import type ZEngine from "@fukutotojido/z-engine";
import type { Data } from "@fukutotojido/z-engine";
import axios from "axios";
import { CountUp, type CountUpOptions } from "countup.js";
import type Test from "../Test";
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
	maxObjects = 0;

	scores = {
		left: 0,
		right: 0,
	};

	accs = {
		left: 1,
		right: 1,
	};

	ur = {
		left: 1,
		right: 1,
	};

	maxCombos = {
		left: 0,
		right: 0,
	};

	clients: IPCClient[] = [];
	engine: ZEngine;
	test?: Test;
	dataJson: any = null;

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

	constructor(engine: ZEngine, test?: Test) {
		this.engine = engine;
		this.test = test;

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
		engine.register("tourney.ipcClients.length", (_, newValue) =>
			this.updateIPCClients(newValue),
		);

		engine.register_jq(
			".menu?.bm?.stats?.circles + .menu?.bm?.stats?.sliders",
			(_, newValue) => {
				this.maxObjects = newValue;
			},
		);

		const initialCount = engine.cache?.tourney?.ipcClients?.length ?? 4;
		this.updateIPCClients(initialCount);

		axios
			.get("./data.json")
			.then((res) => {
				this.dataJson = res.data;
				if (this.engine.cache) {
					this.update(this.engine.cache);
				}
			})
			.catch(() => {});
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

		const isTopClient = (c: IPCClient) => c.idx === 0 || c.idx === 2;

		const leftClients = this.clients.filter(
			(client) =>
				client.team === "left" ||
				(client.team === "" && (client.idx === 0 || client.idx === 1)),
		);
		const rightClients = this.clients.filter(
			(client) =>
				client.team === "right" ||
				(client.team === "" && (client.idx === 2 || client.idx === 3)),
		);

		// In 1v1 maps, active top clients are client 0 (Left) and client 2 (Right).
		// Exclude the 2 bottom clients (client 1 and client 3) so leftover scores from previous 2v2 maps do not affect display.
		const activeLeft = this.is1v1
			? leftClients.filter((c) => isTopClient(c))
			: leftClients;
		const activeRight = this.is1v1
			? rightClients.filter((c) => isTopClient(c))
			: rightClients;

		switch (this.scoringCondition) {
			case ScoringCondition.SCORE: {
				const isMapHd = this.isCurrentMapHd(data);
				const getAdjustedScore = (curr: IPCClient) =>
					curr.hasHD() && !isMapHd
						? Math.round(curr.score / 1.06)
						: curr.score;

				let scoreLeft = 0;
				let scoreRight = 0;

				if (this.is1v1) {
					scoreLeft = activeLeft.reduce(
						(acc, curr) => acc + getAdjustedScore(curr),
						0,
					);
					scoreRight = activeRight.reduce(
						(acc, curr) => acc + getAdjustedScore(curr),
						0,
					);
				} else {
					scoreLeft = activeLeft.length
						? activeLeft.reduce(
								(acc, curr) => acc + getAdjustedScore(curr),
								0,
							)
						: (data?.tourney?.manager?.gameplay?.score?.left ?? 0);
					scoreRight = activeRight.length
						? activeRight.reduce(
								(acc, curr) => acc + getAdjustedScore(curr),
								0,
							)
						: (data?.tourney?.manager?.gameplay?.score?.right ?? 0);
				}

				this.updateScoring(scoreLeft, scoreRight);
				break;
			}
			case ScoringCondition.ACCURACY: {
				const accuracyLeft =
					activeLeft.length > 0
						? activeLeft.reduce(
								(acc, curr, _, arr) =>
									acc + (curr.accuracy || 0) / arr.length,
								0,
							)
						: 100;
				const accuracyRight =
					activeRight.length > 0
						? activeRight.reduce(
								(acc, curr, _, arr) =>
									acc + (curr.accuracy || 0) / arr.length,
								0,
							)
						: 100;

				this.updateScoring(accuracyLeft, accuracyRight);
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
				this.updateScoring(maxComboLeft, maxComboRight);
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
				this.updateScoring(missCountLeft, missCountRight);
				break;
			}
		}
	}

	isCurrentMapHd(data?: Data): boolean {
		if (!this.dataJson) return false;
		const md5 = (data ?? this.engine.cache)?.menu?.bm?.md5?.toLowerCase();
		const id = (data ?? this.engine.cache)?.menu?.bm?.id;

		const pools = [this.dataJson.main, this.dataJson.extra];
		for (const pool of pools) {
			if (!pool) continue;
			for (const [key, val] of Object.entries(pool)) {
				const info = (val as any)?.info || val;
				if (key.toLowerCase() === md5 || info?.id === id) {
					return Boolean(info?.mod?.toUpperCase().includes("HD"));
				}
			}
		}
		if (Array.isArray(this.dataJson.mappool)) {
			for (const modpool of this.dataJson.mappool) {
				if (modpool.maps?.includes(id)) {
					return Boolean(modpool.mod?.toUpperCase().includes("HD"));
				}
			}
		}
		return false;
	}

	updateIPCClients(numClients: number) {
		for (const client of this.clients) {
			client.destruct();
		}

		this.clients = [...Array(numClients)].map((_, idx) => {
			const client = new IPCClient(this.engine, idx);
			client.onUpdate = () => {
				this.update(this.engine.cache);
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

	getLineDiffFactor(difference: number, left: number, right: number) {
		const scoreScale = this.is1v1 ? 750000 : 1500000;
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
						Math.max(1, this.engine.cache?.menu?.bm?.stats?.maxCombo ?? 1)) **
						0.5 /
						2,
				);
			}
			case ScoringCondition.MISS_COUNT: {
				return Math.min(0.6, Math.abs(difference) / Math.max(1, left + right));
			}
		}
	}

	updateScoring(scoringLeft: number, scoringRight: number) {
		const difference = scoringLeft - scoringRight;
		const lineDiffFactor = this.getLineDiffFactor(
			difference,
			scoringLeft,
			scoringRight,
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

		this.barLeftElement.style.width = isLeftLeading
			? `calc(${Math.min(1, lineDiffFactor)} * 960px)`
			: "0px";
		this.barRightElement.style.width = isRightLeading
			? `calc(${Math.min(1, lineDiffFactor)} * 960px)`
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
			case ScoringCondition.MAX_COMBO: {
				countUpOptions = this.COUNT_UP_X_OPTIONS;
				break;
			}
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
