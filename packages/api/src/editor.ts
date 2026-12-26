import { z } from "zod";
import type { Provider } from "./contract";

// What the code editor and the server say to each other.

export type GitMark =
	"added" | "deleted" | "modified" | "renamed" | "untracked";

export type FileList = {
	/** The Project's folder, as a full path. */
	root: string;
	/** Folders first, by name, the way a file tree shows them. */
	paths: string[];
	/** Not in Git, such as node_modules. Folders end in "/", and what's in them comes when they're opened. */
	ignored: string[];
	changes: { path: string; status: GitMark }[];
};

export type OpenedFile = { path: string; full: string } & (
	| {
			kind: "text";
			text: string;
			/** Tells whether somebody else wrote it since. */
			version: string;
			size: number;
			/** It's larger than the editor takes, so it's only the beginning, and can't be saved. */
			isCut: boolean;
	  }
	/** `url` has the whole picture in it. */
	| { kind: "image"; url: string; size: number }
	| { kind: "other"; size: number }
	| { kind: "missing" }
);

/** `conflict` when the file isn't the one that was opened anymore. */
export type SavedFile =
	{ kind: "saved"; version: string } | { kind: "conflict" };

export type FoundLine = {
	line: number;
	text: string;
	/** Where in the line it is. */
	from: number;
	to: number;
};
export type FoundIn = { path: string; lines: FoundLine[] };

export type Problem = {
	/** Counted from 0, in characters of the whole text. */
	from: number;
	to: number;
	severity: "error" | "warning" | "info";
	message: string;
	/** Which rule it is, such as "unused_variable". */
	code?: string;
	source: string;
};

export const editorTools = [
	"luau-lsp",
	"stylua",
	"selene",
	"typescript",
	"json",
	"python",
	"ruff",
] as const;
export type EditorTool = (typeof editorTools)[number];

export type EditorToolState = {
	id: EditorTool;
	name: string;
	about: string;
	/** What it takes from the PC, about. */
	cost: string;
	/** `server` runs along while its files are open. The others run for a moment. */
	kind: "server" | "formatter" | "linter";
	/** Where it was found: in the Project's own tools, on the PC, or what the app loaded. */
	from: "project" | "pc" | "app" | null;
	version: string | null;
	isOn: boolean;
};

/** What changed on disk. `isTree` when files came or went. */
export type FileChanges = { paths: string[]; isTree: boolean };

/** Someone who wrote these lines: an agent in one of the Threads, or whoever made the commit. */
export type LineChange =
	| { kind: "commit"; hash: string; author: string; at: number; title: string }
	| {
			kind: "thread";
			threadId: string;
			title: string;
			provider: Provider;
			at: number;
	  };

/** An agent writes a file right now, or just did. */
export type AgentEdit = {
	projectId: string;
	threadId: string;
	path: string;
	/** Where the first change is, once that's known. */
	line?: number;
	isDone: boolean;
};

/** One line that Studio said. `trace` says how an error came about. */
export type OutputLine = {
	text: string;
	level: "info" | "warning" | "error" | "trace";
	/** The file of the script it's about. */
	source?: { path: string; line: number };
};

export type StudioOutput = {
	/** Null while no Studio has a place of the Project open. */
	studio: { name: string; isPlaying: boolean } | null;
	lines: OutputLine[];
};

export const editorSettings = z.object({
	fontSize: z.number().min(9).max(24),
	tabSize: z.number().int().min(1).max(8),
	wrap: z.boolean(),
	lineNumbers: z.boolean(),
	guides: z.boolean(),
	whitespace: z.boolean(),
	closeBrackets: z.boolean(),
	stickyFolders: z.boolean(),
	/** Folders with nothing but another folder in them share one row. */
	flatFolders: z.boolean(),
	showIgnored: z.boolean(),
	/** Names of folders or files, wherever they are, or paths. `*` stands for anything. */
	hidden: z.array(z.string().trim().min(1).max(200)).max(200),
	coloredIcons: z.boolean(),
	formatOnSave: z.boolean(),
	/** Saves when you go somewhere else, or a moment after you stop typing. */
	autoSave: z.enum(["off", "leave", "pause"]),
	lint: z.boolean(),
	/** The types of things that don't say their own, right in the code. */
	typeHints: z.boolean(),
	/** How every Markdown file opens. */
	markdown: z.enum(["edit", "split", "preview"]),
	previewWidth: z.enum(["comfortable", "wide", "full"]),
	/** Language servers sleep after this many minutes without typing. */
	sleepAfter: z.number().min(1).max(60),
	/** Tools that are switched off or on by the user. The others are on once they're there. */
	tools: z.partialRecord(z.enum(editorTools), z.boolean()),
});
export type EditorSettings = z.infer<typeof editorSettings>;

