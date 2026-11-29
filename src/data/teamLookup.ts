import type { TeamData } from "../types";
import defaultTeams from "./teams.json";

let cachedTeams: TeamData[] = Array.isArray(defaultTeams)
	? (defaultTeams as TeamData[])
	: [];
let teamsPromise: Promise<TeamData[]> | null = null;

/**
 * Loads `./teams.json` with `cache: "no-store"`, falling back to the bundled
 * `src/data/teams.json` copy if fetch is unavailable or fails.
 */
export function loadTeamsData(): Promise<TeamData[]> {
	if (!teamsPromise) {
		if (typeof fetch !== "function") {
			teamsPromise = Promise.resolve(cachedTeams);
		} else {
			teamsPromise = fetch("./teams.json", { cache: "no-store" })
				.then(async (res) => {
					if (!res.ok) {
						throw new Error(`HTTP ${res.status} loading ./teams.json`);
					}
					const data = (await res.json()) as unknown;
					if (Array.isArray(data) && data.length > 0) {
						cachedTeams = data as TeamData[];
					}
					return cachedTeams;
				})
				.catch(() => cachedTeams);
		}
	}
	return teamsPromise;
}

export function getCachedTeams(): TeamData[] {
	return cachedTeams;
}

/**
 * Exact case-insensitive lookup (preserving intentional internal spacing like
 * `"GIAI  CUU OWC VN"`).
 */
export function findTeam(
	query: string,
	teamsList: TeamData[] = cachedTeams,
): TeamData | null {
	if (!query) return null;
	const q = query.trim().toLowerCase();
	if (!q) return null;
	return teamsList.find((t) => t.name.toLowerCase() === q) || null;
}

export interface ChatLike {
	team?: string;
	name?: string;
}

export interface IPCClientLike {
	team?: string;
	gameplay?: {
		name?: string;
	};
}

/**
 * Collects lowercase usernames of players belonging to the active Left/Right
 * teams (from `teams.json` rosters by team name, plus active IPC client slots).
 * This catches benched/spectating team players outside the 4 IPC slots whose
 * `tosu` chat `team` is `"unknown"`.
 */
export function getActiveTeamPlayers(
	leftTeamName?: string,
	rightTeamName?: string,
	ipcClients?: IPCClientLike[],
	teamsList: TeamData[] = cachedTeams,
): Set<string> {
	const players = new Set<string>();

	for (const teamName of [leftTeamName, rightTeamName]) {
		if (!teamName) continue;
		const team = findTeam(teamName, teamsList);
		if (team && Array.isArray(team.members)) {
			for (const member of team.members) {
				const username = member?.username?.trim().toLowerCase();
				if (username) {
					players.add(username);
				}
			}
		}
	}

	if (Array.isArray(ipcClients)) {
		for (const client of ipcClients) {
			if (client?.team === "left" || client?.team === "right") {
				const username = client.gameplay?.name?.trim().toLowerCase();
				if (username) {
					players.add(username);
				}
			}
		}
	}

	return players;
}

export function isBanchoBotSender(chat: ChatLike): boolean {
	return chat?.team === "bot" || chat?.name === "BanchoBot";
}

export function isPlayerChatSender(
	chat: ChatLike,
	activeTeamPlayers: Set<string>,
): boolean {
	if (!chat || isBanchoBotSender(chat)) {
		return false;
	}
	if (chat.team === "left" || chat.team === "right") {
		return true;
	}
	const senderName = chat.name?.trim().toLowerCase();
	return Boolean(senderName && activeTeamPlayers.has(senderName));
}
