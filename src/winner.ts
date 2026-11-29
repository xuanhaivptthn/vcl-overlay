import { findTeam, loadTeamsData } from "./data/teamLookup";
import { initNowPlaying } from "./nowPlaying";
import type { TeamData } from "./types";

export const placeholderTeam: TeamData = {
	name: "chYm",
	members: [
		{ id: 13456868, username: "its a me" },
		{ id: 13456818, username: "retscene" },
	],
};

let lastWinner = "";

function renderMemberSlot(
	avatarId: string,
	nameId: string,
	member?: { id: number; username: string },
): void {
	const avatar = document.getElementById(avatarId) as HTMLImageElement | null;
	const name = document.getElementById(nameId);
	const slot = avatar?.parentElement || name?.parentElement;

	if (!member) {
		if (slot) slot.style.display = "none";
		if (avatar) avatar.removeAttribute("src");
		if (name) name.textContent = "";
		return;
	}

	if (slot) slot.style.display = "";
	if (avatar) avatar.src = `https://a.ppy.sh/${member.id}`;
	if (name) name.textContent = member.username;
}

function renderTeam(team: TeamData): void {
	const safeTeam = team || placeholderTeam;

	const teamName = document.getElementById("teamName");
	if (teamName) {
		teamName.textContent = safeTeam.name;
	}

	const members = Array.isArray(safeTeam.members) ? safeTeam.members : [];
	renderMemberSlot("m1Avatar", "m1Name", members[0]);
	renderMemberSlot("m2Avatar", "m2Name", members[1]);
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

interface TosuWinnerData {
	tourney?: {
		manager?: {
			teamName?: {
				left?: string;
				right?: string;
			};
			stars?: {
				left?: number;
				right?: number;
			};
		};
	};
}

function initTosu(): void {
	function update(data: TosuWinnerData): void {
		if (!data?.tourney?.manager) return;
		const tm = data.tourney.manager;
		const nameLeft = tm.teamName?.left || "";
		const nameRight = tm.teamName?.right || "";
		const starsLeft = tm.stars?.left ?? 0;
		const starsRight = tm.stars?.right ?? 0;

		if (starsLeft === starsRight) return;

		const winningName = starsRight > starsLeft ? nameRight : nameLeft;
		if (winningName && winningName !== lastWinner) {
			lastWinner = winningName;
			const match = findTeam(winningName);
			renderTeam(match || { name: winningName, members: [] });
		}
	}

	// WebSocket
	let ws: WebSocket | null = null;
	let reconnectTimer: number | null = null;

	function connect(): void {
		if (reconnectTimer !== null) {
			clearTimeout(reconnectTimer);
			reconnectTimer = null;
		}

		try {
			ws = new WebSocket("ws://127.0.0.1:24050/ws");
			ws.onopen = () => {
				if (reconnectTimer !== null) {
					clearTimeout(reconnectTimer);
					reconnectTimer = null;
				}
			};
			ws.onmessage = (e) => {
				try {
					update(JSON.parse(e.data));
				} catch {}
			};
			ws.onclose = () => {
				ws = null;
				if (reconnectTimer === null) {
					reconnectTimer = window.setTimeout(connect, 2000);
				}
			};
			ws.onerror = () => {
				if (ws) ws.close();
			};
		} catch {
			if (reconnectTimer === null) {
				reconnectTimer = window.setTimeout(connect, 2000);
			}
		}
	}
	connect();
}

document.addEventListener("DOMContentLoaded", () => {
	void loadTeamsData().finally(() => {
		initWinner();
		initNowPlaying();
	});
});
