import { afterEach, beforeEach, describe, expect, it, jest } from "bun:test";
import AutoSwitchHandler from "../src/handler/AutoSwitchHandler";
import type { ChatListener } from "../src/handler/ChatHandler";
import type MappoolHandler from "../src/handler/MappoolHandler";

interface MockMappool {
	showMappool: boolean;
	setMappoolVisible: (visible: boolean) => void;
}

interface MockChatHandler {
	addChatListener: (fn: ChatListener) => void;
}

interface MockEngine {
	register: (
		key: string,
		fn: (oldVal: unknown, newVal: unknown, data?: unknown) => void,
	) => (oldVal: unknown, newVal: unknown, data?: unknown) => void;
}

describe("AutoSwitchHandler", () => {
	let origLocalStorage: Storage;
	let origDocument: Document;
	let mockMappoolHandler: MockMappool;
	let mockChatHandler: MockChatHandler;
	let mockEngine: MockEngine;
	let chatListeners: ChatListener[];
	let engineCallbacks: Map<
		string,
		(oldVal: unknown, newVal: unknown, data?: unknown) => void
	>;
	let storage: Record<string, string>;

	beforeEach(() => {
		origLocalStorage = globalThis.localStorage;
		origDocument = globalThis.document;
		storage = {};
		globalThis.localStorage = {
			getItem: (key: string) => storage[key] ?? null,
			setItem: (key: string, val: string) => {
				storage[key] = val;
			},
			removeItem: (key: string) => {
				delete storage[key];
			},
			clear: () => {
				storage = {};
			},
			length: 0,
			key: (_: number) => null,
		};

		(globalThis as unknown as { document: unknown }).document = {
			querySelector: () => null,
			querySelectorAll: () => [],
			addEventListener: () => {},
		};

		mockMappoolHandler = {
			showMappool: true,
			setMappoolVisible(visible: boolean) {
				this.showMappool = visible;
			},
		};

		chatListeners = [];
		mockChatHandler = {
			addChatListener: (fn) => chatListeners.push(fn),
		};

		engineCallbacks = new Map();
		mockEngine = {
			register: (key, fn) => {
				engineCallbacks.set(key, fn);
				return fn;
			},
		};
	});

	afterEach(() => {
		jest.useRealTimers();
		globalThis.localStorage = origLocalStorage;
		globalThis.document = origDocument;
	});

	it("initializes with default enabled=true and respects localStorage", () => {
		const handler1 = new AutoSwitchHandler(
			mockMappoolHandler as unknown as MappoolHandler,
			mockChatHandler as unknown as never,
			mockEngine as unknown as never,
		);
		expect(handler1.enabled).toBe(true);

		handler1.toggleAutoSwitch();
		expect(handler1.enabled).toBe(false);
		expect(localStorage.getItem("chym_auto_switch")).toBe("false");

		const handler2 = new AutoSwitchHandler(
			mockMappoolHandler as unknown as MappoolHandler,
			mockChatHandler as unknown as never,
			mockEngine as unknown as never,
		);
		expect(handler2.enabled).toBe(false);
	});

	it("switches to gameplay on !mp start chat command", () => {
		mockMappoolHandler.showMappool = true;
		const handler = new AutoSwitchHandler(
			mockMappoolHandler as unknown as MappoolHandler,
			mockChatHandler as unknown as never,
			mockEngine as unknown as never,
		);

		// Non-matching chat
		for (const listener of chatListeners) {
			listener(
				[],
				[
					{
						team: "left",
						time: "12:00",
						name: "Player",
						messageBody: "good luck",
					},
				],
			);
		}
		expect(mockMappoolHandler.showMappool).toBe(true);

		// Matching !mp start
		for (const listener of chatListeners) {
			listener(
				[],
				[
					{
						team: "bot",
						time: "12:01",
						name: "BanchoBot",
						messageBody: "!mp start 10",
					},
				],
			);
		}
		expect(mockMappoolHandler.showMappool).toBe(false);

		// Matching variations
		mockMappoolHandler.showMappool = true;
		handler.handleChatMessage("!mp start");
		expect(mockMappoolHandler.showMappool).toBe(false);

		mockMappoolHandler.showMappool = true;
		handler.handleChatMessage("  !MP START 5  ");
		expect(mockMappoolHandler.showMappool).toBe(false);
	});

	it("switches to gameplay when ipcState becomes 2 or 3 (playing)", () => {
		mockMappoolHandler.showMappool = true;
		new AutoSwitchHandler(
			mockMappoolHandler as unknown as MappoolHandler,
			mockChatHandler as unknown as never,
			mockEngine as unknown as never,
		);

		const ipcCb = engineCallbacks.get("tourney.manager.ipcState");
		expect(ipcCb).toBeDefined();

		// Clients start playing (ipcState 2)
		ipcCb?.(1, 2);
		expect(mockMappoolHandler.showMappool).toBe(false);

		// ipcState 3 is also gameplay
		mockMappoolHandler.showMappool = true;
		ipcCb?.(2, 3);
		expect(mockMappoolHandler.showMappool).toBe(false);
	});

	it("switches to mappool on !mp abort chat command and resets flags", () => {
		mockMappoolHandler.showMappool = false;
		const handler = new AutoSwitchHandler(
			mockMappoolHandler as unknown as MappoolHandler,
			mockChatHandler as unknown as never,
			mockEngine as unknown as never,
		);

		handler.inResultScreen = true;
		handler.hasShownResultScreen = true;

		for (const listener of chatListeners) {
			listener(
				[],
				[
					{
						team: "bot",
						time: "12:05",
						name: "BanchoBot",
						messageBody: "!mp abort",
					},
				],
			);
		}
		expect(mockMappoolHandler.showMappool).toBe(true);
		expect(handler.inResultScreen).toBe(false);
		expect(handler.hasShownResultScreen).toBe(false);

		mockMappoolHandler.showMappool = false;
		handler.inResultScreen = true;
		handler.hasShownResultScreen = true;
		handler.handleChatMessage("  !MP ABORT  ");
		expect(mockMappoolHandler.showMappool).toBe(true);
		expect(handler.inResultScreen).toBe(false);
		expect(handler.hasShownResultScreen).toBe(false);
	});

	it("stays in gameplay view during result screen (ipcState === 4) and switches to mappool on leaving (ipcState 4 -> 1)", () => {
		mockMappoolHandler.showMappool = false;
		const handler = new AutoSwitchHandler(
			mockMappoolHandler as unknown as MappoolHandler,
			mockChatHandler as unknown as never,
			mockEngine as unknown as never,
		);

		const ipcCb = engineCallbacks.get("tourney.manager.ipcState");

		// Map playing (ipcState 2 then 3)
		ipcCb?.(1, 2);
		expect(handler.hasShownResultScreen).toBe(false);
		expect(handler.inResultScreen).toBe(false);
		expect(mockMappoolHandler.showMappool).toBe(false);

		ipcCb?.(2, 3);
		expect(handler.hasShownResultScreen).toBe(false);
		expect(handler.inResultScreen).toBe(false);
		expect(mockMappoolHandler.showMappool).toBe(false);

		// Result screen shows (ipcState === 4): stays in gameplay view
		ipcCb?.(3, 4);
		expect(handler.hasShownResultScreen).toBe(true);
		expect(handler.inResultScreen).toBe(true);
		expect(mockMappoolHandler.showMappool).toBe(false);

		// Result screen dismissed -> returns to lobby 1 (leaves result display)
		ipcCb?.(4, 1);
		expect(handler.hasShownResultScreen).toBe(false);
		expect(handler.inResultScreen).toBe(false);
		expect(mockMappoolHandler.showMappool).toBe(true);
	});

	it("keeps gameplay view when scoreVisible drops to false before/during result screen", () => {
		mockMappoolHandler.showMappool = true;
		const handler = new AutoSwitchHandler(
			mockMappoolHandler as unknown as MappoolHandler,
			mockChatHandler as unknown as never,
			mockEngine as unknown as never,
		);

		const ipcCb = engineCallbacks.get("tourney.manager.ipcState");
		const scoreCb = engineCallbacks.get("tourney.manager.bools.scoreVisible");

		// Map playing
		ipcCb?.(1, 2);
		scoreCb?.(false, true);
		expect(mockMappoolHandler.showMappool).toBe(false);

		// Song ends: scoreVisible drops to false, but game has not left result screen
		scoreCb?.(true, false);
		// Must remain in gameplay view so players/viewers see end of map and result screen
		expect(mockMappoolHandler.showMappool).toBe(false);

		// Result screen shows (ipcState === 4)
		ipcCb?.(2, 4);
		expect(handler.hasShownResultScreen).toBe(true);
		expect(handler.inResultScreen).toBe(true);
		expect(mockMappoolHandler.showMappool).toBe(false);

		// Still in result screen, another scoreVisible=false event arrives
		scoreCb?.(true, false);
		expect(mockMappoolHandler.showMappool).toBe(false);

		// Leaving result screen back to lobby 1
		ipcCb?.(4, 1);
		expect(handler.hasShownResultScreen).toBe(false);
		expect(handler.inResultScreen).toBe(false);
		expect(mockMappoolHandler.showMappool).toBe(true);
	});

	it("handles menu.state transitions (play=2, resultScreen=7, return=0)", () => {
		mockMappoolHandler.showMappool = true;
		const handler = new AutoSwitchHandler(
			mockMappoolHandler as unknown as MappoolHandler,
			mockChatHandler as unknown as never,
			mockEngine as unknown as never,
		);

		const menuCb = engineCallbacks.get("menu.state");
		expect(menuCb).toBeDefined();

		// Gameplay begins via menu.state 2
		menuCb?.(0, 2);
		expect(mockMappoolHandler.showMappool).toBe(false);
		expect(handler.inResultScreen).toBe(false);

		// Entering result screen via menu.state 7
		menuCb?.(2, 7);
		expect(handler.hasShownResultScreen).toBe(true);
		expect(handler.inResultScreen).toBe(true);
		expect(mockMappoolHandler.showMappool).toBe(false);

		// Leaving result screen back to menu (0)
		menuCb?.(7, 0);
		expect(handler.hasShownResultScreen).toBe(false);
		expect(handler.inResultScreen).toBe(false);
		expect(mockMappoolHandler.showMappool).toBe(true);
	});

	it("waits until both ipcState and menu.state leave result display before returning to mappool", () => {
		mockMappoolHandler.showMappool = false;
		const handler = new AutoSwitchHandler(
			mockMappoolHandler as unknown as MappoolHandler,
			mockChatHandler as unknown as never,
			mockEngine as unknown as never,
		);

		const ipcCb = engineCallbacks.get("tourney.manager.ipcState");
		const menuCb = engineCallbacks.get("menu.state");

		// Both indicate gameplay
		ipcCb?.(1, 2);
		menuCb?.(0, 2);
		expect(mockMappoolHandler.showMappool).toBe(false);

		// Both indicate result display
		ipcCb?.(2, 4);
		menuCb?.(2, 7);
		expect(handler.hasShownResultScreen).toBe(true);
		expect(handler.inResultScreen).toBe(true);
		expect(mockMappoolHandler.showMappool).toBe(false);

		// ipcState leaves (transitions to 1 lobby), but menu.state is still 7 (results)
		ipcCb?.(4, 1);
		// Still in result display! Must NOT switch to mappool yet.
		expect(handler.inResultScreen).toBe(true);
		expect(mockMappoolHandler.showMappool).toBe(false);

		// menu.state also leaves result screen (transitions to 0)
		menuCb?.(7, 0);
		// Now both left result display -> switches to mappool!
		expect(handler.hasShownResultScreen).toBe(false);
		expect(handler.inResultScreen).toBe(false);
		expect(mockMappoolHandler.showMappool).toBe(true);
	});

	it("does not auto switch when disabled", () => {
		mockMappoolHandler.showMappool = true;
		const handler = new AutoSwitchHandler(
			mockMappoolHandler as unknown as MappoolHandler,
			mockChatHandler as unknown as never,
			mockEngine as unknown as never,
		);
		handler.setEnabled(false);

		const ipcCb = engineCallbacks.get("tourney.manager.ipcState");

		// IPC playing should not switch
		ipcCb?.(1, 2);
		expect(mockMappoolHandler.showMappool).toBe(true);

		// !mp start should not switch
		handler.handleChatMessage("!mp start");
		expect(mockMappoolHandler.showMappool).toBe(true);
	});

	it("switches to gameplay 10 seconds after !mp map in chat", () => {
		jest.useFakeTimers();
		mockMappoolHandler.showMappool = true;
		const handler = new AutoSwitchHandler(
			mockMappoolHandler as unknown as MappoolHandler,
			mockChatHandler as unknown as never,
			mockEngine as unknown as never,
		);

		for (const listener of chatListeners) {
			listener(
				[],
				[
					{
						team: "unknown",
						time: "12:00",
						name: "Referee",
						messageBody: "!mp map 1234567",
					},
				],
			);
		}

		jest.advanceTimersByTime(9999);
		expect(mockMappoolHandler.showMappool).toBe(true);

		jest.advanceTimersByTime(1);
		expect(mockMappoolHandler.showMappool).toBe(false);
		expect(handler.inResultScreen).toBe(false);
		expect(handler.hasShownResultScreen).toBe(false);
	});

	it("resets the 10 second timer if a new !mp map command arrives", () => {
		jest.useFakeTimers();
		mockMappoolHandler.showMappool = true;
		const handler = new AutoSwitchHandler(
			mockMappoolHandler as unknown as MappoolHandler,
			mockChatHandler as unknown as never,
			mockEngine as unknown as never,
		);

		handler.handleChatMessage("!mp map 111111");
		jest.advanceTimersByTime(6000);
		expect(mockMappoolHandler.showMappool).toBe(true);

		handler.handleChatMessage("!mp map 222222 0");
		jest.advanceTimersByTime(5000);
		expect(mockMappoolHandler.showMappool).toBe(true);

		jest.advanceTimersByTime(5000);
		expect(mockMappoolHandler.showMappool).toBe(false);
	});

	it("cancels pending !mp map timer on !mp abort or disable", () => {
		jest.useFakeTimers();
		mockMappoolHandler.showMappool = true;
		const handler = new AutoSwitchHandler(
			mockMappoolHandler as unknown as MappoolHandler,
			mockChatHandler as unknown as never,
			mockEngine as unknown as never,
		);

		handler.handleChatMessage("!mp map 1234567");
		jest.advanceTimersByTime(5000);
		handler.handleChatMessage("!mp abort");
		jest.advanceTimersByTime(10000);
		expect(mockMappoolHandler.showMappool).toBe(true);

		handler.handleChatMessage("!mp map 1234567");
		jest.advanceTimersByTime(5000);
		handler.setEnabled(false);
		jest.advanceTimersByTime(10000);
		expect(mockMappoolHandler.showMappool).toBe(true);
	});
});
