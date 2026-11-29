import type ZEngine from "@fukutotojido/z-engine";
import type { Data } from "@fukutotojido/z-engine";
import {
	getActiveTeamPlayers,
	isPlayerChatSender,
	loadTeamsData,
} from "../data/teamLookup";
import type Test from "../Test";
import type ChatHandler from "./ChatHandler";
import type { Chat } from "./ChatHandler";
import type MappoolHandler from "./MappoolHandler";

function toValidNumber(val: unknown): number | null {
	if (val === null || val === undefined || val === "") return null;
	const num = typeof val === "number" ? val : Number(val);
	return Number.isFinite(num) ? num : null;
}

export default class AutoSwitchHandler {
	mappoolHandler: MappoolHandler;
	chatHandler?: ChatHandler;
	engine?: ZEngine;
	test?: Test;

	enabled = true;
	inResultScreen = false;
	hasShownResultScreen = false;
	awaitingAbortExit = false;
	mpMapSwitchedInResult = false;
	currentIpcState = 0;
	currentMenuState = 0;
	isScoreVisible = false;
	mpMapDelayMs = 10000;
	private mpMapTimer: ReturnType<typeof setTimeout> | null = null;

	toggleBtn: HTMLButtonElement | null = null;
	toggleText: HTMLElement | null = null;

	constructor(
		mappoolHandler: MappoolHandler,
		chatHandler?: ChatHandler,
		engine?: ZEngine,
		test?: Test,
	) {
		this.mappoolHandler = mappoolHandler;
		this.chatHandler = chatHandler;
		this.engine = engine;
		this.test = test;

		void loadTeamsData();
		this.loadSavedSettings();
		this.initUI();
		this.bindEvents();
	}

	loadSavedSettings() {
		const saved = localStorage.getItem("chym_auto_switch");
		if (saved !== null) {
			this.enabled = saved === "true";
		}
	}

	saveSettings() {
		localStorage.setItem("chym_auto_switch", this.enabled.toString());
	}

	initUI() {
		this.toggleBtn =
			document.querySelector<HTMLButtonElement>("#toggleAutoSwitch");
		this.toggleText = document.querySelector<HTMLElement>(
			"#toggleAutoSwitchText",
		);

		this.toggleBtn?.addEventListener("click", () => this.toggleAutoSwitch());
		this.updateToggleUI();
	}

	toggleAutoSwitch() {
		this.setEnabled(!this.enabled);
	}

	setEnabled(enabled: boolean) {
		this.enabled = enabled;
		if (!this.enabled) {
			this.clearMpMapTimer();
		}
		this.saveSettings();
		this.updateToggleUI();
	}

	updateToggleUI() {
		if (this.toggleBtn) {
			if (this.enabled) {
				if (this.toggleText) this.toggleText.textContent = "Auto Switch: ON";
				this.toggleBtn.className =
					"w-full px-3 py-2 text-xs font-semibold rounded-lg bg-green/20 border border-green/40 text-green hover:bg-green/30 transition-all cursor-pointer flex items-center justify-center gap-1.5";
				const dot = this.toggleBtn.querySelector("span:first-child");
				if (dot) dot.className = "inline-block w-2 h-2 rounded-full bg-green";
			} else {
				if (this.toggleText) this.toggleText.textContent = "Auto Switch: OFF";
				this.toggleBtn.className =
					"w-full px-3 py-2 text-xs font-semibold rounded-lg bg-base border border-surface-0 text-subtext-0 hover:bg-surface-0 transition-all cursor-pointer flex items-center justify-center gap-1.5";
				const dot = this.toggleBtn.querySelector("span:first-child");
				if (dot)
					dot.className = "inline-block w-2 h-2 rounded-full bg-overlay-0";
			}
		}
	}

	bindEvents() {
		this.chatHandler?.addChatListener((_chats, newChats, data) => {
			this.handleNewChats(newChats, data);
		});

		if (this.engine) {
			this.engine.register("tourney.manager.ipcState", (_, newValue) => {
				if (this.test?.testMode) return;
				const state = toValidNumber(newValue);
				if (state !== null) {
					this.handleIpcStateChange(state);
				}
			});

			this.engine.register("menu.state", (_, newValue) => {
				if (this.test?.testMode) return;
				const state = toValidNumber(newValue);
				if (state !== null) {
					this.handleMenuStateChange(state);
				}
			});

			this.engine.register(
				"tourney.manager.bools.scoreVisible",
				(_, newValue) => {
					if (this.test?.testMode) return;
					if (typeof newValue === "boolean") {
						this.handleScoreVisibleChange(newValue);
					}
				},
			);
		}
	}

	private getActiveTeamPlayers(data?: Data): Set<string> {
		const cache = data ?? this.engine?.cache;
		const leftName =
			cache?.tourney?.manager?.teamName?.left ||
			document?.querySelector?.("#nameLeft")?.textContent ||
			"";
		const rightName =
			cache?.tourney?.manager?.teamName?.right ||
			document?.querySelector?.("#nameRight")?.textContent ||
			"";
		return getActiveTeamPlayers(
			leftName,
			rightName,
			cache?.tourney?.ipcClients,
		);
	}

