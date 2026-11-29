import type ZEngine from "@fukutotojido/z-engine";
import type { Data } from "@fukutotojido/z-engine";

type IPCClientField =
	| "team"
	| "name"
	| "score"
	| "accuracy"
	| "maxCombo"
	| "h0"
	| "h50"
	| "h100"
	| "h300"
	| "grade"
	| "UR"
	| "mods";

export default class IPCClient {
	idx: number;
	engine: ZEngine;
	onUpdate?: (data: Data) => void;
	callbacks: {
		key: string;
		// biome-ignore lint/suspicious/noExplicitAny: ZEngine callback signature uses any
		callback: (oldValue: any, newValue: any, data: Data) => void;
	}[] = [];

	team = "";
	name = "";
	score = 0;
	accuracy = 0;
	maxCombo = 0;
	h0 = 0;
	h50 = 0;
	h100 = 0;
	h300 = 0;
	grade = "SS";
	UR = 0;
	mods: number | string = 0;

	static VALUE_MAP: ReadonlyArray<readonly [string, IPCClientField]> = [
		["team", "team"],
		["gameplay.name", "name"],
		["gameplay.score", "score"],
		["gameplay.accuracy", "accuracy"],
		["gameplay.combo.max", "maxCombo"],
		["gameplay.hits.0", "h0"],
		["gameplay.hits.50", "h50"],
		["gameplay.hits.100", "h100"],
		["gameplay.hits.300", "h300"],
		["gameplay.hits.grade.current", "grade"],
		["gameplay.hits.unstableRate", "UR"],
		["gameplay.mods.num", "mods"],
	];

	constructor(engine: ZEngine, idx: number) {
		this.engine = engine;
		this.idx = idx;

		this.hydrateFromCache();

		this.callbacks = IPCClient.VALUE_MAP.map(([key, field]) => {
			const fullKey = `tourney.ipcClients.${this.idx}.${key}`;
			const callback = (_: unknown, newValue: unknown, data: Data) =>
				this.updateValue(field, newValue, data);
			engine.register(fullKey, callback);

			return {
				key: fullKey,
				callback,
			};
		});
	}

	private readNestedValue(obj: unknown, path: string): unknown {
		let curr: unknown = obj;
		for (const attr of path.split(".")) {
			if (!(curr instanceof Object)) return curr;
			curr = (curr as Record<string, unknown>)[attr];
		}
		return curr;
	}

	private hydrateFromCache() {
		const cachedClient = this.engine?.cache?.tourney?.ipcClients?.[this.idx];
		if (!cachedClient) return;

		for (const [key, field] of IPCClient.VALUE_MAP) {
			const val = this.readNestedValue(cachedClient, key);
			if (val !== undefined && val !== null) {
				this.assignField(field, val);
			}
		}
	}

	private assignField(field: IPCClientField, value: unknown) {
		switch (field) {
			case "team":
				this.team = typeof value === "string" ? value : "";
				break;
			case "name":
				this.name = typeof value === "string" ? value : "";
				break;
			case "grade":
				this.grade = typeof value === "string" && value ? value : "SS";
				break;
			case "mods":
				this.mods =
					typeof value === "number" || typeof value === "string" ? value : 0;
				break;
			case "score":
			case "accuracy":
			case "maxCombo":
			case "h0":
			case "h50":
			case "h100":
			case "h300":
			case "UR": {
				const num = typeof value === "number" ? value : Number(value);
				this[field] = Number.isFinite(num) ? num : 0;
				break;
			}
		}
	}

	destruct() {
		for (const { key, callback } of this.callbacks) {
			this.engine.unregister(key, callback);
		}
		this.callbacks = [];
		this.onUpdate = undefined;
	}

	updateValue(field: IPCClientField, value: unknown, data?: Data) {
		this.assignField(field, value);
		this.onUpdate?.(data ?? this.engine.cache);
	}

	hasHD(): boolean {
		if (typeof this.mods === "number") {
			return (this.mods & 8) !== 0;
		}
		const str = String(this.mods).trim();
		if (/^\d+$/.test(str)) {
			return (Number(str) & 8) !== 0;
		}
		return str.toUpperCase().includes("HD");
	}
}
