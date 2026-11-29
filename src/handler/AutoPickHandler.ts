import type ZEngine from "@fukutotojido/z-engine";
import type { Data } from "@fukutotojido/z-engine";
import {
	getActiveTeamPlayers,
	isBanchoBotSender,
	isPlayerChatSender,
	loadTeamsData,
} from "../data/teamLookup";
import type BeatmapHandler from "./BeatmapHandler";
import type ChatHandler from "./ChatHandler";
import type { Chat } from "./ChatHandler";
import type MappoolHandler from "./MappoolHandler";
import { type BeatmapContainer, Side, Status } from "./MappoolHandler";

export interface PickRecord {
	md5: string;
	previousStatus: Status;
	previousSide: Side;
	previousSwitchedExName: string | null;
	newStatus: Status;
	newSide: Side;
	newSwitchedExName: string | null;
	source: "auto" | "chat" | "manual";
	timestamp: number;
}

export default class AutoPickHandler {
	mappoolHandler: MappoolHandler;
	beatmapHandler: BeatmapHandler;
	chatHandler?: ChatHandler;
	engine?: ZEngine;

	enabled = true;
	pickHistory: PickRecord[] = [];
	lastAutoPickedMd5: string | null = null;
	ignoredMd5: string | null = null;

	toggleBtn: HTMLButtonElement | null = null;
	toggleText: HTMLElement | null = null;
	undoBtn: HTMLButtonElement | null = null;
	nextIndicator: HTMLElement | null = null;
	private nameObserver: MutationObserver | null = null;

	constructor(
		mappoolHandler: MappoolHandler,
		beatmapHandler: BeatmapHandler,
		chatHandler?: ChatHandler,
		engine?: ZEngine,
	) {
		this.mappoolHandler = mappoolHandler;
		this.beatmapHandler = beatmapHandler;
		this.chatHandler = chatHandler;
		this.engine = engine;

		void loadTeamsData();
		this.loadSavedSettings();
		this.initUI();
		this.bindEvents();
	}

	loadSavedSettings() {
		const saved = localStorage.getItem("vcl_auto_pick");
		if (saved !== null) {
			this.enabled = saved === "true";
		}
	}

	saveSettings() {
		localStorage.setItem("vcl_auto_pick", this.enabled.toString());
	}

	initUI() {
		this.toggleBtn =
			document.querySelector<HTMLButtonElement>("#toggleAutoPick");
		this.toggleText = document.querySelector<HTMLElement>(
			"#toggleAutoPickText",
		);
		this.undoBtn = document.querySelector<HTMLButtonElement>("#undoPick");
		this.nextIndicator =
			document.querySelector<HTMLElement>("#nextPickIndicator");

		this.toggleBtn?.addEventListener("click", () => this.toggleAutoPick());
		this.undoBtn?.addEventListener("click", () => this.undoLastPick());

		// Keyboard shortcut: Ctrl+Z to undo pick action (when not editing text)
		document.addEventListener("keydown", this.handleKeyDown);

		// Observe team name changes to update the next pick indicator team name
		const nameLeft = document.querySelector("#nameLeft");
		const nameRight = document.querySelector("#nameRight");
		if (nameLeft && nameRight && window.MutationObserver) {
			this.nameObserver = new MutationObserver(() => {
				this.updateNextPickIndicator();
			});
			this.nameObserver.observe(nameLeft, {
				childList: true,
				characterData: true,
				subtree: true,
			});
			this.nameObserver.observe(nameRight, {
				childList: true,
				characterData: true,
				subtree: true,
			});
		}

		this.updateToggleUI();
		this.updateUndoButton();
		this.updateNextPickIndicator();
	}

	private handleKeyDown = (e: KeyboardEvent) => {
		if (
			(e.ctrlKey || e.metaKey) &&
			e.key.toLowerCase() === "z" &&
			!e.shiftKey
		) {
			const activeEl = document.activeElement as HTMLElement | null;
			const activeTag = activeEl?.tagName?.toLowerCase();
			if (
				activeTag !== "input" &&
				activeTag !== "textarea" &&
				!activeEl?.isContentEditable
			) {
				e.preventDefault();
				this.undoLastPick();
			}
		}
	};

	bindEvents() {
		this.beatmapHandler.addBeatmapChangeListener((md5, id) => {
			this.handleBeatmapChange(md5, id);
		});

		this.chatHandler?.addChatListener((chats, newChats, data) => {
			this.handleChatMessages(chats, newChats, data);
		});
	}

	toggleAutoPick() {
		this.enabled = !this.enabled;
		this.saveSettings();
		this.updateToggleUI();
	}