	handleNewChats(newChats: Chat[], data?: Data) {
		if (!this.enabled) return;
		const activeTeamPlayers = this.getActiveTeamPlayers(data);

		for (const chat of newChats) {
			if (!chat?.messageBody) continue;
			if (isPlayerChatSender(chat, activeTeamPlayers)) continue;
			this.handleChatMessage(chat.messageBody);
		}
	}

	handleChatMessage(messageBody: string) {
		if (!this.enabled) return;
		const body = messageBody.trim();
		if (/^!mp\s+map\s+\d+/i.test(body)) {
			this.awaitingAbortExit = false;
			this.scheduleGameplaySwitch();
		} else if (/^!mp\s+start(?:\s+\d+)?$/i.test(body)) {
			this.clearMpMapTimer();
			this.awaitingAbortExit = false;
			this.mpMapSwitchedInResult = false;
			this.inResultScreen = false;
			this.hasShownResultScreen = false;
			this.switchToGameplay();
		} else if (/^!mp\s+abort$/i.test(body)) {
			this.clearMpMapTimer();
			this.mpMapSwitchedInResult = false;
			this.inResultScreen = false;
			this.hasShownResultScreen = false;
			this.awaitingAbortExit =
				this.currentIpcState === 2 ||
				this.currentIpcState === 3 ||
				this.currentMenuState === 2 ||
				this.isScoreVisible;
			this.switchToMappool();
		}
	}

	public clearMpMapTimer() {
		if (this.mpMapTimer !== null) {
			clearTimeout(this.mpMapTimer);
			this.mpMapTimer = null;
		}
	}

	private scheduleGameplaySwitch() {
		this.clearMpMapTimer();
		this.mpMapTimer = setTimeout(() => {
			this.mpMapTimer = null;
			if (!this.enabled || this.test?.testMode) return;
			if (this.currentIpcState === 4 || this.currentMenuState === 7) {
				this.mpMapSwitchedInResult = true;
			}
			this.inResultScreen = false;
			this.hasShownResultScreen = false;
			this.switchToGameplay();
		}, this.mpMapDelayMs);
	}

	handleIpcStateChange(ipcState: number) {
		this.currentIpcState = ipcState;
		if (!this.enabled) return;
		this.evaluateDisplayState();
	}

	handleMenuStateChange(menuState: number) {
		this.currentMenuState = menuState;
		if (!this.enabled) return;
		this.evaluateDisplayState();
	}

	private isInGameplayState(): boolean {
		if (this.currentIpcState === 2 || this.currentIpcState === 3) {
			return true;
		}
		// Only honor host menu.state === 2 when tourney IPC is not active
		return this.currentIpcState === 0 && this.currentMenuState === 2;
	}

	private isInResultState(): boolean {
		if (this.currentIpcState === 4) return true;
		// Honor menu.state === 7 if no tourney IPC is active or while waiting for
		// both ipcState (4 -> 1) and menu.state (7 -> 0) to leave results
		if (
			this.currentMenuState === 7 &&
			(this.currentIpcState === 0 ||
				this.inResultScreen ||
				this.hasShownResultScreen)
		) {
			return true;
		}
		return false;
	}

	private evaluateDisplayState() {
		if (this.awaitingAbortExit) {
			if (!this.isInGameplayState() && !this.isScoreVisible) {
				this.awaitingAbortExit = false;
			} else {
				return;
			}
		}

		if (this.mpMapSwitchedInResult) {
			if (this.currentIpcState !== 4 && this.currentMenuState !== 7) {
				this.mpMapSwitchedInResult = false;
			} else {
				return;
			}
		}

		// Gameplay takes priority over leaving results (handles direct 4/7 -> 2/3)
		if (this.isInGameplayState()) {
			this.inResultScreen = false;
			this.hasShownResultScreen = false;
			this.switchToGameplay();
			return;
		}

		// Entering or currently in result display: ipcState === 4 or menu.state === 7
		if (this.isInResultState()) {
			this.inResultScreen = true;
			this.hasShownResultScreen = true;
			return;
		}

		// Leaving result display: previously in results and now neither 4 nor 7
		if (this.hasShownResultScreen || this.inResultScreen) {
			this.switchToMappool();
			this.inResultScreen = false;
			this.hasShownResultScreen = false;
			return;
		}
	}

	handleScoreVisibleChange(scoreVisible: boolean) {
		this.isScoreVisible = scoreVisible;
		if (!this.enabled) return;

		if (this.awaitingAbortExit) {
			if (!scoreVisible && !this.isInGameplayState()) {
				this.awaitingAbortExit = false;
			}
			return;
		}

		if (scoreVisible) {
			this.hasShownResultScreen = false;
			this.inResultScreen = false;
			this.mpMapSwitchedInResult = false;
			if (this.mappoolHandler.showMappool) {
				this.switchToGameplay();
			}
		}
	}

	switchToGameplay() {
		this.clearMpMapTimer();
		this.mappoolHandler.setMappoolVisible(false);
	}

	switchToMappool() {
		this.clearMpMapTimer();
		this.mappoolHandler.setMappoolVisible(true);
	}
}
