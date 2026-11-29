import { afterEach, beforeEach, describe, expect, it, jest } from "bun:test";
import type ZEngine from "@fukutotojido/z-engine";
import { parseInputCsv, parseModAcronyms } from "../scripts/fetch-pool.js";
import {
	findTeam,
	getActiveTeamPlayers,
	isPlayerChatSender,
} from "../src/data/teamLookup";
import AutoPickHandler from "../src/handler/AutoPickHandler";
import AutoSwitchHandler from "../src/handler/AutoSwitchHandler";
import ChatHandler, { type Chat } from "../src/handler/ChatHandler";
import IPCClient from "../src/handler/IPCClient";
import MappoolHandler, { Side, Status } from "../src/handler/MappoolHandler";
import ScoreHandler from "../src/handler/ScoreHandler";

function createFakeEngine(initialCache: Record<string, unknown> = {}) {
	const entries = new Map<
		string,
		Array<(oldVal: unknown, newVal: unknown, data: unknown) => void>
	>();
	const search = (key: string, obj: unknown): unknown => {
		let curr: unknown = obj;
		for (const part of key.split(".")) {
			if (!curr || typeof curr !== "object") return undefined;
			curr = (curr as Record<string, unknown>)[part];
		}
		return curr;
	};
	return {
		cache: initialCache,
		search,
		register(
			key: string,
			fn: (oldVal: unknown, newVal: unknown, data: unknown) => void,
		) {
			const list = entries.get(key) ?? [];
			list.push(fn);
			entries.set(key, list);
			return fn;
		},
		unregister(
			key: string,
			fn: (oldVal: unknown, newVal: unknown, data: unknown) => void,
		) {
			const list = entries.get(key);
			if (!list) return;
			entries.set(
				key,
				list.filter((f) => f !== fn),
			);
		},
		emit(key: string, oldVal: unknown, newVal: unknown, data: unknown) {
			for (const fn of entries.get(key) ?? []) {
				fn(oldVal, newVal, data);
			}
			this.cache = data as Record<string, unknown>;
		},
	};
}

describe("teamLookup & active team player filtering", () => {
	it("preserves exact double-space lookup for GIAI  CUU OWC VN", () => {
		const matched = findTeam("giai  cuu owc vn");
		expect(matched).not.toBeNull();
		expect(matched?.name).toBe("GIAI  CUU OWC VN");
		expect(matched?.members.map((m) => m.username)).toEqual([
			"Vo Hieu Grape",
			"viet soin tech",
		]);
		expect(findTeam("GIAI CUU OWC VN")).toBeNull();
	});

	it("identifies benched team players outside the 4 IPC slots via teamName", () => {
		const players = getActiveTeamPlayers("akaiwato", "BLACK DRAGON", [
			{ team: "left", gameplay: { name: "huyanh68" } },
			{ team: "right", gameplay: { name: "def" } },
		]);

		// Tonnisdk and obren are on the rosters even if not in top 4 IPC slots (chat.team === "unknown")
		expect(
			isPlayerChatSender({ team: "unknown", name: "Tonnisdk" }, players),
		).toBe(true);
		expect(
			isPlayerChatSender({ team: "unknown", name: "obren" }, players),
		).toBe(true);
		// Referee / non-playing staff stay authorized
		expect(
			isPlayerChatSender({ team: "unknown", name: "TournamentRef" }, players),
		).toBe(false);
		expect(
			isPlayerChatSender({ team: "bot", name: "BanchoBot" }, players),
		).toBe(false);
	});
});

