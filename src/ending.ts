import { initNowPlaying } from "./nowPlaying";

function initEnding(): void {
	const params = new URLSearchParams(window.location.search);

	// Background image (?bg=1 / ?bg=0)
	if (params.get("bg") === "1") {
		const bgElem = document.getElementById("backgroundPreview");
		if (bgElem) bgElem.classList.add("visible");
	}
}

document.addEventListener("DOMContentLoaded", () => {
	initEnding();
	initNowPlaying();
});