	updateToggleUI() {
		if (this.toggleBtn) {
			if (this.enabled) {
				if (this.toggleText) this.toggleText.textContent = "Auto Pick: ON";
				this.toggleBtn.className =
					"w-full px-3 py-2 text-xs font-semibold rounded-lg bg-green/20 border border-green/40 text-green hover:bg-green/30 transition-all cursor-pointer flex items-center justify-center gap-1.5";
				const dot = this.toggleBtn.querySelector("span:first-child");
				if (dot) dot.className = "inline-block w-2 h-2 rounded-full bg-green";
			} else {
				if (this.toggleText) this.toggleText.textContent = "Auto Pick: OFF";
				this.toggleBtn.className =
					"w-full px-3 py-2 text-xs font-semibold rounded-lg bg-base border border-surface-0 text-subtext-0 hover:bg-surface-0 transition-all cursor-pointer flex items-center justify-center gap-1.5";
				const dot = this.toggleBtn.querySelector("span:first-child");
				if (dot)
					dot.className = "inline-block w-2 h-2 rounded-full bg-overlay-0";
			}
		}
	}

	updateUndoButton() {
		if (!this.undoBtn) return;
		if (this.pickHistory.length > 0) {
			this.undoBtn.removeAttribute("disabled");
			this.undoBtn.classList.remove("opacity-40", "pointer-events-none");
			this.undoBtn.textContent = `↶ Undo Pick (${this.pickHistory.length})`;
		} else {
			this.undoBtn.setAttribute("disabled", "true");
			this.undoBtn.classList.add("opacity-40", "pointer-events-none");
			this.undoBtn.textContent = "↶ Undo Pick";
		}
	}

	getNextSide(): Side {
		let leftCount = 0;
		let rightCount = 0;

		for (const container of this.mappoolHandler.beatmapContainers.values()) {
			if (container.status === Status.PICKED) {
				if (container.side === Side.LEFT) leftCount++;
				else if (container.side === Side.RIGHT) rightCount++;
			}
		}

		const totalPicked = leftCount + rightCount;
		const fp = this.mappoolHandler.firstPick;

		if (fp === "left") {
			return totalPicked % 2 === 0 ? Side.LEFT : Side.RIGHT;
		}
		if (fp === "right") {
			return totalPicked % 2 === 0 ? Side.RIGHT : Side.LEFT;
		}

		// If first pick is not set, alternate based on balance
		return leftCount <= rightCount ? Side.LEFT : Side.RIGHT;
	}

	updateNextPickIndicator() {
		if (!this.nextIndicator) return;
		const nextSide = this.getNextSide();
		const nameLeft =
			document.querySelector("#nameLeft")?.textContent?.trim() || "Team Left";
		const nameRight =
			document.querySelector("#nameRight")?.textContent?.trim() || "Team Right";

		if (nextSide === Side.LEFT) {
			this.nextIndicator.textContent = `Next: ${nameLeft}`;
			this.nextIndicator.className =
				"text-[11px] font-semibold text-custom-side-left";
		} else {
			this.nextIndicator.textContent = `Next: ${nameRight}`;
			this.nextIndicator.className =
				"text-[11px] font-semibold text-custom-side-right";
		}
	}

	recordAction(record: PickRecord) {
		this.pickHistory.push(record);
		if (record.newStatus === Status.NIL) {
			const norm = record.md5.toLowerCase();
			if (this.lastAutoPickedMd5?.toLowerCase() === norm) {
				this.lastAutoPickedMd5 = null;
			}
			if (this.beatmapHandler.currentMapMd5.toLowerCase() === norm) {
				this.ignoredMd5 = norm;
			}
		}
		this.updateUndoButton();
		this.updateNextPickIndicator();
	}

	removeHistoryForMd5(md5: string) {
		const norm = md5.toLowerCase();
		this.pickHistory = this.pickHistory.filter(
			(r) => r.md5.toLowerCase() !== norm,
		);
		if (this.lastAutoPickedMd5?.toLowerCase() === norm) {
			this.lastAutoPickedMd5 = null;
		}
		this.updateUndoButton();
		this.updateNextPickIndicator();
	}

	executePick(
		container: BeatmapContainer,
		side: Side,
		source: "auto" | "chat" | "manual",
	): boolean {
		if (container.status === Status.BANNED) {
			return false;
		}

		if (container.status === Status.PICKED && container.side === side) {
			return false;
		}

		const record: PickRecord = {
			md5: container.md5,
			previousStatus: container.status,
			previousSide: container.side,
			previousSwitchedExName: container.switchedExName,
			newStatus: Status.PICKED,
			newSide: side,
			newSwitchedExName: container.switchedExName,
			source,
			timestamp: Date.now(),
		};

		container.side = side;
		container.status = Status.PICKED;
		container.updateStatus();

		this.recordAction(record);
		return true;
	}

