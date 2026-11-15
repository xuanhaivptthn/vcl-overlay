import defaultTeams from "./data/teams.json";
import { initNowPlaying } from "./nowPlaying";
import type { TeamData } from "./types";

export const placeholderTeam: TeamData = {
	name: "chYm",
	members: [
		{ id: 13456868, username: "its a me" },
		{ id: 13456818, username: "retscene" },
	],
};

let teams: TeamData[] = (defaultTeams as TeamData[]) || [];
let lastWinner = "";

function findTeam(query: string): TeamData | null {
	if (!query) return null;
	const q = query.trim().toLowerCase();
	return teams.find((t) => t.name.toLowerCase() === q) || null;
}

function renderTeam(team: TeamData): void {
	if (!team) team = placeholderTeam;

	const teamName = document.getElementById("teamName");
	const m1Avatar = document.getElementById("m1Avatar") as HTMLImageElement | null;
	const m1Name = document.getElementById("m1Name");
	const m2Avatar = document.getElementById("m2Avatar") as HTMLImageElement | null;
	const m2Name = document.getElementById("m2Name");

	if (teamName) {
		teamName.textContent = team.name;
	}

	const [m1, m2] = team.members;
	if (m1Avatar) m1Avatar.src = `https://a.ppy.sh/${m1.id}`;
	if (m1Name) m1Name.textContent = m1.username;
	if (m2Avatar) m2Avatar.src = `https://a.ppy.sh/${m2.id}`;
	if (m2Name) m2Name.textContent = m2.username;
}

function initWinner(): void {
	const params = new URLSearchParams(window.location.search);

	// Background image (?bg=1 / ?bg=0)
	if (params.get("bg") === "1") {
		const bgElem = document.getElementById("backgroundPreview");
		if (bgElem) bgElem.classList.add("visible");
	}

	renderTeam(placeholderTeam);

	// Connect to tosu for live tournament match winner
	initTosu();
}

function initTosu(): void {
	function update(data: any): void {
		if (!data?.tourney?.manager) return;
		const tm = data.tourney.manager;
		const nameLeft = tm.teamName?.left || "";
		const nameRight = tm.teamName?.right || "";
		const starsLeft = tm.stars?.left || 0;
		const starsRight = tm.stars?.right || 0;

		const winningName = starsRight > starsLeft ? nameRight : nameLeft;
		if (winningName && winningName !== lastWinner) {
			lastWinner = winningName;
			const match = findTeam(winningName);
			renderTeam(match || placeholderTeam);
		}
	}

	// Initial HTTP fetch
	fetch("http://127.0.0.1:24050/json")
		.then((r) => r.json())
		.then(update)
		.catch(() => {});

	// WebSocket
	let ws: WebSocket | null = null;
	function connect(): void {
		try {
			ws = new WebSocket("ws://127.0.0.1:24050/ws");
			ws.onmessage = (e) => {
				try {
					update(JSON.parse(e.data));
				} catch {}
			};
			ws.onclose = () => {
				ws = null;
				setTimeout(connect, 2000);
			};
			ws.onerror = () => {
				if (ws) ws.close();
			};
		} catch {
			setTimeout(connect, 2000);
		}
	}
	connect();

	// Polling fallback
	setInterval(() => {
		if (!ws || ws.readyState !== WebSocket.OPEN) {
			fetch("http://127.0.0.1:24050/json")
				.then((r) => r.json())
				.then(update)
				.catch(() => {});
		}
	}, 2000);
}

document.addEventListener("DOMContentLoaded", () => {
	fetch("./teams.json")
		.then((r) => (r.ok ? r.json() : null))
		.then((data) => {
			if (Array.isArray(data) && data.length > 0) {
				teams = data;
			} else if (!teams || teams.length === 0) {
				teams = [placeholderTeam];
			}
			initWinner();
			initNowPlaying();
		})
		.catch(() => {
			if (!teams || teams.length === 0) {
				teams = [placeholderTeam];
			}
			initWinner();
			initNowPlaying();
		});
});
