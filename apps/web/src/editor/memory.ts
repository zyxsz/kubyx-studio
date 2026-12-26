// What the editor remembers about a Project between two days: tabs, where you were in each, and what isn't saved yet.

export type Place = {
	/** The first line in view, and how far it's scrolled into it. */
	top: number;
	anchor: number;
	head: number;
	/** How far down its preview is, in pixels. */
	preview?: number;
};
export type Tab = {
	path: string;
	/** Opened with one click. The next one takes its place, unless it's changed or double-clicked. */
	isTemporary?: boolean;
};
/** Where a file is shown when there are two. */
export type Half = "left" | "right";
/** What the user wants an agent to do with some lines. */
export type Note = {
	id: string;
	path: string;
	from: number;
	to: number;
	text: string;
};
export type SideView = "files" | "search";

export type Remembered = {
	tabs: Tab[];
	active: string | null;
	/** Open folders in the tree. */
	expanded: string[];
	side: { isOpen: boolean; width: number; view: SideView };
	/** The newest first, for quick open. */
	recent: string[];
	/** Two files beside each other. `other` is the one that isn't `active`, and `share` is how wide the left one is. */
	split: { focus: Half; other: string | null; share: number } | null;
	notes: Note[];
	/** Where the user was in each file, also in those that are closed. The newest come last. */
	places: Record<string, Place>;
	isFollowing: boolean;
	isOutputOpen: boolean;
};

const fresh: Remembered = {
	tabs: [],
	active: null,
	expanded: [],
	side: { isOpen: true, width: 270, view: "files" },
	recent: [],
	split: null,
	notes: [],
	places: {},
	isFollowing: false,
	isOutputOpen: false,
};

const key = (project: string) => `kubyx.editor.${project}`;
const draftKey = (project: string, path: string) =>
	`${key(project)}.draft:${path}`;

const read = <Value>(name: string): Value | null => {
	try {
		return JSON.parse(localStorage.getItem(name) ?? "null") as Value | null;
	} catch {
		return null;
	}
};
const write = (name: string, value: unknown) => {
	try {
		localStorage.setItem(name, JSON.stringify(value));
	} catch {
		// It's full. Losing what was open is better than losing the editor.
	}
};

export const recall = (project: string): Remembered => ({
	...fresh,
	...read<Remembered>(key(project)),
});
export const remember = (project: string, state: Remembered) =>
	write(key(project), state);

/** Text that isn't saved, and which file it began with. */
export type Unsaved = { text: string; version: string };
/** Longer ones would fill all the room there is. */
const MOST = 400_000;

export const recallDraft = (project: string, path: string) =>
	read<Unsaved>(draftKey(project, path));
export function rememberDraft(
	project: string,
	path: string,
	draft: Unsaved | null,
) {
	const name = draftKey(project, path);
	if (!draft || draft.text.length > MOST) localStorage.removeItem(name);
	else write(name, draft);
}
