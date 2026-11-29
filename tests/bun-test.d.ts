declare module "bun:test" {
	export function describe(name: string, fn: () => void): void;
	export function it(name: string, fn: () => void | Promise<void>): void;
	export function test(name: string, fn: () => void | Promise<void>): void;
	export function beforeEach(fn: () => void | Promise<void>): void;
	export function afterEach(fn: () => void | Promise<void>): void;

	export interface Matchers<T> {
		toBe(expected: T): void;
		toEqual(expected: unknown): void;
		toBeDefined(): void;
		toBeNull(): void;
		toBeUndefined(): void;
		toBeGreaterThan(n: number): void;
		toBeLessThan(n: number): void;
		toContain(item: unknown): void;
		toHaveLength(len: number): void;
		not: Matchers<T>;
	}

	export function expect<T>(value: T): Matchers<T>;

	export const jest: {
		useFakeTimers(): void;
		useRealTimers(): void;
		advanceTimersByTime(ms: number): void;
	};
}

declare module "../scripts/fetch-pool.js" {
	export function parseModAcronyms(modStr: string): string[];
	export function parseInputCsv(text: string): Array<{
		mod: string;
		pick: string;
		id: number;
		teamsize?: number;
	}>;
}
