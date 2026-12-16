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
import FormatHandler from "../src/handler/FormatHandler";
import GameStateHandler from "../src/handler/GameStateHandler";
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

function createFakeDomElement() {
	const classes = new Set<string>();
	const props: Record<string, string> = {};
	const style = new Proxy(props, {
		get(target, prop) {
			if (prop === "setProperty") {
				return (k: string, v: string) => {
					target[k] = v;
				};
			}
			if (prop === "getPropertyValue") {
				return (k: string) => target[k] ?? "";
			}
			return target[String(prop)] ?? "";
		},
		set(target, prop, value) {
			target[String(prop)] = String(value);
			return true;
		},
	});
	return {
		textContent: "",
		className: "",
		offsetWidth: 0,
		style: style as unknown as CSSStyleDeclaration & Record<string, string>,
		classList: {
			add: (...names: string[]) => {
				for (const n of names) classes.add(n);
			},
			remove: (...names: string[]) => {
				for (const n of names) classes.delete(n);
			},
			toggle: (name: string, force?: boolean) => {
				if (force === undefined) {
					if (classes.has(name)) {
						classes.delete(name);
						return false;
					}
					classes.add(name);
					return true;
				}
				if (force) classes.add(name);
				else classes.delete(name);
				return force;
			},
			contains: (name: string) => classes.has(name),
		},
		addEventListener: () => {},
	};
}

describe("ScoreHandler 1v1 client splitting & barBase", () => {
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
	});

	afterEach(() => {
		globalThis.document = origDocument;
		globalThis.requestAnimationFrame = origRaf;
		globalThis.cancelAnimationFrame = origCancelRaf;
	});

	it("splits 2-client unassigned lobbies, picks top clients in 4-client 1v1, and uses 200px vs 960px barBase", () => {
		const elements = new Map<string, ReturnType<typeof createFakeDomElement>>([
			["#scoreLeft", createFakeDomElement()],
			["#scoreRight", createFakeDomElement()],
			["#difference", createFakeDomElement()],
			["#barLeftContainer", createFakeDomElement()],
			["#barLeft", createFakeDomElement()],
			["#barRightContainer", createFakeDomElement()],
			["#barRight", createFakeDomElement()],
		]);
		(globalThis as unknown as { document: unknown }).document = {
			querySelector: (sel: string) => elements.get(sel) ?? null,
			querySelectorAll: () => [],
			addEventListener: () => {},
		};
		const origGetComputedStyle = globalThis.getComputedStyle;
		(
			globalThis as unknown as { getComputedStyle: unknown }
		).getComputedStyle = () => ({ width: "100px" });

		try {
			const engine2 = createFakeEngine({
				tourney: {
					ipcClients: [
						{ team: "unknown", gameplay: { score: 800000, mods: { num: 0 } } },
						{ team: "unknown", gameplay: { score: 500000, mods: { num: 0 } } },
					],
				},
			});
			const score2 = new ScoreHandler(engine2 as unknown as ZEngine);
			const recorded2: Array<[number, number]> = [];
			const origUpdateScoring2 = score2.updateScoring.bind(score2);
			score2.updateScoring = (l: number, r: number, d?: never) => {
				recorded2.push([l, r]);
				origUpdateScoring2(l, r, d);
			};

			score2.set1v1(true);
			expect(recorded2).toEqual([[800000, 500000]]);
			expect(elements.get("#barLeft")?.style.width).toContain("* 200px)");

			const engine4 = createFakeEngine({
				tourney: {
					ipcClients: [
						{ team: "left", gameplay: { score: 900000, mods: { num: 0 } } },
						{ team: "left", gameplay: { score: 100000, mods: { num: 0 } } },
						{ team: "right", gameplay: { score: 400000, mods: { num: 0 } } },
						{ team: "right", gameplay: { score: 200000, mods: { num: 0 } } },
					],
				},
			});
			const score4 = new ScoreHandler(engine4 as unknown as ZEngine);
			const recorded4: Array<[number, number]> = [];
			const origUpdateScoring4 = score4.updateScoring.bind(score4);
			score4.updateScoring = (l: number, r: number, d?: never) => {
				recorded4.push([l, r]);
				origUpdateScoring4(l, r, d);
			};

			score4.set1v1(true);
			score4.set1v1(false);
			expect(recorded4).toEqual([
				[900000, 400000],
				[1000000, 600000],
			]);
			expect(elements.get("#barLeft")?.style.width).toContain("* 960px)");
		} finally {
			globalThis.getComputedStyle = origGetComputedStyle;
		}
	});
});

