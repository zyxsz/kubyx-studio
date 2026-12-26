import { randomUUID } from "node:crypto";
import type { PlayedPlaytest } from "@kubyx-studio/api/contract";

// What a playtest did, step by step, on its way to the user's screen. The agent only reads text, so that text carries a
// short mark, and the step in the conversation gets the rest from here.

const kept = new Map<string, PlayedPlaytest>();
/** None waits longer than its tool call takes to end. */
const MOST = 40;

const MARK = /\n*\[Playtest ([\da-f]{8})\]/;

export function markPlayed(text: string, played: PlayedPlaytest) {
	const id = randomUUID().slice(0, 8);
	kept.set(id, played);
	for (const old of [...kept.keys()].slice(0, -MOST)) kept.delete(old);
	return `${text}\n\n[Playtest ${id}]`;
}

export function readPlayed(text: string) {
	const id = text.match(MARK)?.[1];
	return { text: text.replace(MARK, ""), played: id && kept.get(id) };
}
