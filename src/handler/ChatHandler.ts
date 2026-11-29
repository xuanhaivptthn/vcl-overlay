import type ZEngine from "@fukutotojido/z-engine";
import type { Data } from "@fukutotojido/z-engine";
import type Test from "../Test";

export interface Chat {
	team: string;
	time: string;
	name: string;
	messageBody: string;
}

export type ChatListener = (
	chats: Chat[],
	newChats: Chat[],
	data?: Data,
) => void;

const TEAM_COLOR_CLASS: Record<string, string> = {
	bot: "text-custom-side-bot",
	left: "text-custom-side-left",
	right: "text-custom-side-right",
};

function chatMessageKey(chat: Chat): string {
	return `${chat.time ?? ""}\u0000${chat.name ?? ""}\u0000${chat.messageBody ?? ""}`;
}

export default class ChatHandler {
	static map = [
		{
			id: "chatInner",
			key: "tourney.manager.chat",
		},
	];

	private _chatListeners: ChatListener[] = [];
	private _lastChatKeys: string[] = [];
	private _initialized = false;

	addChatListener(listener: ChatListener) {
		if (!this._chatListeners.includes(listener)) {
			this._chatListeners.push(listener);
		}
	}

	removeChatListener(listener: ChatListener) {
		this._chatListeners = this._chatListeners.filter((l) => l !== listener);
	}

	constructor(engine: ZEngine, test?: Test) {
		for (const value of ChatHandler.map) {
			const element: HTMLElement | null = document.querySelector(
				`#${value.id}`,
			);

			engine.register(value.key, (_, __, data) => {
				if (test?.testMode) return;

				switch (value.id) {
					case "chatInner": {
						const rawChats = data?.tourney?.manager?.chat;
						const chats: Chat[] = Array.isArray(rawChats)
							? rawChats.filter((c): c is Chat =>
									Boolean(c && typeof c === "object"),
								)
							: [];

						const { newChats, changed } = this.diffChats(chats);
						if (!changed) break;

						if (element !== null) {
							this.createChats(element, chats);
						}

						if (newChats.length > 0) {
							for (const listener of this._chatListeners) {
								try {
									listener(chats, newChats, data);
								} catch (e) {
									console.error("Error in chat listener:", e);
								}
							}
						}
						break;
					}
					default: {
						break;
					}
				}
			});
		}
	}

	private diffChats(chats: Chat[]): { newChats: Chat[]; changed: boolean } {
		const nextKeys = chats.map(chatMessageKey);
		const prevKeys = this._lastChatKeys;

		const isIdentical =
			prevKeys.length === nextKeys.length &&
			prevKeys.every((k, idx) => k === nextKeys[idx]);

		if (isIdentical && this._initialized) {
			return { newChats: [], changed: false };
		}

		// Suppress historical chat side effects on initial connect / OBS refresh
		if (!this._initialized) {
			this._initialized = true;
			this._lastChatKeys = nextKeys;
			return { newChats: [], changed: true };
		}

		// Find longest suffix of prevKeys matching a prefix of nextKeys
		// so capped rolling buffers still emit only genuinely new tail messages.
		let overlap = 0;
		const maxOverlap = Math.min(prevKeys.length, nextKeys.length);
		for (let k = maxOverlap; k >= 1; k--) {
			let matches = true;
			const prevOffset = prevKeys.length - k;
			for (let i = 0; i < k; i++) {
				if (prevKeys[prevOffset + i] !== nextKeys[i]) {
					matches = false;
					break;
				}
			}
			if (matches) {
				overlap = k;
				break;
			}
		}

		this._lastChatKeys = nextKeys;
		return {
			newChats: chats.slice(overlap),
			changed: true,
		};
	}

	createChats(element: HTMLElement, chats: Chat[]) {
		element.innerHTML = "";

		const elements = chats.map((chat) => this.createChat(chat));
		element.append(...elements);
		element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
	}

	createChat({
		team,
		time,
		name,
		messageBody,
	}: {
		team: string;
		time: string;
		name: string;
		messageBody: string;
	}) {
		const element = document.createElement("div");
		element.className = "w-full flex items-start gap-5";

		const timeElement = document.createElement("div");
		timeElement.className = "w-[50px] text-right";
		timeElement.textContent = typeof time === "string" ? time : "";

		const nameElement = document.createElement("div");
		nameElement.className = "w-[120px] font-bold";
		if (typeof team === "string" && Object.hasOwn(TEAM_COLOR_CLASS, team)) {
			nameElement.classList.add(TEAM_COLOR_CLASS[team]);
		}
		nameElement.textContent = typeof name === "string" ? name : "";

		const messageElement = document.createElement("div");
		messageElement.className = "flex-1";
		messageElement.textContent =
			typeof messageBody === "string" ? messageBody : "";

		element.append(timeElement, nameElement, messageElement);
		return element;
	}
}