describe("GameStateHandler.updateScoreVisible", () => {
	let origDocument: Document;

	beforeEach(() => {
		origDocument = globalThis.document;
	});

	afterEach(() => {
		globalThis.document = origDocument;
	});

	it("toggles score-visible on #app without setting inline transform on #metadata", () => {
		const appEl = createFakeDomElement();
		const chatEl = createFakeDomElement();
		const scoreContainerEl = createFakeDomElement();
		const metadataEl = createFakeDomElement();

		const elements = new Map<string, ReturnType<typeof createFakeDomElement>>([
			["#app", appEl],
			["#chat", chatEl],
			["#scoreContainer", scoreContainerEl],
			["#metadata", metadataEl],
			["#starLeft", createFakeDomElement()],
			["#starRight", createFakeDomElement()],
		]);

		(globalThis as unknown as { document: unknown }).document = {
			querySelector: (sel: string) => elements.get(sel) ?? null,
			querySelectorAll: () => [],
			addEventListener: () => {},
		};

		const engine = createFakeEngine();
		const handler = new GameStateHandler(engine as unknown as ZEngine);

		handler.updateScoreVisible(true);
		expect(appEl.classList.contains("score-visible")).toBe(true);
		expect(chatEl.style.opacity).toBe("0");
		expect(scoreContainerEl.style.opacity).toBe("1");
		expect(metadataEl.style.transform).toBe("");

		handler.updateScoreVisible(false);
		expect(appEl.classList.contains("score-visible")).toBe(false);
		expect(chatEl.style.opacity).toBe("");
		expect(scoreContainerEl.style.opacity).toBe("");
		expect(metadataEl.style.transform).toBe("");
	});
});