describe("ChatHandler", () => {
	let origDocument: Document;

	beforeEach(() => {
		origDocument = globalThis.document;
		(globalThis as unknown as { document: unknown }).document = {
			querySelector: () => null,
			querySelectorAll: () => [],
			addEventListener: () => {},
		};
	});

	afterEach(() => {
		globalThis.document = origDocument;
	});

	it("suppresses historical replay on initial connect and diffs rolling buffers", () => {
		const engine = createFakeEngine();
		const chatHandler = new ChatHandler(engine as unknown as ZEngine);
		const received: Chat[][] = [];
		chatHandler.addChatListener((_all, newChats) => {
			received.push(newChats);
		});

		const m1: Chat = {
			team: "bot",
			time: "12:00",
			name: "BanchoBot",
			messageBody: "!mp map 123456",
		};
		const m2: Chat = {
			team: "left",
			time: "12:01",
			name: "Player1",
			messageBody: "gl",
		};
		const m3: Chat = {
			team: "bot",
			time: "12:02",
			name: "BanchoBot",
			messageBody: "!mp start",
		};

		// Initial connect snapshot with historical messages must NOT trigger listeners
		engine.emit("tourney.manager.chat", undefined, [m1], {
			tourney: { manager: { chat: [m1] } },
		});
		expect(received).toHaveLength(0);

		// Subsequent message arrives
		engine.emit("tourney.manager.chat", [m1], [m1, m2], {
			tourney: { manager: { chat: [m1, m2] } },
		});
		expect(received).toHaveLength(1);
		expect(received[0]).toEqual([m2]);

		// Capped rolling buffer (length stays 2, m1 shifted off, m3 appended)
		engine.emit("tourney.manager.chat", [m1, m2], [m2, m3], {
			tourney: { manager: { chat: [m2, m3] } },
		});
		expect(received).toHaveLength(2);
		expect(received[1]).toEqual([m3]);
	});
});

describe("AutoSwitchHandler edge cases", () => {
	let origLocalStorage: Storage;
	let origDocument: Document;
	let storage: Record<string, string>;

	beforeEach(() => {
		origLocalStorage = globalThis.localStorage;
		origDocument = globalThis.document;
		storage = {};
		globalThis.localStorage = {
			getItem: (k: string) => storage[k] ?? null,
			setItem: (k: string, v: string) => {
				storage[k] = v;
			},
			removeItem: (k: string) => {
				delete storage[k];
			},
			clear: () => {
				storage = {};
			},
			length: 0,
			key: () => null,
		};
		(globalThis as unknown as { document: unknown }).document = {
			querySelector: () => null,
			querySelectorAll: () => [],
			addEventListener: () => {},
		};
	});

	afterEach(() => {
		jest.useRealTimers();
		globalThis.localStorage = origLocalStorage;
		globalThis.document = origDocument;
	});

	it("blocks !mp commands from benched roster players and keeps !mp abort latched", () => {
		const engine = createFakeEngine();
		const mappool = {
			showMappool: true,
			setMappoolVisible(v: boolean) {
				this.showMappool = v;
			},
		};
		const chatHandler = new ChatHandler(engine as unknown as ZEngine);
		const autoSwitch = new AutoSwitchHandler(
			mappool as unknown as MappoolHandler,
			chatHandler,
			engine as unknown as ZEngine,
		);

		// Prime empty chat so ChatHandler initializes
		engine.emit("tourney.manager.chat", undefined, [], {
			tourney: {
				manager: {
					teamName: { left: "akaiwato", right: "BLACK DRAGON" },
					chat: [],
				},
			},
		});

		// Benched team player (chat.team === "unknown", username in akaiwato roster) spoofs !mp start
		const spoofed: Chat = {
			team: "unknown",
			time: "12:00",
			name: "Tonnisdk",
			messageBody: "!mp start",
		};
		engine.emit("tourney.manager.chat", [], [spoofed], {
			tourney: {
				manager: {
					teamName: { left: "akaiwato", right: "BLACK DRAGON" },
					chat: [spoofed],
				},
			},
		});
		expect(mappool.showMappool).toBe(true);

		// Simulate active gameplay then !mp abort + trailing gameplay ticks
		autoSwitch.handleIpcStateChange(3);
		autoSwitch.handleScoreVisibleChange(true);
		expect(mappool.showMappool).toBe(false);

		autoSwitch.handleChatMessage("!mp abort");
		expect(mappool.showMappool).toBe(true);

		// Trailing tick before IPC leaves gameplay must NOT bounce back
		autoSwitch.handleScoreVisibleChange(true);
		autoSwitch.handleIpcStateChange(3);
		expect(mappool.showMappool).toBe(true);

		// Once IPC returns to idle and scoreVisible drops, next match can enter gameplay
		autoSwitch.handleScoreVisibleChange(false);
		autoSwitch.handleIpcStateChange(1);
		autoSwitch.handleIpcStateChange(2);
		expect(mappool.showMappool).toBe(false);
	});

	it("prioritizes gameplay over leaving results on direct 4 -> 2 transition and cancels timer on mappool switch", () => {
		jest.useFakeTimers();
		const mappool = {
			showMappool: false,
			setMappoolVisible(v: boolean) {
				this.showMappool = v;
			},
		};
		const autoSwitch = new AutoSwitchHandler(
			mappool as unknown as MappoolHandler,
		);

		autoSwitch.handleIpcStateChange(4); // Result screen
		autoSwitch.handleChatMessage("!mp map 123456"); // Schedules 10s timer
		autoSwitch.handleIpcStateChange(1); // Exits results at <10s -> cancels timer
		expect(mappool.showMappool).toBe(true);
		jest.advanceTimersByTime(10000);
		expect(mappool.showMappool).toBe(true);

		// Direct 4 -> 2 transition must stay in gameplay
		autoSwitch.handleIpcStateChange(4);
		autoSwitch.handleIpcStateChange(2);
		expect(mappool.showMappool).toBe(false);
	});
});

