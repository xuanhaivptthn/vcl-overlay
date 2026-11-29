import { afterEach, beforeEach, describe, expect, it, jest } from "bun:test";
import AutoSwitchHandler from "../src/handler/AutoSwitchHandler";
import type MappoolHandler from "../src/handler/MappoolHandler";
import Test from "../src/Test";

interface MockMappool {
	showMappool: boolean;
	setMappoolVisible: (visible: boolean) => void;
}

interface MockChatHandler {
	addChatListener: () => void;
}

interface MockEngine {
	register: () => () => void;
}

describe("Test.ts simulation support", () => {
	let origLocalStorage: Storage;
	let origDocument: Document;
	let mockMappoolHandler: MockMappool;
	let mockChatHandler: MockChatHandler;
	let mockEngine: MockEngine;
	let autoSwitchHandler: AutoSwitchHandler;
	let testInstance: Test;

	beforeEach(() => {
		origLocalStorage = globalThis.localStorage;
		origDocument = globalThis.document;

		(globalThis as unknown as { localStorage: unknown }).localStorage = {
			getItem: () => null,
			setItem: () => {},
			removeItem: () => {},
			clear: () => {},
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

		mockChatHandler = {
			addChatListener: () => {},
		};

		mockEngine = {
			register: () => () => {},
		};

		testInstance = new Test(mockEngine as unknown as never);
		autoSwitchHandler = new AutoSwitchHandler(
			mockMappoolHandler as unknown as MappoolHandler,
			mockChatHandler as unknown as never,
			mockEngine as unknown as never,
			testInstance,
		);

		testInstance.assign({
			beatmapHandler: {} as never,
			chatHandler: mockChatHandler as unknown as never,
			teamHandler: {} as never,
			scoreHandler: {} as never,
			gameStateHandler: {} as never,
			autoSwitchHandler,
		});
	});

	afterEach(() => {
		jest.useRealTimers();
		globalThis.localStorage = origLocalStorage;
		globalThis.document = origDocument;
	});

	it("simulates !mp map with 10 second delay", () => {
		jest.useFakeTimers();
		mockMappoolHandler.showMappool = true;
		testInstance.simulateMpMap(123456);
		jest.advanceTimersByTime(9999);
		expect(mockMappoolHandler.showMappool).toBe(true);
		jest.advanceTimersByTime(1);
		expect(mockMappoolHandler.showMappool).toBe(false);
	});

	it("simulates !mp start", () => {
		mockMappoolHandler.showMappool = true;
		testInstance.simulateMpStart(5);
		expect(mockMappoolHandler.showMappool).toBe(false);
	});

	it("simulates !mp abort", () => {
		mockMappoolHandler.showMappool = false;
		autoSwitchHandler.inResultScreen = true;
		autoSwitchHandler.hasShownResultScreen = true;
		testInstance.simulateMpAbort();
		expect(mockMappoolHandler.showMappool).toBe(true);
		expect(autoSwitchHandler.inResultScreen).toBe(false);
		expect(autoSwitchHandler.hasShownResultScreen).toBe(false);
	});

	it("simulates ipcState transitions", () => {
		mockMappoolHandler.showMappool = true;
		testInstance.simulateIpcState(2); // Playing
		expect(mockMappoolHandler.showMappool).toBe(false);
		expect(autoSwitchHandler.hasShownResultScreen).toBe(false);
		expect(autoSwitchHandler.inResultScreen).toBe(false);

		testInstance.simulateIpcState(3); // Playing
		expect(mockMappoolHandler.showMappool).toBe(false);
		expect(autoSwitchHandler.hasShownResultScreen).toBe(false);
		expect(autoSwitchHandler.inResultScreen).toBe(false);

		testInstance.simulateIpcState(4); // Result screen (stays in gameplay view)
		expect(autoSwitchHandler.hasShownResultScreen).toBe(true);
		expect(autoSwitchHandler.inResultScreen).toBe(true);
		expect(mockMappoolHandler.showMappool).toBe(false);

		testInstance.simulateResultScreenDismissed(); // Leaves result display back to 1
		expect(autoSwitchHandler.hasShownResultScreen).toBe(false);
		expect(autoSwitchHandler.inResultScreen).toBe(false);
		expect(mockMappoolHandler.showMappool).toBe(true);
	});

	it("keeps gameplay view when scoreVisible drops to false before/during result screen", () => {
		mockMappoolHandler.showMappool = true;
		testInstance.simulateIpcState(2); // Playing
		expect(mockMappoolHandler.showMappool).toBe(false);

		testInstance.simulateScoreVisible(true);
		expect(mockMappoolHandler.showMappool).toBe(false);

		// Score visible drops to false at map finish
		testInstance.simulateScoreVisible(false);
		// Must NOT switch to mappool prematurely
		expect(mockMappoolHandler.showMappool).toBe(false);

		// Enters result screen (ipcState === 4) -> stays in gameplay view
		testInstance.simulateIpcState(4);
		expect(autoSwitchHandler.hasShownResultScreen).toBe(true);
		expect(autoSwitchHandler.inResultScreen).toBe(true);
		expect(mockMappoolHandler.showMappool).toBe(false);

		// Leaves result display -> switches to mappool
		testInstance.simulateResultScreenDismissed();
		expect(autoSwitchHandler.hasShownResultScreen).toBe(false);
		expect(autoSwitchHandler.inResultScreen).toBe(false);
		expect(mockMappoolHandler.showMappool).toBe(true);
	});

	it("simulates menu.state transitions", () => {
		mockMappoolHandler.showMappool = true;
		testInstance.simulateMenuState(2); // GameState.play
		expect(mockMappoolHandler.showMappool).toBe(false);
		expect(autoSwitchHandler.inResultScreen).toBe(false);

		testInstance.simulateMenuState(7); // GameState.resultScreen
		expect(mockMappoolHandler.showMappool).toBe(false);
		expect(autoSwitchHandler.hasShownResultScreen).toBe(true);
		expect(autoSwitchHandler.inResultScreen).toBe(true);

		testInstance.simulateMenuState(0); // Leaves result screen
		expect(mockMappoolHandler.showMappool).toBe(true);
		expect(autoSwitchHandler.hasShownResultScreen).toBe(false);
		expect(autoSwitchHandler.inResultScreen).toBe(false);
	});

	it("simulates full match flow", () => {
		const transitions: boolean[] = [];
		const origSet =
			mockMappoolHandler.setMappoolVisible.bind(mockMappoolHandler);
		mockMappoolHandler.setMappoolVisible = (visible: boolean) => {
			transitions.push(visible);
			origSet(visible);
		};

		mockMappoolHandler.showMappool = true;
		testInstance.simulateMatchFlow();
		// Flow: 1 -> 2/3 (gameplay, mappool=false) -> 4 (result screen, stays gameplay) -> 1 (lobby, mappool=true)
		expect(transitions).toContain(false);
		expect(transitions[transitions.length - 1]).toBe(true);
		expect(mockMappoolHandler.showMappool).toBe(true);
		expect(autoSwitchHandler.hasShownResultScreen).toBe(false);
		expect(autoSwitchHandler.inResultScreen).toBe(false);
	});
});
