import type { ModelWay, OldFolder } from "@kubyx-studio/api/contract";
import { t, tt } from "@kubyx-studio/ui/lib/language";
import * as React from "react";
import { wayNames } from "./model-way";

let isAsked = false;
const listeners = new Set<() => void>();

/** Opens the window that brings a game from Roblox into a Project, from anywhere in the app. */
export function askBringGame(next = true) {
	isAsked = next;
	for (const tell of listeners) tell();
}

export const useAskedGame = () =>
	React.useSyncExternalStore(
		(tell) => {
			listeners.add(tell);
			return () => listeners.delete(tell);
		},
		() => isAsked,
	);

export type Structure = "ask" | "single" | "several";

/** What the user wants, as the first message to the agent. */
export function toWish({
	game,
	structure,
	way,
	old,
	details,
}: {
	game: string;
	structure: Structure;
	way: ModelWay | null;
	old: OldFolder | null;
	details: string;
}) {
	const structures: Record<Structure, string> = {
		ask: t("Look at the game first, then suggest one place or several to me."),
		single: t("One place."),
		several: t("Several places with shared code."),
	};
	const lines = [
		tt("Structure: {0}", [structures[structure]]),
		way && tt("New 3D models: {0}", [wayNames[way]]),
		old && tt("Until now I worked on it in this folder: {0}", [old.path]),
		old?.notesFolder &&
			tt("Claude’s notes about it ({0}): {1}", [old.notes, old.notesFolder]),
		old?.talkFolder &&
			tt("Conversations with Claude about it ({0}): {1}", [
				old.talks,
				old.talkFolder,
			]),
		...(old?.scratch ?? [])
			.slice(0, 12)
			.map(({ path, files }) =>
				tt("Things agents wrote there for a while ({0} files): {1}", [
					files,
					path,
				]),
			),
	].filter(Boolean);
	return [
		`![bring-game](skill:bring-game) ${tt("Bring my Roblox game “{0}” into this Project, and make a well-structured project out of it. Its places are on the Places page already.", [game])}`,
		lines.map((line) => `- ${line}`).join("\n"),
		details.trim(),
	]
		.filter(Boolean)
		.join("\n\n");
}