describe("AutoPickHandler chat & undo fixes", () => {
	let origLocalStorage: Storage;
	let origDocument: Document;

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
	});

	afterEach(() => {
		globalThis.localStorage = origLocalStorage;
		globalThis.document = origDocument;
	});

	it("allows chat auto-pick on Status.SWAPPED EX maps, guards null messageBody, and clears lastAutoPickedMd5 on undo", () => {
		const container = {
			md5: "abc123",
			side: Side.LEFT,
			status: Status.SWAPPED,
			switchedExName: null,
			data: { id: 99999 },
			updateStatus: () => {},
		};
		const mappool = {
			firstPick: "left" as const,
			beatmapContainers: new Map([["abc123", container]]),
		};
		const beatmapHandler = {
			currentMapMd5: "",
			currentMapId: -1,
			addBeatmapChangeListener: () => {},
		};

		const autoPick = new AutoPickHandler(
			mappool as unknown as MappoolHandler,
			beatmapHandler as unknown as never,
		);

		autoPick.handleChatMessages(
			[],
			[
				{
					team: "unknown",
					time: "12:00",
					name: "Ref",
					messageBody: null as unknown as string,
				},
				{
					team: "left",
					time: "12:00",
					name: "Player",
					messageBody: "!mp map 99999",
				},
				{
					team: "unknown",
					time: "12:01",
					name: "Referee",
					messageBody: "!mp map 99999",
				},
			],
		);

		expect(container.status).toBe(Status.PICKED);
		expect(autoPick.lastAutoPickedMd5).toBe("abc123");

		autoPick.undoLastPick();
		expect(container.status).toBe(Status.SWAPPED);
		expect(autoPick.lastAutoPickedMd5).toBeNull();
		expect(autoPick.ignoredMd5).toBe("abc123");
	});
});