describe("FormatHandler unified wipe transitions", () => {
	let origDocument: Document;
	let origLocalStorage: Storage;

	beforeEach(() => {
		origDocument = globalThis.document;
		origLocalStorage = globalThis.localStorage;
		globalThis.localStorage = {
			getItem: () => null,
			setItem: () => {},
			removeItem: () => {},
			clear: () => {},
			length: 0,
			key: () => null,
		};
	});

	afterEach(() => {
		jest.useRealTimers();
		globalThis.document = origDocument;
		globalThis.localStorage = origLocalStorage;
	});

	function createFormatHarness() {
		const appEl = createFakeDomElement();
		const bgEl = createFakeDomElement();
		const badgeEl = createFakeDomElement();
		const topBarEl = createFakeDomElement();
		const bottomBarEl = createFakeDomElement();
		const mappoolEl = createFakeDomElement();

		const elements = new Map<string, ReturnType<typeof createFakeDomElement>>([
			["#app", appEl],
			["#background", bgEl],
			["#formatStatusBadge", badgeEl],
			["#topBar", topBarEl],
			["#bottomBar", bottomBarEl],
			["#mappoolContainer", mappoolEl],
		]);

		(globalThis as unknown as { document: unknown }).document = {
			querySelector: (sel: string) => elements.get(sel) ?? null,
			querySelectorAll: () => [],
			addEventListener: () => {},
		};

		const engine = createFakeEngine();
		const scoreHandler = { set1v1: () => {} } as unknown as ScoreHandler;
		const beatmapHandler = {
			currentMapMd5: "",
			currentMapId: -1,
			addBeatmapChangeListener: () => {},
		};

		const formatHandler = new FormatHandler(
			engine as unknown as ZEngine,
			scoreHandler,
			beatmapHandler as unknown as never,
		);

		return {
			formatHandler,
			appEl,
			bgEl,
			topBarEl,
			bottomBarEl,
			mappoolEl,
		};
	}

	it("applies initial state immediately and wipes 2v2 <-> mappool in a single phase", () => {
		jest.useFakeTimers();
		const { formatHandler, appEl, bgEl, topBarEl, bottomBarEl, mappoolEl } =
			createFormatHarness();

		expect(appEl.classList.contains("format-1v1")).toBe(false);
		expect(appEl.classList.contains("mappool-open")).toBe(false);
		expect(bgEl.style.clipPath).toBe(
			"polygon(0px 0%, 100% 0%, 100% 100px, 0% 100px, 0% 820px, 100% 820px, 100% 100%, 0px 100%)",
		);
		expect(topBarEl.style.clipPath).toBe("inset(0% 0% 0% 0%)");
		expect(bottomBarEl.style.clipPath).toBe("inset(0% 0% 0% 0%)");

		// 2v2 -> mappool (single-phase wipe)
		formatHandler.updateClipPath(true);
		expect(appEl.classList.contains("mappool-open")).toBe(true);
		expect(mappoolEl.style.clipPath).toBe(
			"polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)",
		);
		expect(bgEl.style.clipPath).toBe(
			"polygon(0px 0%, 100% 0%, 100% 100px, 100% 100px, 100% 820px, 100% 820px, 100% 100%, 0px 100%)",
		);
		expect(topBarEl.style.clipPath).toBe("inset(0% 0% 0% 0%)");
		expect(bottomBarEl.style.clipPath).toBe("inset(0% 0% 0% 0%)");

		// mappool -> 2v2 (single-phase wipe)
		formatHandler.updateClipPath(false);
		expect(appEl.classList.contains("mappool-open")).toBe(false);
		expect(mappoolEl.style.clipPath).toBe(
			"polygon(0% 0%, 0% 0%, 0% 100%, 0% 100%)",
		);
		expect(bgEl.style.clipPath).toBe(
			"polygon(0px 0%, 100% 0%, 100% 100px, 0% 100px, 0% 820px, 100% 820px, 100% 100%, 0px 100%)",
		);
	});

	it("runs 2-phase wipe for 2v2 <-> 1v1 and 1v1 -> mappool, cancelling cleanly on rapid re-trigger", () => {
		jest.useFakeTimers();
		const { formatHandler, appEl, bgEl, topBarEl, bottomBarEl, mappoolEl } =
			createFormatHarness();

		// 2v2 -> 1v1 Phase 1: bars wipe out L->R while .format-1v1 stays false
		formatHandler.setMode("1v1");
		expect(appEl.classList.contains("format-1v1")).toBe(false);
		expect(topBarEl.style.clipPath).toBe("inset(0% 0% 0% 100%)");
		expect(bottomBarEl.style.clipPath).toBe("inset(0% 0% 0% 100%)");
		expect(bgEl.style.clipPath).toBe(
			"polygon(0px 0%, 100% 0%, 100% 100px, 100% 100px, 100% 820px, 100% 820px, 100% 100%, 0px 100%)",
		);

		// Midpoint -> Phase 2: .format-1v1 flips true and bars + background wipe in
		jest.advanceTimersByTime(FormatHandler.WIPE_OUT_MS);
		expect(appEl.classList.contains("format-1v1")).toBe(true);
		expect(topBarEl.style.clipPath).toBe("inset(0% 0% 0% 0%)");
		expect(bottomBarEl.style.clipPath).toBe("inset(0% 0% 0% 0%)");
		expect(bgEl.style.clipPath).toBe(
			"polygon(1440px 0%, 100% 0%, 100% 100px, 100% 100px, 100% 820px, 100% 820px, 100% 100%, 1440px 100%)",
		);

		// 1v1 -> mappool Phase 1: mappool stays closed, bars wipe out R->L, background expands full
		formatHandler.updateClipPath(true);
		expect(appEl.classList.contains("mappool-open")).toBe(false);
		expect(mappoolEl.style.clipPath).toBe(
			"polygon(0% 0%, 0% 0%, 0% 100%, 0% 100%)",
		);
		expect(topBarEl.style.clipPath).toBe("inset(0% 100% 0% 0%)");
		expect(bottomBarEl.style.clipPath).toBe("inset(0% 100% 0% 0%)");
		expect(bgEl.style.clipPath).toBe(
			"polygon(0px 0%, 100% 0%, 100% 100px, 100% 100px, 100% 820px, 100% 820px, 100% 100%, 0px 100%)",
		);

		// Midpoint -> Phase 2: mappool-open toggles ON and mappool + bars open together
		jest.advanceTimersByTime(FormatHandler.WIPE_OUT_MS);
		expect(appEl.classList.contains("mappool-open")).toBe(true);
		expect(mappoolEl.style.clipPath).toBe(
			"polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)",
		);
		expect(topBarEl.style.clipPath).toBe("inset(0% 0% 0% 0%)");
		expect(bottomBarEl.style.clipPath).toBe("inset(0% 0% 0% 0%)");

		// Settle back to 1v1, then test rapid re-trigger: 1v1 -> 2v2 interrupted by 1v1 -> mappool
		formatHandler.updateClipPath(false);
		jest.advanceTimersByTime(FormatHandler.WIPE_OUT_MS);
		expect(appEl.classList.contains("format-1v1")).toBe(true);
		expect(appEl.classList.contains("mappool-open")).toBe(false);

		formatHandler.setMode("2v2");
		expect(topBarEl.style.clipPath).toBe("inset(0% 100% 0% 0%)");
		// Interrupt before WIPE_OUT_MS elapses by opening mappool
		jest.advanceTimersByTime(100);
		formatHandler.updateClipPath(true);
		jest.advanceTimersByTime(FormatHandler.WIPE_OUT_MS);

		expect(appEl.classList.contains("mappool-open")).toBe(true);
		expect(appEl.classList.contains("format-1v1")).toBe(false);
		expect(mappoolEl.style.clipPath).toBe(
			"polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)",
		);
		expect(topBarEl.style.clipPath).toBe("inset(0% 0% 0% 0%)");
		expect(bottomBarEl.style.clipPath).toBe("inset(0% 0% 0% 0%)");
	});
});
