import type { Data } from "../types";

let poolDataPromise: Promise<Data | null> | null = null;

/**
 * Loads `./data.json` once per page session with `cache: "no-store"` so all
 * handlers share a single network request while OBS cache refreshes see updates.
 */
export function loadPoolData(): Promise<Data | null> {
	if (!poolDataPromise) {
		poolDataPromise = fetch("./data.json", { cache: "no-store" })
			.then(async (res) => {
				if (!res.ok) {
					throw new Error(`HTTP ${res.status} loading ./data.json`);
				}
				return (await res.json()) as Data;
			})
			.catch((err) => {
				console.warn("Could not load ./data.json:", err);
				poolDataPromise = null;
				return null;
			});
	}
	return poolDataPromise;
}

export function resetPoolDataCache(): void {
	poolDataPromise = null;
}