describe("ScoreHandler HD/FM exemption & IPCClient hydration", () => {
	let origDocument: Document;
	let origRaf: typeof globalThis.requestAnimationFrame;
	let origCancelRaf: typeof globalThis.cancelAnimationFrame;

	beforeEach(() => {
		origDocument = globalThis.document;
		origRaf = globalThis.requestAnimationFrame;
		origCancelRaf = globalThis.cancelAnimationFrame;
		(
			globalThis as unknown as { requestAnimationFrame: unknown }
		).requestAnimationFrame = () => 1;
		(
			globalThis as unknown as { cancelAnimationFrame: unknown }
		).cancelAnimationFrame = () => {};
		const makeEl = () => ({
			textContent: "",
			style: {} as Record<string, string>,
			classList: { add: () => {}, remove: () => {} },
			addEventListener: () => {},
		});
		(globalThis as unknown as { document: unknown }).document = {
			querySelector: () => makeEl(),
			querySelectorAll: () => [],
			addEventListener: () => {},
		};
	});

	afterEach(() => {
		globalThis.document = origDocument;
		globalThis.requestAnimationFrame = origRaf;
		globalThis.cancelAnimationFrame = origCancelRaf;
	});

	it("hydrates IPCClient from engine.cache and debuffs HD only on non-HD, non-FM maps", () => {
		const engine = createFakeEngine({
			menu: { bm: { md5: "nm1", id: 1 } },
			tourney: {
				ipcClients: [
					{
						team: "left",
						gameplay: { name: "P1", score: 1060000, mods: { num: 8 } },
					},
					{
						team: "left",
						gameplay: { name: "P2", score: 0, mods: { num: 0 } },
					},
					{
						team: "right",
						gameplay: { name: "P3", score: 1000000, mods: { num: 0 } },
					},
					{
						team: "right",
						gameplay: { name: "P4", score: 0, mods: { num: 0 } },
					},
				],
			},
		});

		const client0 = new IPCClient(engine as unknown as ZEngine, 0);
		expect(client0.score).toBe(1060000);
		expect(client0.hasHD()).toBe(true);
		client0.destruct();

		const scoreHandler = new ScoreHandler(engine as unknown as ZEngine);
		scoreHandler.parseDataJson({
			main: {
				nm1: { id: 1, mod: "NM", icon: "" },
				hd1: { id: 2, mod: "HD", icon: "" },
				exhd: { id: 3, mod: "EXHD", icon: "" },
				fm1: { id: 4, mod: "FM", icon: "" },
			},
		});

		const recorded: Array<[number, number]> = [];
		scoreHandler.updateScoring = (l: number, r: number) => {
			recorded.push([l, r]);
		};

		// NM map: client 0 with HD gets 1.06 debuff -> 1,000,000
		scoreHandler.update({ menu: { bm: { md5: "nm1", id: 1 } } } as never);
		// HD map: mandatory HD -> NO debuff -> 1,060,000
		scoreHandler.update({ menu: { bm: { md5: "hd1", id: 2 } } } as never);
		// EXHD map: mandatory HD -> NO debuff -> 1,060,000
		scoreHandler.update({ menu: { bm: { md5: "exhd", id: 3 } } } as never);
		// FM map: FM pick -> NO debuff -> 1,060,000
		scoreHandler.update({ menu: { bm: { md5: "fm1", id: 4 } } } as never);

		expect(recorded).toEqual([
			[1000000, 1000000],
			[1060000, 1000000],
			[1060000, 1000000],
			[1060000, 1000000],
		]);
	});
});

describe("fetch-pool CSV & mod parsing", () => {
	it("parses combined mods and strict CSV with BOM", () => {
		expect(parseModAcronyms("DT+HR")).toEqual(["DT", "HR"]);
		expect(parseModAcronyms("EXHDHR")).toEqual(["HD", "HR"]);
		expect(parseModAcronyms("FM")).toEqual([]);

		const csv =
			"\uFEFFmod,pick,id,teamsize\r\nNM,NM1,123456,2\r\nHD,HD1,notanid,2\r\nEXDT,EX1,654321,1\r\n";
		expect(parseInputCsv(csv)).toEqual([
			{ mod: "NM", pick: "NM1", id: 123456, teamsize: 2 },
			{ mod: "EXDT", pick: "EX1", id: 654321, teamsize: 1 },
		]);
	});
});

describe("MappoolHandler Map Switch selection", () => {
	it("only disables EX maps already selected in other switch slots (EX6 stays selectable when EX1, EX5, EX7 are selected)", () => {
		const disabledCalls: string[][] = [];
		const fakeExtraSelects = [0, 1, 2, 3].map(() => ({
			setDisabledValues(vals: string[]) {
				disabledCalls.push(vals);
			},
		}));

		const fakeThis = {
			slots: [
				{ mainKey: null, exKey: "ex1" },
				{ mainKey: null, exKey: "ex5" },
				{ mainKey: null, exKey: "ex7" },
				{ mainKey: null, exKey: null },
			],
			mainSelects: [],
			extraSelects: fakeExtraSelects,
		};

		MappoolHandler.prototype.updateDisabledOptions.call(fakeThis);

		expect(disabledCalls).toHaveLength(4);
		for (const vals of disabledCalls) {
			expect(vals).toEqual(["ex1", "ex5", "ex7"]);
			expect(vals).not.toContain("ex6");
		}
	});
});
