import type ZEngine from "@fukutotojido/z-engine";
import type AutoSwitchHandler from "./handler/AutoSwitchHandler";
import type BeatmapHandler from "./handler/BeatmapHandler";
import type ChatHandler from "./handler/ChatHandler";
import type FormatHandler from "./handler/FormatHandler";
import type GameStateHandler from "./handler/GameStateHandler";
import type ScoreHandler from "./handler/ScoreHandler";
import type TeamHandler from "./handler/TeamHandler";

export default class Test {
	engine: ZEngine;

	testMode = false;
	beatmapHandler?: BeatmapHandler;
	chatHandler?: ChatHandler;
	teamHandler?: TeamHandler;
	scoreHandler?: ScoreHandler;
	gameStateHandler?: GameStateHandler;
	formatHandler?: FormatHandler;
	autoSwitchHandler?: AutoSwitchHandler;

	constructor(engine: ZEngine) {
		this.engine = engine;

		const instance = this;

		const testModeEl = document.querySelector<HTMLInputElement>("#testMode");
		if (testModeEl) {
			testModeEl.onclick = function () {
				instance.testMode = (this as HTMLInputElement).checked;
				instance.testAll();
			};
		}

		const testScoreVisibleEl =
			document.querySelector<HTMLInputElement>("#testScoreVisible");
		if (testScoreVisibleEl) {
			testScoreVisibleEl.onclick = () => this.testScoreVisible();
		}

		const testStarsVisibleEl =
			document.querySelector<HTMLInputElement>("#testStarsVisible");
		if (testStarsVisibleEl) {
			testStarsVisibleEl.onclick = () => this.testStarsVisible();
		}

		const testScoreLeftEl =
			document.querySelector<HTMLInputElement>("#testScoreLeft");
		if (testScoreLeftEl) {
			testScoreLeftEl.oninput = () => this.testScore();
			testScoreLeftEl.onblur = () => this.testScore();
			testScoreLeftEl.onchange = () => this.testScore();
		}

		const testScoreRightEl =
			document.querySelector<HTMLInputElement>("#testScoreRight");
		if (testScoreRightEl) {
			testScoreRightEl.oninput = () => this.testScore();
			testScoreRightEl.onblur = () => this.testScore();
			testScoreRightEl.onchange = () => this.testScore();
		}
	}

	assign({
		beatmapHandler,
		chatHandler,
		teamHandler,
		scoreHandler,
		gameStateHandler,
		formatHandler,
		autoSwitchHandler,
	}: {
		beatmapHandler: BeatmapHandler;
		chatHandler: ChatHandler;
		teamHandler: TeamHandler;
		scoreHandler: ScoreHandler;
		gameStateHandler: GameStateHandler;
		formatHandler?: FormatHandler;
		autoSwitchHandler?: AutoSwitchHandler;
	}) {
		this.beatmapHandler = beatmapHandler;
		this.chatHandler = chatHandler;
		this.teamHandler = teamHandler;
		this.scoreHandler = scoreHandler;
		this.gameStateHandler = gameStateHandler;
		this.formatHandler = formatHandler;
		this.autoSwitchHandler = autoSwitchHandler;
	}

	testAll() {
		if (!this.testMode) {
			this.scoreHandler?.update(this.engine.cache);
			this.gameStateHandler?.updateScoreVisible(
				this.engine.cache?.tourney?.manager?.bools?.scoreVisible ?? false,
			);
			this.gameStateHandler?.updateStarsVisible(
				this.engine.cache?.tourney?.manager?.bools?.starsVisible ?? false,
			);
			return;
		}

		this.testScore();
		this.testScoreVisible();
		this.testStarsVisible();
	}

	testScore() {
		if (!this.testMode) return;

		const rawLeft = Number(
			document.querySelector<HTMLInputElement>("#testScoreLeft")?.value ?? 0,
		);
		const rawRight = Number(
			document.querySelector<HTMLInputElement>("#testScoreRight")?.value ?? 0,
		);
		const scoreLeft = Number.isFinite(rawLeft) ? rawLeft : 0;
		const scoreRight = Number.isFinite(rawRight) ? rawRight : 0;

		this.scoreHandler?.updateScoring(scoreLeft, scoreRight);
	}

	testScoreVisible() {
		if (!this.testMode) return;
		this.gameStateHandler?.updateScoreVisible(
			document.querySelector<HTMLInputElement>("#testScoreVisible")?.checked ??
				false,
		);
	}

	testStarsVisible() {
		if (!this.testMode) return;
		this.gameStateHandler?.updateStarsVisible(
			document.querySelector<HTMLInputElement>("#testStarsVisible")?.checked ??
				false,
		);
	}

	simulateMpMap(mapId?: number | string) {
		const msg = mapId !== undefined ? `!mp map ${mapId}` : "!mp map 123456";
		this.autoSwitchHandler?.handleChatMessage(msg);
	}

	simulateMpStart(countdown?: number) {
		const msg =
			countdown !== undefined ? `!mp start ${countdown}` : "!mp start";
		this.autoSwitchHandler?.handleChatMessage(msg);
	}

	simulateMpAbort() {
		this.autoSwitchHandler?.handleChatMessage("!mp abort");
	}

	simulateIpcState(state: number) {
		this.autoSwitchHandler?.handleIpcStateChange(state);
	}

	simulateMenuState(state: number) {
		this.autoSwitchHandler?.handleMenuStateChange(state);
	}

	simulateScoreVisible(visible: boolean) {
		this.autoSwitchHandler?.handleScoreVisibleChange(visible);
	}

	simulateResultScreenDismissed() {
		this.autoSwitchHandler?.handleIpcStateChange(1);
	}

	simulateMatchFlow() {
		this.autoSwitchHandler?.handleIpcStateChange(1);
		this.autoSwitchHandler?.handleIpcStateChange(2);
		this.autoSwitchHandler?.handleIpcStateChange(3);
		this.autoSwitchHandler?.handleIpcStateChange(4);
		this.autoSwitchHandler?.handleIpcStateChange(1);
	}
}
