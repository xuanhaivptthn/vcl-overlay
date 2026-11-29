import { initNowPlaying } from "./nowPlaying";

function initCountdown(): void {
	const timerDisplay = document.getElementById("timerDisplay");
	const timerSlot = document.getElementById("timerSlot");
	if (!timerDisplay || !timerSlot) return;

	const params = new URLSearchParams(window.location.search);

	// Read duration from URL (?m / ?s / ?minutes / ?seconds)
	let parsedMinutes: number | null = null;
	let parsedSeconds: number | null = null;

	if (params.has("m")) parsedMinutes = parseFloat(params.get("m") || "0");
	if (params.has("minutes"))
		parsedMinutes = parseFloat(params.get("minutes") || "0");

	if (params.has("s")) parsedSeconds = parseFloat(params.get("s") || "0");
	if (params.has("seconds"))
		parsedSeconds = parseFloat(params.get("seconds") || "0");

	let totalSeconds = 360; // Default 6 minutes if no parameters are specified
	if (parsedMinutes !== null || parsedSeconds !== null) {
		const m =
			parsedMinutes !== null && Number.isFinite(parsedMinutes)
				? parsedMinutes
				: 0;
		const s =
			parsedSeconds !== null && Number.isFinite(parsedSeconds)
				? parsedSeconds
				: 0;
		totalSeconds = Math.max(0, Math.round(m * 60 + s));
	}

	// Background image (?bg=1 / ?bg=0)
	if (params.get("bg") === "1") {
		const bgElem = document.getElementById("backgroundPreview");
		if (bgElem) bgElem.classList.add("visible");
	}

	function formatTime(secTotal: number): string {
		const hours = Math.floor(secTotal / 3600);
		const minutes = Math.floor((secTotal % 3600) / 60);
		const seconds = Math.floor(secTotal % 60);

		const mm = String(minutes).padStart(2, "0");
		const ss = String(seconds).padStart(2, "0");

		if (hours > 0) {
			const hh = String(hours).padStart(2, "0");
			return `${hh}:${mm}:${ss}`;
		}
		return `${mm}:${ss}`;
	}

	// Update display immediately on load
	timerDisplay.textContent = formatTime(totalSeconds);

	if (totalSeconds <= 0) return;

	// Precise countdown using performance.now()
	const targetEndTime = performance.now() + totalSeconds * 1000;
	let currentSec = totalSeconds;

	function tick(): void {
		if (!timerDisplay) return;
		const remainingMs = Math.max(0, targetEndTime - performance.now());
		const sec = Math.ceil(remainingMs / 1000);

		if (sec !== currentSec) {
			currentSec = sec;
			timerDisplay.textContent = formatTime(currentSec);
		}

		if (remainingMs > 0) {
			requestAnimationFrame(tick);
		} else {
			timerDisplay.textContent = formatTime(0);
		}
	}

	requestAnimationFrame(tick);
}

document.addEventListener("DOMContentLoaded", () => {
	initCountdown();
	initNowPlaying();
});