	undoLastPick() {
		if (this.pickHistory.length === 0) return;

		const last = this.pickHistory.pop();
		if (!last) return;
		const container = this.mappoolHandler.beatmapContainers.get(last.md5);
		const normLastMd5 = last.md5.toLowerCase();

		if (container) {
			container.side = last.previousSide;
			container.status = last.previousStatus;
			container.switchedExName = last.previousSwitchedExName;
			container.updateStatus();

			if (this.lastAutoPickedMd5?.toLowerCase() === normLastMd5) {
				this.lastAutoPickedMd5 = null;
			}

			// Ignore this map until tosu switches away to a different beatmap
			if (
				last.newStatus === Status.PICKED &&
				(this.beatmapHandler.currentMapMd5.toLowerCase() === normLastMd5 ||
					last.source === "chat")
			) {
				this.ignoredMd5 = normLastMd5;
			}
		}

		this.updateUndoButton();
		this.updateNextPickIndicator();
	}

	checkCurrentBeatmap() {
		if (this.beatmapHandler.currentMapMd5) {
			this.handleBeatmapChange(
				this.beatmapHandler.currentMapMd5,
				this.beatmapHandler.currentMapId,
			);
		}
	}

	handleBeatmapChange(md5: string, _id?: number) {
		const normalizedMd5 = (md5 || "").toLowerCase().trim();
		if (!normalizedMd5) return;

		// Clear ignoredMd5 if map changed to a different map
		if (this.ignoredMd5 && this.ignoredMd5 !== normalizedMd5) {
			this.ignoredMd5 = null;
		}

		if (!this.enabled) return;

		// If user undid this exact map and it hasn't changed yet, don't re-auto-pick
		if (this.ignoredMd5 === normalizedMd5) return;

		const container = this.mappoolHandler.beatmapContainers.get(normalizedMd5);
		if (!container) return;

		if (
			container.status === Status.BANNED ||
			container.status === Status.PICKED
		) {
			return;
		}

		if (this.lastAutoPickedMd5?.toLowerCase() === container.md5.toLowerCase()) {
			return;
		}

		const side: Side = this.getNextSide();
		this.executePick(container, side, "auto");
		this.lastAutoPickedMd5 = container.md5;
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

	handleChatMessages(_chats: Chat[], newChats: Chat[], data?: Data) {
		if (!this.enabled) return;
		const activeTeamPlayers = this.getActiveTeamPlayers(data);

		for (const chat of newChats) {
			if (!chat?.messageBody) continue;
			const body = chat.messageBody.trim();
			if (!body) continue;

			// 1. Check for "!mp map <id>" from authorized senders (non-players)
			const mpMatch = body.match(/^!mp\s+map\s+(\d+)/i);
			if (mpMatch) {
				if (isPlayerChatSender(chat, activeTeamPlayers)) continue;
				this.pickContainerFromChat(Number.parseInt(mpMatch[1], 10));
				continue;
			}

			// 2. Check for BanchoBot announcement: "Changed beatmap to https://osu.ppy.sh/b/<id>"
			if (!isBanchoBotSender(chat)) continue;
			const banchoMatch = body.match(
				/(?:changed beatmap to|beatmap changed to)\s+https?:\/\/osu\.ppy\.sh\/(?:b|beatmaps)\/(\d+)/i,
			);
			if (banchoMatch) {
				this.pickContainerFromChat(Number.parseInt(banchoMatch[1], 10));
			}
		}
	}

	private pickContainerFromChat(id: number) {
		const container = this.findContainerById(id);
		if (
			container &&
			container.status !== Status.BANNED &&
			container.status !== Status.PICKED
		) {
			const side = this.getNextSide();
			if (this.executePick(container, side, "chat")) {
				this.lastAutoPickedMd5 = container.md5;
				if (this.ignoredMd5 === container.md5.toLowerCase()) {
					this.ignoredMd5 = null;
				}
			}
		}
	}

	findContainerById(id: number): BeatmapContainer | undefined {
		if (!id || id <= 0) return undefined;
		for (const bc of this.mappoolHandler.beatmapContainers.values()) {
			if (bc.data && bc.data.id === id) {
				return bc;
			}
		}
		return undefined;
	}

	reset() {
		this.pickHistory = [];
		this.lastAutoPickedMd5 = null;
		this.ignoredMd5 = null;
		this.updateUndoButton();
		this.updateNextPickIndicator();
	}
}
