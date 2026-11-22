import type ZEngine from "@fukutotojido/z-engine";
import type ChatHandler from "./ChatHandler";
import type { Chat } from "./ChatHandler";
import type MappoolHandler from "./MappoolHandler";
import type Test from "../Test";

export default class AutoSwitchHandler {
	mappoolHandler: MappoolHandler;
	chatHandler?: ChatHandler;
	engine?: ZEngine;
	test?: Test;

	enabled = true;
	inResultScreen = false;
	hasShownResultScreen = false;
	currentIpcState: number = 0;
	currentMenuState: number = 0;
	isScoreVisible = false;
	currentTime = 0;
	fullTime = 0;

	toggleBtn: HTMLButtonElement | null = null;
	toggleText: HTMLElement | null = null;
	statusBadge: HTMLElement | null = null;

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
		this.toggleBtn = document.querySelector<HTMLButtonElement>(
			"#toggleAutoSwitch",
		);
		this.toggleText = document.querySelector<HTMLElement>(
			"#toggleAutoSwitchText",
		);
		this.statusBadge = document.querySelector<HTMLElement>(
			"#autoSwitchStatusBadge",
		);

		this.toggleBtn?.addEventListener("click", () => this.toggleAutoSwitch());
		this.updateToggleUI();
	}

	toggleAutoSwitch() {
		this.enabled = !this.enabled;
		console.log(
			`[AutoSwitch] Auto switch toggled: ${this.enabled ? "enabled" : "disabled"}`,
		);
		this.saveSettings();
		this.updateToggleUI();
	}

	setEnabled(enabled: boolean) {
		this.enabled = enabled;
		console.log(
			`[AutoSwitch] Auto switch set to: ${this.enabled ? "enabled" : "disabled"}`,
		);
		this.saveSettings();
		this.updateToggleUI();
	}

	updateToggleUI() {
		if (this.statusBadge) {
			if (this.enabled) {
				this.statusBadge.textContent = "Auto: ON";
				this.statusBadge.className =
					"px-2 py-0.5 text-xs font-semibold rounded bg-green/20 text-green border border-green/30";
			} else {
				this.statusBadge.textContent = "Auto: OFF";
				this.statusBadge.className =
					"px-2 py-0.5 text-xs font-semibold rounded bg-surface-1/40 text-subtext-0 border border-surface-1";
			}
		}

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
				if (dot) dot.className = "inline-block w-2 h-2 rounded-full bg-overlay-0";
			}
		}
	}

	bindEvents() {
		this.chatHandler?.addChatListener((_chats, newChats) => {
			this.handleNewChats(newChats);
		});

		if (this.engine) {
			this.engine.register("tourney.manager.ipcState", (_, newValue) => {
				if (this.test?.testMode) return;
				const state = Number(newValue);
				if (!Number.isNaN(state)) {
					this.handleIpcStateChange(state);
				}
			});

			this.engine.register("menu.state", (_, newValue) => {
				if (this.test?.testMode) return;
				const state = Number(newValue);
				if (!Number.isNaN(state)) {
					this.handleMenuStateChange(state);
				}
			});

			this.engine.register(
				"tourney.manager.bools.scoreVisible",
				(_, newValue) => {
					if (this.test?.testMode) return;
					this.handleScoreVisibleChange(Boolean(newValue));
				},
			);

			this.engine.register("menu.bm.time.current", (_, newValue) => {
				if (this.test?.testMode) return;
				const time = Number(newValue);
				if (!Number.isNaN(time)) {
					this.handleTimeCurrentChange(time);
				}
			});

			this.engine.register("menu.bm.time.full", (_, newValue) => {
				if (this.test?.testMode) return;
				const time = Number(newValue);
				if (!Number.isNaN(time)) {
					this.handleTimeFullChange(time);
				}
			});
		}
	}

	handleNewChats(newChats: Chat[]) {
		if (!this.enabled) return;
		const mpStartRegex = /^!mp\s+start(?:\s+\d+)?$/i;
		const mpAbortRegex = /^!mp\s+abort$/i;

		for (const chat of newChats) {
			const body = chat.messageBody ? chat.messageBody.trim() : "";
			if (mpStartRegex.test(body)) {
				console.log(
					`[AutoSwitch] Chat message triggered gameplay switch: "${body}" (trigger: !mp start)`,
				);
				this.inResultScreen = false;
				this.hasShownResultScreen = false;
				this.switchToGameplay();
				break;
			}
			if (mpAbortRegex.test(body)) {
				console.log(
					`[AutoSwitch] Chat message triggered mappool switch: "${body}" (trigger: !mp abort)`,
				);
				this.inResultScreen = false;
				this.hasShownResultScreen = false;
				this.switchToMappool();
				break;
			}
		}
	}

	handleChatMessage(messageBody: string) {
		if (!this.enabled) return;
		const body = messageBody.trim();
		if (/^!mp\s+start(?:\s+\d+)?$/i.test(body)) {
			console.log(
				`[AutoSwitch] Chat message triggered gameplay switch: "${body}" (trigger: !mp start)`,
			);
			this.inResultScreen = false;
			this.hasShownResultScreen = false;
			this.switchToGameplay();
		} else if (/^!mp\s+abort$/i.test(body)) {
			console.log(
				`[AutoSwitch] Chat message triggered mappool switch: "${body}" (trigger: !mp abort)`,
			);
			this.inResultScreen = false;
			this.hasShownResultScreen = false;
			this.switchToMappool();
		}
	}

	handleIpcStateChange(ipcState: number) {
		const oldState = this.currentIpcState;
		console.log(
			`[AutoSwitch] ipcState changed to: ${ipcState} (prev: ${oldState}, inResult: ${this.inResultScreen}, hasShownResult: ${this.hasShownResultScreen})`,
		);
		this.currentIpcState = ipcState;
		if (!this.enabled) return;
		this.evaluateDisplayState();
	}

	handleMenuStateChange(menuState: number) {
		const oldState = this.currentMenuState;
		console.log(
			`[AutoSwitch] menu.state changed to: ${menuState} (prev: ${oldState})`,
		);
		this.currentMenuState = menuState;
		if (!this.enabled) return;
		this.evaluateDisplayState();
	}

	private evaluateDisplayState() {
		// Entering or currently in result display: ipcState === 4 or menu.state === 7
		if (this.currentIpcState === 4 || this.currentMenuState === 7) {
			console.log(
				`[AutoSwitch] Condition triggered: Entered result display (ipcState === 4 || menu.state === 7; ipcState: ${this.currentIpcState}, menu.state: ${this.currentMenuState})`,
			);
			this.inResultScreen = true;
			this.hasShownResultScreen = true;
			// Keep gameplay view active so the result display is visible.
			// DO NOT switch to mappool!
			return;
		}

		// Leaving result display:
		// When previously in result display, and now leaving (neither 4 nor 7)
		if (
			(this.hasShownResultScreen || this.inResultScreen) &&
			this.currentIpcState !== 4 &&
			this.currentMenuState !== 7
		) {
			console.log(
				`[AutoSwitch] Condition triggered: Leaving result display -> switching to mappool (transitioned away from result display to ipcState: ${this.currentIpcState}, menu.state: ${this.currentMenuState})`,
			);
			this.switchToMappool();
			this.inResultScreen = false;
			this.hasShownResultScreen = false;
			return;
		}

		// Gameplay: ipcState === 2 || ipcState === 3 || menu.state === 2
		if (
			this.currentIpcState === 2 ||
			this.currentIpcState === 3 ||
			this.currentMenuState === 2
		) {
			console.log(
				`[AutoSwitch] Condition triggered: Gameplay state (ipcState === 2 || ipcState === 3 || menu.state === 2; ipcState: ${this.currentIpcState}, menu.state: ${this.currentMenuState})`,
			);
			this.inResultScreen = false;
			this.hasShownResultScreen = false;
			this.switchToGameplay();
			return;
		}
	}

	handleScoreVisibleChange(scoreVisible: boolean) {
		console.log(`[AutoSwitch] scoreVisible changed to: ${scoreVisible}`);
		this.isScoreVisible = scoreVisible;
		if (!this.enabled) return;

		if (scoreVisible) {
			// If scoreVisible becomes true while mappool is visible, switch to gameplay
			if (this.mappoolHandler.showMappool) {
				console.log(
					"[AutoSwitch] scoreVisible became true while mappool is visible -> switching to gameplay",
				);
				this.switchToGameplay();
			}
			if (this.fullTime > 0 && this.currentTime < this.fullTime) {
				this.hasShownResultScreen = false;
				this.inResultScreen = false;
			}
		}
		// When scoreVisible becomes false, DO NOT switch to mappool!
		// scoreVisible drops to false when play finishes, while players and stream viewers are still looking at the results display.
	}

	handleTimeCurrentChange(time: number) {
		this.currentTime = time;
		this.checkSongEnd();
	}

	handleTimeFullChange(time: number) {
		this.fullTime = time;
		this.checkSongEnd();
	}

	private checkSongEnd() {
		if (!this.enabled) return;
		// Song end checking must not prematurely switch to mappool
	}

	private getStateSnapshot(): string {
		return `ipcState=${this.currentIpcState}, menu.state=${this.currentMenuState}, scoreVisible=${this.isScoreVisible}, inResult=${this.inResultScreen}, hasShownResult=${this.hasShownResultScreen}, showMappool=${this.mappoolHandler.showMappool}`;
	}

	switchToGameplay() {
		console.log(
			`[AutoSwitch] Switching to gameplay (state snapshot: ${this.getStateSnapshot()})`,
		);
		this.mappoolHandler.setMappoolVisible(false);
	}

	switchToMappool() {
		console.log(
			`[AutoSwitch] Switching to mappool (state snapshot: ${this.getStateSnapshot()})`,
		);
		this.mappoolHandler.setMappoolVisible(true);
	}
}
