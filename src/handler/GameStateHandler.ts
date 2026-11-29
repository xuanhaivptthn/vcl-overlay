import type ZEngine from "@fukutotojido/z-engine";
import type Test from "../Test";

export default class GameStateHandler {
	chatElement: HTMLElement | null;
	scoreContainerElement: HTMLElement | null;
	metadataElement: HTMLElement | null;
	starLeftElement: HTMLElement | null;
	starRightElement: HTMLElement | null;

	constructor(engine: ZEngine, test?: Test) {
		this.chatElement = document.querySelector("#chat");
		this.scoreContainerElement = document.querySelector("#scoreContainer");
		this.metadataElement = document.querySelector("#metadata");

		this.starLeftElement = document.querySelector("#starLeft");
		this.starRightElement = document.querySelector("#starRight");

		engine.register("tourney.manager.bools.scoreVisible", (_, newValue) => {
			if (test?.testMode) return;
			this.updateScoreVisible(Boolean(newValue));
		});

		engine.register("tourney.manager.bools.starsVisible", (_, newValue) => {
			if (test?.testMode) return;
			this.updateStarsVisible(Boolean(newValue));
		});

		const initialBools = engine?.cache?.tourney?.manager?.bools;
		if (initialBools) {
			if (typeof initialBools.scoreVisible === "boolean") {
				this.updateScoreVisible(initialBools.scoreVisible);
			}
			if (typeof initialBools.starsVisible === "boolean") {
				this.updateStarsVisible(initialBools.starsVisible);
			}
		}
	}

	updateScoreVisible(scoreVisible: boolean) {
		if (this.chatElement) {
			this.chatElement.style.opacity = scoreVisible ? "0" : "";
		}
		if (this.scoreContainerElement) {
			this.scoreContainerElement.style.opacity = scoreVisible ? "1" : "";
		}
		if (this.metadataElement) {
			this.metadataElement.style.transform = scoreVisible
				? "translateX(-950px) translateY(120px)"
				: "";
		}
	}

	updateStarsVisible(starsVisible: boolean) {
		if (!this.starLeftElement || !this.starRightElement) return;

		this.starLeftElement.style.display = starsVisible ? "" : "none";
		this.starRightElement.style.display = starsVisible ? "" : "none";
	}
}
