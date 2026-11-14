function initCountdown(): void {
	const timerDisplay = document.getElementById("timerDisplay");
	const timerSlot = document.getElementById("timerSlot");
	if (!timerDisplay || !timerSlot) return;

	const params = new URLSearchParams(window.location.search);

	// Read duration from URL (?m / ?s / ?minutes / ?seconds)
	let parsedMinutes: number | null = null;
	let parsedSeconds: number | null = null;

	if (params.has("m")) parsedMinutes = parseFloat(params.get("m") || "0");
	if (params.has("minutes")) parsedMinutes = parseFloat(params.get("minutes") || "0");

	if (params.has("s")) parsedSeconds = parseFloat(params.get("s") || "0");
	if (params.has("seconds")) parsedSeconds = parseFloat(params.get("seconds") || "0");

	let totalSeconds = 360; // Default 6 minutes if no parameters are specified
	if (parsedMinutes !== null || parsedSeconds !== null) {
		const m = parsedMinutes || 0;
		const s = parsedSeconds || 0;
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
		const remainingMs = Math.max(0, targetEndTime - performance.now());
		const sec = Math.ceil(remainingMs / 1000);

		if (sec !== currentSec) {
			currentSec = sec;
			timerDisplay!.textContent = formatTime(currentSec);
		}

		if (remainingMs > 0) {
			requestAnimationFrame(tick);
		} else {
			timerDisplay!.textContent = formatTime(0);
		}
	}

	requestAnimationFrame(tick);
}

function initNowPlaying(): void {
	const nowPlaying = document.getElementById("nowPlaying");
	const nowPlayingText = document.getElementById("nowPlayingText");
	const marqueeContainer = document.querySelector(".now-playing-marquee") as HTMLElement | null;
	if (!nowPlaying || !nowPlayingText || !marqueeContainer) return;

	let lastTrack = "";

	function applyMarquee(): void {
		nowPlayingText!.classList.remove("is-scrolling");
		marqueeContainer!.classList.add("no-overflow");
		nowPlayingText!.style.removeProperty("--marquee-distance");
		nowPlayingText!.style.removeProperty("--marquee-duration");

		requestAnimationFrame(() => {
			const containerW = marqueeContainer!.clientWidth;
			const textW = nowPlayingText!.scrollWidth;

			if (textW > containerW) {
				const overflowDist = textW - containerW + 20;
				const travelSec = overflowDist / 35;
				const totalDuration = Math.max(8, Math.round(travelSec * 2 + 5));

				nowPlayingText!.style.setProperty("--marquee-distance", `-${overflowDist}px`);
				nowPlayingText!.style.setProperty("--marquee-duration", `${totalDuration}s`);
				marqueeContainer!.classList.remove("no-overflow");
				nowPlayingText!.classList.add("is-scrolling");
			}
		});
	}

	function updateTrack(data: any): void {
		if (!data) return;
		const artist = data.menu?.bm?.metadata?.artist || data.beatmap?.artist || "";
		const title = data.menu?.bm?.metadata?.title || data.beatmap?.title || "";

		if (artist || title) {
			const trackStr = artist && title ? `${artist} - ${title}` : (artist || title);
			if (trackStr !== lastTrack) {
				lastTrack = trackStr;
				nowPlayingText!.textContent = trackStr;
				applyMarquee();
			}
			nowPlaying!.classList.remove("hidden");
		} else {
			nowPlaying!.classList.add("hidden");
		}
	}

	// 1. Initial HTTP fetch for immediate display
	fetch("http://127.0.0.1:24050/json")
		.then((res) => res.json())
		.then(updateTrack)
		.catch(() => {});

	// 2. Real-time WebSocket connection to tosu
	let ws: WebSocket | null = null;
	let reconnectTimer: number | null = null;

	function connect(): void {
		if (reconnectTimer !== null) {
			clearTimeout(reconnectTimer);
			reconnectTimer = null;
		}

		try {
			ws = new WebSocket("ws://127.0.0.1:24050/ws");

			ws.onmessage = (event) => {
				try {
					const data = JSON.parse(event.data);
					updateTrack(data);
				} catch {}
			};

			ws.onclose = () => {
				ws = null;
				reconnectTimer = window.setTimeout(connect, 2000);
			};

			ws.onerror = () => {
				if (ws) ws.close();
			};
		} catch {
			reconnectTimer = window.setTimeout(connect, 2000);
		}
	}

	connect();

	// Fallback polling in case WebSocket is blocked or offline
	setInterval(() => {
		if (!ws || ws.readyState !== WebSocket.OPEN) {
			fetch("http://127.0.0.1:24050/json")
				.then((res) => res.json())
				.then(updateTrack)
				.catch(() => {});
		}
	}, 2000);
}

document.addEventListener("DOMContentLoaded", () => {
	initCountdown();
	initNowPlaying();
});
