export function initNowPlaying(containerId = "nowPlaying", textId = "nowPlayingText"): void {
	const nowPlaying = document.getElementById(containerId);
	const nowPlayingText = document.getElementById(textId);
	const marqueeContainer = nowPlaying?.querySelector(".now-playing-marquee") as HTMLElement | null;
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