export const defaultEditorSettings: EditorSettings = {
	fontSize: 13,
	tabSize: 4,
	wrap: false,
	lineNumbers: true,
	guides: true,
	whitespace: false,
	closeBrackets: true,
	stickyFolders: true,
	flatFolders: true,
	showIgnored: false,
	hidden: [".agents", ".claude", ".codex", ".cursor", ".vscode"],
	coloredIcons: true,
	formatOnSave: false,
	autoSave: "off",
	lint: true,
	typeHints: true,
	markdown: "edit",
	previewWidth: "wide",
	sleepAfter: 5,
	tools: {},
};

/** Finds the paths that are hidden, or null when none are. */
export function hiddenIn(hidden: string[]): RegExp | null {
	if (hidden.length === 0) return null;
	const all = hidden.map((one) => {
		const plain = one.replaceAll("\\", "/").replace(/^\/+|\/+$/g, "");
		const pattern = plain
			.replace(/[.+?^${}()|[\]\\]/g, String.raw`\$&`)
			.replaceAll("*", "[^/]*");
		return plain.includes("/") ? `^${pattern}` : `(?:^|/)${pattern}`;
	});
	return new RegExp(`(?:${all.join("|")})(?:/|$)`, "i");
}

const id = z.uuid();
const path = z.string().min(1).max(2000);
/** More than this is only read, never written. */
export const MAX_TEXT = 20_000_000;
const text = z.string().max(MAX_TEXT + 1);

export const editorInputs = {
	project: z.object({ id }),
	file: z.object({ id, path }),
	write: z.object({
		id,
		path,
		text,
		/** The one it was opened with. Without it, whatever is there is replaced. */
		version: z.string().optional(),
	}),
	/** A folder ends in "/". */
	create: z.object({ id, path }),
	move: z.object({ id, from: path, to: path }),
	search: z.object({
		id,
		text: z.string().min(1).max(500),
		matchCase: z.boolean(),
		wholeWord: z.boolean(),
		regex: z.boolean(),
		/** Only in files like this, such as "*.luau". */
		files: z.string().max(300),
	}),
	code: z.object({ id, path, text }),
	/** With what's in the editor, because that may not be saved yet. */
	history: z.object({
		id,
		path,
		text,
		from: z.number().int().min(1),
		to: z.number().int().min(1),
	}),
	place: z.object({ id, path, line: z.number().int().min(1) }),
	said: z.object({ id, text: z.string().max(4000) }),
	tool: z.object({ id, tool: z.enum(editorTools) }),
	settings: editorSettings.partial(),
};
export type SearchInput = z.infer<typeof editorInputs.search>;
export type HistoryInput = z.infer<typeof editorInputs.history>;

/** The server's side of the code editor. */
export type Editor = {
	files(id: string): Promise<FileList>;
	/** What's in one folder. For the ones that aren't in the list. */
	folder(id: string, path: string): Promise<string[]>;
	read(id: string, path: string): Promise<OpenedFile>;
	/** How it was at the last commit, or null when it wasn't there. */
	original(id: string, path: string): Promise<string | null>;
	write(
		id: string,
		path: string,
		text: string,
		version?: string,
	): Promise<SavedFile>;
	create(id: string, path: string): Promise<void>;
	move(id: string, from: string, to: string): Promise<void>;
	/** Into the recycle bin. */
	remove(id: string, path: string): Promise<void>;
	search(input: SearchInput): Promise<{ files: FoundIn[]; isCut: boolean }>;
	/** Null when nothing formats this kind of file. */
	format(id: string, path: string, text: string): Promise<string | null>;
	lint(id: string, path: string, text: string): Promise<Problem[]>;
	tools(id: string): Promise<EditorToolState[]>;
	install(id: string, tool: EditorTool): Promise<void>;
	settings(): Promise<EditorSettings>;
	change(settings: Partial<EditorSettings>): Promise<EditorSettings>;
	watch(id: string, signal: AbortSignal): AsyncIterable<FileChanges>;
	/** Who wrote these lines, the newest first. */
	history(input: HistoryInput): Promise<LineChange[]>;
	/** What agents write in the Project, while they do. */
	edits(id: string, signal: AbortSignal): AsyncIterable<AgentEdit>;
	/** What Studio says, with every change. */
	output(id: string, signal: AbortSignal): AsyncIterable<StudioOutput>;
	/** Shows the script in the open Studio, at this line. */
	openInStudio(id: string, path: string, line: number): Promise<void>;
	/** The file behind "ServerScriptService.Shop:12", or null. */
	sourceOf(
		id: string,
		text: string,
	): Promise<{ path: string; line: number } | null>;
};
