import type { ModelWay, OldFolder } from "@kubyx-studio/api/contract";
import * as React from "react";
import type { Structure } from "@/lib/bring-game";

// What someone said so far about a new Project. It outlives the app, so whoever closes it halfway goes on where they were.

/** Which questions there are: about a folder, a new game, one from Roblox, or only the last one that's still open. */
export type Kind = "start" | "folder" | "new" | "game" | "way";

export type Step =
	| "start"
	| "roblox"
	| "game"
	| "where"
	| "old"
	| "structure"
	| "way"
	| "agent"
	| "ready";

export const paths: Record<Kind, readonly Step[]> = {
	start: ["start"],
	folder: ["start", "roblox", "way", "ready"],
	new: ["start", "way", "ready"],
	game: ["start", "game", "where", "old", "structure", "way", "agent"],
	way: ["way"],
};

export type Game = { name: string; universeId?: number; file?: string };

export type Draft = {
	kind: Kind;
	step: Step;
	/** The Project, once there's one. */
	project: { id: string; name: string; path: string } | null;
	/** Its folder already says how its 3D models are made. */
	hasWay: boolean;
	/** What Claude wrote down about it, and nobody brought over yet. */
	newNotes: number;
	game: Game | null;
	/** Where the user wants its folder. */
	folder: string | null;
	old: OldFolder | null;
	structure: Structure;
	way: ModelWay | null;
	details: string;
	/** The page the question was opened from, which comes back after it. */
	back: string | null;
};

const KEY = "new-project";
const empty: Draft = {
	kind: "start",
	step: "start",
	project: null,
	hasWay: false,
	newNotes: 0,
	game: null,
	folder: null,
	old: null,
	structure: "ask",
	way: null,
	details: "",
	back: null,
};

function restore(): Draft {
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Draft;
		const all = { ...empty, ...saved };
		return paths[all.kind]?.includes(all.step) ? all : empty;
	} catch {
		return empty;
	}
}

let draft = restore();
const listeners = new Set<() => void>();

export function changeNewProject(change: Partial<Draft>) {
	draft = { ...draft, ...change };
	localStorage.setItem(KEY, JSON.stringify(draft));
	for (const tell of listeners) tell();
}

/** Forgets what was said, and begins with something else. */
export const beginNewProject = (change: Partial<Draft> = {}) =>
	changeNewProject({ ...empty, ...change });

export const useNewProject = () =>
	React.useSyncExternalStore(
		(tell) => {
			listeners.add(tell);
			return () => listeners.delete(tell);
		},
		() => draft,
	);

// Projects that decide later how their 3D models are made. Everyone else is asked until there's an answer.

const LATER = "model-way-later";
const later = () => {
	try {
		return JSON.parse(localStorage.getItem(LATER) ?? "[]") as string[];
	} catch {
		return [];
	}
};
/** Answered a moment ago, before the app heard about it from the server. */
const answered = new Set<string>();
export const wayIsKnown = (projectId: string) => void answered.add(projectId);

export const isWayAnswered = (projectId: string) => answered.has(projectId);

/** Whether there's nothing to ask right now. */
export const isWaySettled = (projectId: string) =>
	isWayAnswered(projectId) || later().includes(projectId);
export const decideWayLater = (projectId: string) =>
	localStorage.setItem(
		LATER,
		JSON.stringify([...new Set([...later(), projectId])]),
	);
