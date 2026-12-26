import { startCompletion } from "@codemirror/autocomplete";
import { type Diagnostic, setDiagnostics } from "@codemirror/lint";
import { diff, unifiedMergeView } from "@codemirror/merge";
import { EditorState, type Extension, Prec, Text } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { toCodeMention } from "@kubyx-studio/api/contract";
import {
	type AgentEdit,
	defaultEditorSettings,
	type EditorSettings,
	type FileChanges,
	type FileList,
	hiddenIn,
	type OpenedFile,
	type Problem,
} from "@kubyx-studio/api/editor";
import { notify } from "@kubyx-studio/ui/components/sonner";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import type { OpenFile } from "@/lib/open-file";
import { type FileLanguage, languageOf } from "./languages";
import {
	type Half,
	type Note,
	type Place,
	type Remembered,
	recall,
	recallDraft,
	remember,
	rememberDraft,
	type SideView,
	type Tab,
} from "./memory";
import { notesField, noteTools, type PlacedNote, placeNotes } from "./notes";
import { formatHere } from "./prettier";
import { LanguageServers } from "./servers";
import { always, BIG, lightUp, parts, settingsFor } from "./setup";

type TextFile = Extract<OpenedFile, { kind: "text" }>;

/** `conflict`: somebody else wrote it too. `gone`: it isn't on the disk anymore. */
export type Issue = "conflict" | "gone";

/** One open file. */
export type Doc = {
	path: string;
	file: OpenedFile;
	language: FileLanguage;
	/** As it is on the disk, as far as the editor knows. */
	saved: Text;
	version: string;
	/** Everything the editor knows about it while it isn't in front. */
	state: EditorState | null;
	isDirty: boolean;
	isSaving?: boolean;
	issue?: Issue;
	/** What somebody else wrote meanwhile. */
	theirs?: TextFile;
	/** Shows what changed since the last commit, or against what somebody else wrote. */
	comparesTo?: "commit" | "theirs";
	problems: { server: Problem[]; lint: Problem[] };
};

export type Status = {
	line: number;
	column: number;
	selected: number;
};

export type Snapshot = Remembered & {
	list: FileList | null;
	docs: ReadonlyMap<string, Doc>;
	/** Files that are on their way. */
	loading: ReadonlySet<string>;
	status: Status;
	settings: EditorSettings;
	/** Tells which language server runs. */
	serverRevision: number;
	/** Somewhere to go once the search or the tree is there. */
	searchFor: string | null;
};

const MOST_RECENT = 60;
const LINT_AFTER = 500;
const KEEP_AFTER = 700;
const PAUSE = 1000;
/** Someone who typed a moment ago is still busy there. */
const TYPING = 4000;
const MOST_PROBLEMS = 25;
const MOST_PLACES = 400;
const halves = ["left", "right"] as const;

const isOutside = (path: string) => /^([A-Za-z]:|\/)/.test(path);
export const isMarkdown = (path: string) => /\.(md|mdx|markdown)$/i.test(path);
export const nameOf = (path: string) =>
	path.replace(/\/$/, "").split("/").at(-1) ?? path;

/** The editor of one Project. It lives on while the window is closed, so nothing that's written gets lost. */
export class EditorSession {
	#state: Snapshot;
	readonly #listeners = new Set<() => void>();
	readonly #views: Partial<Record<Half, EditorView>> = {};
	/** Which file each of them shows. */
	readonly #in: Record<Half, string | null> = { left: null, right: null };
	#typedAt = 0;
	#watching: { unsubscribe: () => void } | null = null;
	#keeping: ReturnType<typeof setTimeout> | undefined;
	#linting: ReturnType<typeof setTimeout> | undefined;
	#pausing: ReturnType<typeof setTimeout> | undefined;
	#lintRun = 0;
	/** Also what the user hides. */
	#all: FileList | null = null;
	/** Somebody asked for suggestions while the language server was still asleep. */
	#isWaiting = false;
	readonly servers: LanguageServers;
	/** Sends something to an agent. The window knows how. */
	onAsk: ((text: string) => void) | null = null;

	constructor(readonly projectId: string) {
		this.#state = {
			...recall(projectId),
			list: null,
			docs: new Map(),
			loading: new Set(),
			status: { line: 1, column: 1, selected: 0 },
			settings: defaultEditorSettings,
			serverRevision: 0,
			searchFor: null,
		};
		this.servers = new LanguageServers({
			projectId,
			show: async (full) => {
				await this.open(this.#toPath(full));
				return this.view;
			},
			onProblems: (full, problems) => {
				const doc = this.#state.docs.get(this.#toPath(full));
				if (!doc) return;
				this.#patch(doc.path, {
					problems: { ...doc.problems, server: problems },
				});
				this.#showProblems(doc.path);
			},
			onChange: () => {
				this.#set({ serverRevision: this.#state.serverRevision + 1 });
				this.#configureServer();
				this.#completeNow();
			},
			sleepAfter: () => this.#state.settings.sleepAfter,
		});
	}

	// What's drawn

	readonly subscribe = (listener: () => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};
	readonly snapshot = () => this.#state;

	#set(change: Partial<Snapshot>) {
		this.#state = { ...this.#state, ...change };
		for (const listener of this.#listeners) listener();
	}

	#patch(path: string, change: Partial<Doc>) {
		const doc = this.#state.docs.get(path);
		if (!doc) return;
		const docs = new Map(this.#state.docs);
		docs.set(path, { ...doc, ...change });
		this.#set({ docs });
	}

	/** Saves tabs and places a moment later, because they change with every scroll. */
	#keep() {
		clearTimeout(this.#keeping);
		this.#keeping = setTimeout(() => this.#keepNow(), KEEP_AFTER);
	}

	#keepNow() {
		clearTimeout(this.#keeping);
		this.#notePlace("left");
		this.#notePlace("right");
		this.#syncNotes();
		const { docs, ...state } = this.#state;
		remember(this.projectId, {
			tabs: state.tabs,
			active: state.active,
			expanded: state.expanded,
			side: state.side,
			recent: state.recent,
			split: state.split,
			notes: state.notes,
			places: state.places,
			isFollowing: state.isFollowing,
			isOutputOpen: state.isOutputOpen,
		});
		for (const doc of docs.values()) {
			if (doc.file.kind !== "text") continue;
			rememberDraft(
				this.projectId,
				doc.path,
				doc.isDirty
					? { text: this.#docOf(doc).toString(), version: doc.version }
					: null,
			);
		}
	}

	// Where things are shown. Everything below is about the half the user works in, unless it says which one.

	get #half(): Half {
		return this.#state.split?.focus ?? "left";
	}
	get #view() {
		return this.#views[this.#half] ?? null;
	}
	get #shown() {
		return this.#in[this.#half];
	}
	get view() {
		return this.#view;
	}

	/** The file of one half. */
	pathIn(half: Half) {
		const { active, split } = this.#state;
		return half === this.#half ? active : (split?.other ?? null);
	}

	#halfWith(path: string): Half | null {
		if (this.#in.left === path && this.#views.left) return "left";
		return this.#in.right === path && this.#views.right ? "right" : null;
	}

	/** The view a file is in, or null while it's only a tab. */
	viewOf(path: string) {
		const half = this.#halfWith(path);
		return half ? (this.#views[half] ?? null) : null;
	}

	get active() {
		const { active, docs } = this.#state;
		return active === null ? undefined : docs.get(active);
	}

	#docOf(doc: Doc) {
		return this.viewOf(doc.path)?.state.doc ?? doc.state?.doc ?? doc.saved;
	}

	textOf(path: string) {
		const doc = this.#state.docs.get(path);
		return doc ? this.#docOf(doc).toString() : "";
	}

	/** In the Project, or as a full path outside of it. */
	#toPath(full: string) {
		const root = this.#state.list?.root;
		return root && full.toLowerCase().startsWith(`${root.toLowerCase()}/`)
			? full.slice(root.length + 1)
			: full;
	}

	// The window opens and closes

	async start() {
		this.#watching ??= api.editor.watch.subscribe(
			{ id: this.projectId },
			{ onData: (changes) => void this.#onDisk(changes) },
		);
		const [settings] = await Promise.all([
			api.editor.settings.query().catch(() => defaultEditorSettings),
			this.reload(),
		]);
		this.#set({ settings });
		this.#showList();
		this.#configure();
		// Only the one in front. The others load when they're looked at.
		for (const half of halves) {
			const path = this.pathIn(half);
			if (path) await this.#load(path);
			this.#show(half);
		}
		// What was open may have changed while nobody listened.
		void this.#onDisk({
			paths: [...this.#state.docs.keys()],
			isTree: false,
		});
	}

	stop() {
		this.#leave();
		this.#keepNow();
		this.#watching?.unsubscribe();
		this.#watching = null;
		this.servers.stop();
	}

	attach(parent: HTMLElement, half: Half) {
		this.#views[half] = new EditorView({ parent });
		this.#in[half] = null;
		this.#show(half);
	}

	detach(half: Half) {
		this.#putAway(half);
		this.#views[half]?.destroy();
		delete this.#views[half];
	}

	// Two files beside each other. A file is never in both, so what's written always has one place.

	/** The user works in the other one now. */
	focusHalf(half: Half) {
		const { split, active } = this.#state;
		if (!split || split.focus === half) return;
		this.#notePlace();
		this.#set({
			active: split.other,
			split: { ...split, focus: half, other: active },
		});
		this.#arrive();
		this.#keep();
	}

	/** Opens the second half, with a file of its choice or the next tab. */
	async openBeside(path?: string) {
		const { split, active, tabs, recent } = this.#state;
		if (path && path === active) return;
		if (!split) {
			const isTab = (one: string) => tabs.some((tab) => tab.path === one);
			const next =
				path ?? recent.find((one) => one !== active && isTab(one)) ?? null;
			this.#set({
				active: null,
				split: { focus: "right", other: active, share: 0.5 },
			});
			if (next) await this.open(next);
			this.#keep();
			return;
		}
		if (!path) return;
		this.focusHalf(split.focus === "left" ? "right" : "left");
		await this.open(path);
	}

	/** Back to one file: the one the user works in, or the other when that's empty. */
	closeSplit(half?: Half) {
		const { split } = this.#state;
		if (!split) return;
		if (half === split.focus) {
			this.focusHalf(half === "left" ? "right" : "left");
		}
		this.#putAway("left");
		this.#putAway("right");
		const { active, split: now } = this.#state;
		this.#set({ active: active ?? now?.other ?? null, split: null });
		this.#show("left");
		this.#keep();
	}

	setShare(share: number) {
		const { split } = this.#state;
		if (!split) return;
		this.#set({
			split: { ...split, share: Math.min(0.8, Math.max(0.2, share)) },
		});
		this.#keep();
	}

	readonly onBlur = () => this.#leave();

	/** Going somewhere else saves, when the user wants that. */
	#leave() {
		if (this.#state.settings.autoSave !== "leave") return;
		for (const { path, isDirty, issue } of this.#state.docs.values()) {
			if (isDirty && !issue) void this.save(path, { isQuiet: true });
		}
	}

	async reload() {
		const list = await api.editor.files
			.query({ id: this.projectId })
			.catch(() => null);
		if (!list) return;
		this.#all = list;
		this.#showList();
	}

	/** Everything but what the user hides. */
	#showList() {
		if (!this.#all) return;
		const { paths, ignored, changes, root } = this.#all;
		const hidden = hiddenIn(this.#state.settings.hidden);
		const isShown = (path: string) => !hidden?.test(path);
		this.#set({
			list: {
				root,
				paths: hidden ? paths.filter(isShown) : paths,
				ignored: hidden ? ignored.filter(isShown) : ignored,
				changes: hidden ? changes.filter(({ path }) => isShown(path)) : changes,
			},
		});
	}

	// Tabs

	/** With one click it's only a look. Otherwise it stays. */
	async open(
		path: string,
		{
			from,
			to,
			isTemporary = false,
			isFollowed = false,
		}: {
			from?: number;
			to?: number;
			isTemporary?: boolean;
			/** An agent went there, and not the user. */
			isFollowed?: boolean;
		} = {},
	) {
		const known = this.#state.tabs.find((tab) => tab.path === path);
		if (!known) {
			const doc = await this.#load(path);
			if (!doc) return;
			// An agent's name for it may only be the end of its path.
			if (doc.path !== path) {
				await this.open(doc.path, { from, to, isTemporary, isFollowed });
				return;
			}
			// Something else opened it while it loaded.
			if (this.#state.tabs.some((tab) => tab.path === path)) {
				await this.open(path, { from, to, isTemporary, isFollowed });
				return;
			}
			const { tabs, active, docs } = this.#state;
			const next: Tab = { path, isTemporary };
			const old = tabs.findIndex(
				(tab) =>
					tab.isTemporary &&
					!docs.get(tab.path)?.isDirty &&
					tab.path !== this.#state.split?.other,
			);
			const beside = tabs.findIndex((tab) => tab.path === active) + 1;
			this.#set({
				tabs:
					isTemporary && old >= 0
						? tabs.with(old, next)
						: tabs.toSpliced(beside || tabs.length, 0, next),
			});
		} else if (!isTemporary && known.isTemporary) this.pin(path);
		await this.select(path, isFollowed);
		if (from) this.goTo(from, to);
	}

	pin(path: string) {
		this.#set({
			tabs: this.#state.tabs.map((tab) =>
				tab.path === path ? { ...tab, isTemporary: false } : tab,
			),
		});
		this.#keep();
	}

	async select(path: string, isFollowed = false) {
		// Whoever looks around by themselves doesn't want to be taken somewhere else.
		if (!isFollowed && path !== this.#state.active) this.setFollowing(false);
		const { split } = this.#state;
		if (split?.other === path) {
			this.focusHalf(split.focus === "left" ? "right" : "left");
			this.view?.focus();
			return;
		}
		if (this.#state.active !== path) {
			this.#leave();
			this.#notePlace();
		}
		this.#set({
			active: path,
			recent: [path, ...this.#state.recent.filter((one) => one !== path)].slice(
				0,
				MOST_RECENT,
			),
		});
		await this.#load(path);
		// The user may have gone on already.
		if (this.#state.active === path) this.#show();
		this.#keep();
	}

	/** The next tab, or the one before. */
	step(by: number) {
		const { tabs, active } = this.#state;
		const at = tabs.findIndex((tab) => tab.path === active);
		const next = tabs[(at + by + tabs.length) % tabs.length];
		if (next) void this.select(next.path);
	}

	/** Without asking. The window asks before it throws something away. */
	close(...paths: string[]) {
		const gone = new Set(paths);
		const { tabs, active, docs } = this.#state;
		const at = tabs.findIndex((tab) => tab.path === active);
		for (const half of halves) {
			const path = this.#in[half];
			if (path && gone.has(path)) this.#putAway(half);
		}
		const { split } = this.#state;
		const left = tabs.filter((tab) => !gone.has(tab.path));
		const kept = new Map(docs);
		for (const path of gone) {
			kept.delete(path);
			rememberDraft(this.projectId, path, null);
		}
		this.#set({ tabs: left, docs: kept });
		if (split?.other && gone.has(split.other)) {
			this.#set({ split: { ...split, other: null } });
			if (active && !gone.has(active)) this.closeSplit();
		}
		if (active && gone.has(active)) {
			const other = this.#state.split?.other;
			const isFree = (tab: Tab) => tab.path !== other;
			const next =
				tabs.slice(at + 1).find((tab) => !gone.has(tab.path) && isFree(tab)) ??
				left.findLast(isFree);
			if (next) void this.select(next.path, true);
			else if (other) {
				this.#set({ active: null });
				this.closeSplit();
			} else {
				if (this.#state.split) this.closeSplit();
				this.#set({ active: null });
				this.servers.want(null);
			}
		}
		this.#keep();
	}

	moveTab(path: string, to: number) {
		const { tabs } = this.#state;
		const tab = tabs.find((one) => one.path === path);
		if (!tab) return;
		this.#set({
			tabs: tabs.filter((one) => one !== tab).toSpliced(to, 0, tab),
		});
		this.#keep();
	}

	setSide(side: Partial<Remembered["side"]>) {
		this.#set({ side: { ...this.#state.side, ...side } });
		this.#keep();
	}

	showSide(view: SideView, searchFor: string | null = null) {
		this.#set({ searchFor });
		this.setSide({ isOpen: true, view });
	}

	setExpanded(expanded: string[]) {
		this.#set({ expanded });
		this.#keep();
	}

	// One file

	async #load(path: string): Promise<Doc | null> {
		const known = this.#state.docs.get(path);
		if (known) return known;
		this.#set({ loading: new Set(this.#state.loading).add(path) });
		const file = await attempt(
			api.editor.read.query({ id: this.projectId, path }),
		);
		const loading = new Set(this.#state.loading);
		loading.delete(path);
		this.#set({ loading });
		if (!file) return null;
		const again = this.#state.docs.get(file.path);
		if (again) return again;
		const isText = file.kind === "text";
		const saved = Text.of((isText ? file.text : "").split("\n"));
		const doc: Doc = {
			path: file.path,
			file: isText ? { ...file, text: "" } : file,
			language: languageOf(file.path),
			saved,
			version: isText ? file.version : "",
			state: null,
			isDirty: false,
			problems: { server: [], lint: [] },
		};
		const draft = isText && recallDraft(this.projectId, file.path);
		if (draft && draft.text !== file.text) {
			doc.state = this.#stateOf(Text.of(draft.text.split("\n")));
			doc.isDirty = true;
			if (draft.version !== file.version) {
				doc.issue = "conflict";
				doc.theirs = file;
				doc.version = draft.version;
			}
		}
		const docs = new Map(this.#state.docs);
		docs.set(file.path, doc);
		this.#set({ docs });
		return doc;
	}

	#stateOf(doc: Text) {
		return EditorState.create({ doc, extensions: this.#extensions(doc) });
	}

	#extensions(doc: Text): Extension {
		return [
			parts.settings.of(settingsFor(this.#state.settings, doc)),
			always,
			parts.language.of([]),
			parts.server.of([]),
			parts.changes.of([]),
			parts.access.of([]),
			noteTools(this.#noteActions),
			Prec.high(
				keymap.of([{ key: "Ctrl-Space", run: () => this.#complete() }]),
			),
			EditorView.updateListener.of((update) => {
				if (update.view !== this.#view) {
					if (!update.focusChanged || !update.view.hasFocus) return;
					const half = update.view === this.#views.left ? "left" : "right";
					// The view is still busy with this update.
					queueMicrotask(() => this.focusHalf(half));
					return;
				}
				if (update.docChanged) this.#onWrite();
				if (update.transactions.some((one) => one.isUserEvent("input"))) {
					this.#typedAt = Date.now();
				}
				if (update.docChanged || update.selectionSet) this.#noteStatus();
				if (update.docChanged || update.selectionSet || update.focusChanged) {
					this.servers.touch();
				}
			}),
			EditorView.domEventHandlers({
				scroll: () => this.#keep(),
			}),
		];
	}

	/** Takes the file out of the view, with its history and all. */
	#putAway(half: Half = this.#half) {
		const view = this.#views[half];
		const path = this.#in[half];
		if (!view || path === null) return;
		this.#notePlace(half);
		this.#syncNotes();
		this.#in[half] = null;
		this.#patch(path, { state: view.state });
	}

	/** Puts the file of a half into its view. */
	#show(half: Half = this.#half) {
		const view = this.#views[half];
		const path = this.pathIn(half);
		if (!view || (path !== null && this.#in[half] === path)) return;
		this.#putAway(half);
		// It may only have changed sides.
		const before = path && this.#halfWith(path);
		if (before) this.#putAway(before);
		const doc = path === null ? undefined : this.#state.docs.get(path);
		if (doc?.file.kind !== "text") {
			view.setState(EditorState.create());
			if (half === this.#half) this.servers.want(null);
			return;
		}
		view.setState(doc.state ?? this.#stateOf(doc.saved));
		this.#in[half] = doc.path;
		this.#configure();
		this.#placeNotes(doc.path);
		this.#goBack(view, this.#state.places[doc.path]);
		void this.#loadLanguage(doc);
		if (doc.comparesTo) void this.compare(doc.path, doc.comparesTo);
		this.#showProblems(doc.path);
		if (half === this.#half) this.#arrive();
		else this.#configureServer();
	}

	/** Another file is in front of the user. */
	#arrive() {
		const doc = this.active;
		this.#noteStatus();
		this.#lintSoon(0);
		if (doc?.file.kind !== "text") {
			this.servers.want(null);
			return;
		}
		const { tool } = doc.language;
		const isOn = tool && this.#state.settings.tools[tool] !== false;
		this.servers.want(
			isOn && doc.saved.length <= BIG && !isOutside(doc.path) ? tool : null,
		);
		this.#configureServer();
	}

	#goBack(view: EditorView, place: Place | undefined) {
		if (!place) return;
		const { top, anchor, head } = place;
		const { length, lines } = view.state.doc;
		const line = view.state.doc.line(Math.min(lines, Math.max(1, top)));
		view.dispatch({
			selection: {
				anchor: Math.min(length, anchor),
				head: Math.min(length, head),
			},
			effects: EditorView.scrollIntoView(line.from, { y: "start", yMargin: 0 }),
		});
	}

	#notePlace(half: Half = this.#half) {
		const view = this.#views[half];
		const path = this.#in[half];
		// Once it's off the page, it's always at the top.
		if (!view?.dom.isConnected || path === null) return;
		// So it is behind a preview.
		if (view.scrollDOM.clientHeight === 0) return;
		const block = view.lineBlockAtHeight(
			// Two more, or rounding would find the line above.
			Math.max(0, view.scrollDOM.scrollTop - view.documentPadding.top + 2),
		);
		const { anchor, head } = view.state.selection.main;
		this.#putPlace(path, {
			top: view.state.doc.lineAt(block.from).number,
			anchor,
			head,
		});
	}

	#putPlace(path: string, place: Partial<Place>) {
		const { [path]: before, ...others } = this.#state.places;
		const all = Object.entries(others);
		// Nothing drawn depends on it, so nobody is told.
		this.#state = {
			...this.#state,
			places: {
				...Object.fromEntries(all.slice(-MOST_PLACES)),
				[path]: { ...(before ?? { top: 1, anchor: 0, head: 0 }), ...place },
			},
		};
	}

	/** How far down the preview of a file is. */
	previewOf(path: string) {
		return this.#state.places[path]?.preview ?? 0;
	}
	notePreview(path: string, preview: number) {
		this.#putPlace(path, { preview });
		this.#keep();
	}

	/** The text comes out from behind a preview. */
	reveal(half: Half) {
		const view = this.#views[half];
		const path = this.#in[half];
		if (view && path !== null) this.#goBack(view, this.#state.places[path]);
	}

	async #loadLanguage({ path, language }: Doc) {
		const support = await language.load().catch(() => null);
		if (!support) return;
		this.viewOf(path)?.dispatch({
			effects: parts.language.reconfigure(support),
		});
	}

	/** Settings may have changed while a file was away. */
	#configure() {
		for (const half of halves) {
			const view = this.#views[half];
			const path = this.#in[half];
			if (!view || path === null) continue;
			const doc = this.#state.docs.get(path);
			const isCut = doc?.file.kind === "text" && doc.file.isCut;
			view.dispatch({
				effects: [
					parts.settings.reconfigure(
						settingsFor(this.#state.settings, view.state.doc),
					),
					parts.access.reconfigure(isCut ? EditorState.readOnly.of(true) : []),
				],
			});
		}
	}

	#configureServer() {
		for (const half of halves) {
			const view = this.#views[half];
			const path = this.#in[half];
			const doc = path === null ? undefined : this.#state.docs.get(path);
			if (!view || doc?.file.kind !== "text") continue;
			const { tool, id } = doc.language;
			const isOn =
				tool &&
				this.#state.settings.tools[tool] !== false &&
				doc.saved.length <= BIG &&
				!isOutside(doc.path);
			const next = isOn
				? this.servers.extensionFor(tool, doc.file.full, id)
				: [];
			// Setting it up again would open the file a second time.
			const before = parts.server.get(view.state);
			const has = Array.isArray(before) ? before.length > 0 : Boolean(before);
			const will = Array.isArray(next) ? next.length > 0 : Boolean(next);
			if (has !== will) {
				view.dispatch({ effects: parts.server.reconfigure(next) });
			}
		}
	}

	// Following an agent

	setFollowing(isFollowing: boolean) {
		if (this.#state.isFollowing === isFollowing) return;
		this.#set({ isFollowing });
		this.#keep();
	}

	/** Goes where an agent writes. The cursor stays, and whoever types isn't interrupted. */
	async follow({ path, line, isDone }: AgentEdit) {
		if (isOutside(path) || Date.now() - this.#typedAt < TYPING) return;
		// A new file isn't there before it's written.
		const isThere = this.#all?.paths.includes(path);
		if (!isThere && !isDone) return;
		await this.open(path, { isTemporary: true, isFollowed: true });
		if (!line) return;
		if (isDone) await this.#look(path);
		const view = this.viewOf(path);
		if (!view || !this.#state.isFollowing) return;
		const { doc } = view.state;
		const { from } = doc.line(Math.min(doc.lines, line));
		view.dispatch({
			effects: EditorView.scrollIntoView(from, { y: "center" }),
		});
	}

	setOutputOpen(isOutputOpen: boolean) {
		this.#set({ isOutputOpen });
		this.#keep();
	}

	// Comments

	readonly #noteActions = {
		begin: (view: EditorView, line: number) => {
			const { doc, selection } = view.state;
			const { from, to } = selection.main;
			const clicked = doc.line(line);
			// On selected lines, it's about all of them.
			const isInside =
				!selection.main.empty && from <= clicked.to && to >= clicked.from;
			const first = isInside ? doc.lineAt(from) : clicked;
			const last = isInside ? doc.lineAt(to) : clicked;
			const end = isInside && last.from === to && to > from ? to - 1 : last.to;
			this.#changeNotes(view, (notes) => [
				// Only one is written at a time. An empty one goes.
				...notes.flatMap((note) =>
					note.text ? { ...note, isOpen: false } : [],
				),
				{
					id: crypto.randomUUID(),
					from: first.from,
					to: Math.max(first.from, end),
					text: "",
					isOpen: true,
				},
			]);
		},
		write: (view: EditorView, id: string, text: string) => {
			this.#changeNotes(view, (notes) =>
				notes.flatMap((note) =>
					note.id !== id ? note : text ? { ...note, text, isOpen: false } : [],
				),
			);
			view.focus();
		},
		edit: (view: EditorView, id: string) =>
			this.#changeNotes(view, (notes) =>
				notes.map((note) => ({ ...note, isOpen: note.id === id })),
			),
		remove: (view: EditorView, id: string) =>
			this.#changeNotes(view, (notes) =>
				notes.filter((note) => note.id !== id),
			),
	};

	/** Begins a comment on the selected lines, or the one with the cursor. */
	comment() {
		const view = this.#view;
		if (!view || this.active?.file.kind !== "text") return;
		const { doc, selection } = view.state;
		this.#noteActions.begin(view, doc.lineAt(selection.main.from).number);
	}

	#changeNotes(
		view: EditorView,
		change: (notes: PlacedNote[]) => PlacedNote[],
	) {
		view.dispatch({
			effects: placeNotes.of(change(view.state.field(notesField))),
		});
		this.#syncNotes();
		this.#keep();
	}

	/** Puts the comments of a file where they belong. */
	#placeNotes(path: string) {
		const view = this.viewOf(path);
		if (!view) return;
		const { doc } = view.state;
		const lineAt = (number: number) =>
			doc.line(Math.min(doc.lines, Math.max(1, number)));
		view.dispatch({
			effects: placeNotes.of(
				this.#state.notes.flatMap(({ path: own, from, to, id, text }) =>
					own === path
						? {
								id,
								text,
								from: lineAt(from).from,
								to: lineAt(to).to,
								isOpen: false,
							}
						: [],
				),
			),
		});
	}

	/** Reads back which lines they're at now. */
	#syncNotes() {
		let notes = this.#state.notes;
		for (const half of halves) {
			const path = this.#in[half];
			const state = this.#views[half]?.state;
			const placed = state?.field(notesField, false);
			if (path === null || !state || !placed) continue;
			notes = [
				...notes.filter((note) => note.path !== path),
				...placed
					.filter(({ text }) => text)
					.map(({ id, text, from, to }) => ({
						id,
						path,
						text,
						from: state.doc.lineAt(from).number,
						to: state.doc.lineAt(to).number,
					})),
			];
		}
		notes = notes.toSorted(
			(a, b) => a.path.localeCompare(b.path) || a.from - b.from,
		);
		if (JSON.stringify(notes) !== JSON.stringify(this.#state.notes)) {
			this.#set({ notes });
		}
	}

	clearNotes() {
		this.#set({ notes: [] });
		for (const half of halves) {
			const path = this.#in[half];
			if (path) this.#placeNotes(path);
		}
		this.#keep();
	}

	/** Gives all of them away. Their files are saved first, because an agent reads what's on the disk. */
	async takeNotes(): Promise<Note[]> {
		this.#syncNotes();
		const { notes } = this.#state;
		for (const path of new Set(notes.map((note) => note.path))) {
			if (this.#state.docs.get(path)?.isDirty) await this.save(path);
		}
		this.clearNotes();
		return notes;
	}

	goTo(line: number, to = line) {
		const view = this.#view;
		if (!view) return;
		const { doc } = view.state;
		const start = doc.line(Math.min(doc.lines, Math.max(1, line)));
		const end = doc.line(Math.min(doc.lines, Math.max(1, to)));
		view.dispatch({
			selection: { anchor: start.from },
			effects: [
				EditorView.scrollIntoView(start.from, { y: "center" }),
				lightUp.of([{ from: start.from, to: end.to }]),
			],
		});
		view.focus();
	}

	select_(from: number, to: number) {
		this.#view?.dispatch({
			selection: { anchor: from, head: to },
			effects: EditorView.scrollIntoView(from, { y: "center" }),
		});
		this.#view?.focus();
	}

	/** Suggestions, also when nothing was typed yet. */
	#complete() {
		if (!this.#view) return false;
		this.servers.touch();
		const tool = this.active?.language.tool;
		const state = this.servers.state(tool);
		this.#isWaiting = state === "asleep" || state === "starting";
		return startCompletion(this.#view);
	}

	#completeNow() {
		const view = this.#view;
		if (!this.#isWaiting || !view) return;
		if (this.servers.state(this.active?.language.tool) !== "ready") return;
		this.#isWaiting = false;
		// The view is still being told about the server.
		setTimeout(() => view === this.#view && startCompletion(view), 50);
	}

	/** The file in front, and which lines of it are selected. */
	selection(): OpenFile | null {
		const path = this.#state.active;
		if (path === null) return null;
		const view = path === this.#shown ? this.#view : null;
		if (!view || view.state.selection.main.empty) return { path };
		const { doc, selection } = view.state;
		const { from, to } = selection.main;
		const last = doc.lineAt(to);
		return {
			path,
			from: doc.lineAt(from).number,
			// Up to the beginning of a line doesn't mean that line.
			to: last.from === to && to > from ? last.number - 1 : last.number,
		};
	}

	#noteStatus() {
		const state = this.#view?.state;
		if (!state) return;
		const { main, ranges } = state.selection;
		const line = state.doc.lineAt(main.head);
		this.#set({
			status: {
				line: line.number,
				column: main.head - line.from + 1,
				selected: ranges.reduce((sum, { from, to }) => sum + to - from, 0),
			},
		});
	}

	// Writing and saving

	#onWrite() {
		const doc = this.#shown && this.#state.docs.get(this.#shown);
		if (!doc || !this.#view) return;
		const isDirty = !this.#view.state.doc.eq(doc.saved);
		if (isDirty !== doc.isDirty) this.#patch(doc.path, { isDirty });
		const tab = this.#state.tabs.find(({ path }) => path === doc.path);
		if (isDirty && tab?.isTemporary) this.pin(doc.path);
		this.#keep();
		this.#lintSoon(LINT_AFTER);
		if (this.#state.settings.autoSave === "pause" && isDirty && !doc.issue) {
			clearTimeout(this.#pausing);
			this.#pausing = setTimeout(
				() => void this.save(doc.path, { isQuiet: true }),
				PAUSE,
			);
		}
	}

	/** Only touches what's different, so the cursor and the scroll stay where they are. */
	#replace(path: string, text: string, isLit: boolean) {
		const doc = this.#state.docs.get(path);
		if (!doc) return;
		const state =
			this.viewOf(path)?.state ?? doc.state ?? this.#stateOf(doc.saved);
		const before = state.doc.toString();
		if (before === text) return;
		const changes =
			before.length > BIG || text.length > BIG
				? [{ fromA: 0, toA: before.length, fromB: 0, toB: text.length }]
				: diff(before, text, { scanLimit: 500, timeout: 200 });
		const spec = {
			changes: changes.map(({ fromA, toA, fromB, toB }) => ({
				from: fromA,
				to: toA,
				insert: text.slice(fromB, toB),
			})),
			effects: isLit
				? lightUp.of(
						changes.map(({ fromB, toB }) => ({ from: fromB, to: toB })),
					)
				: [],
			userEvent: "input.replace",
		};
		const view = this.viewOf(path);
		if (view) view.dispatch(spec);
		else this.#patch(path, { state: state.update(spec).state });
	}

	async format(path: string, isQuiet = false) {
		const doc = this.#state.docs.get(path);
		if (doc?.file.kind !== "text") return;
		const text = this.textOf(path);
		try {
			const next =
				(await formatHere(path, text, this.#state.settings.tabSize)) ??
				(await api.editor.format.mutate({ id: this.projectId, path, text }));
			// It was written on meanwhile.
			if (this.textOf(path) !== text) return;
			if (next === null) {
				if (!isQuiet) {
					notify({
						title: `Nothing formats ${doc.language.name} yet`,
						description: "The editor’s settings show what can be added.",
					});
				}
				return;
			}
			this.#replace(path, next, false);
		} catch (error) {
			if (isQuiet) return;
			notify({
				kind: "error",
				title: "It can’t be formatted",
				description:
					error instanceof Error ? error.message.split("\n")[0] : undefined,
			});
		}
	}

	async save(
		path = this.#state.active,
		{ isQuiet = false, isForced = false } = {},
	) {
		const doc = path === null ? undefined : this.#state.docs.get(path);
		if (!path || doc?.file.kind !== "text" || doc.file.isCut) return false;
		if (doc.isSaving || (!doc.isDirty && !isForced && !doc.issue)) return true;
		if (doc.issue === "conflict" && !isForced) return false;
		this.#patch(path, { isSaving: true });
		if (this.#state.settings.formatOnSave && !isQuiet) {
			await this.format(path, true);
		}
		const text = this.textOf(path);
		const isNew = doc.issue === "gone" || isForced;
		const answer = await attempt(
			api.editor.write.mutate({
				id: this.projectId,
				path,
				text,
				...(!isNew && { version: doc.version }),
			}),
		);
		if (answer?.kind !== "saved") {
			this.#patch(path, { isSaving: false });
			if (answer?.kind === "conflict") await this.#look(path);
			return false;
		}
		const saved = Text.of(text.split("\n"));
		this.#patch(path, {
			isSaving: false,
			saved,
			version: answer.version,
			issue: undefined,
			theirs: undefined,
			...(doc.comparesTo === "theirs" && { comparesTo: undefined }),
			isDirty: this.textOf(path) !== text,
		});
		if (doc.comparesTo === "theirs") this.#stopComparing(path);
		this.#keep();
		return true;
	}

	async saveAll() {
		for (const { path, isDirty } of this.#state.docs.values()) {
			if (isDirty) await this.save(path);
		}
	}

	/** Agents write files too. What the user hasn't touched follows by itself. */
	async #onDisk({ paths, isTree }: FileChanges) {
		if (isTree) void this.reload();
		const changed = new Set(paths);
		for (const path of [...this.#state.docs.keys()]) {
			if (changed.has(path)) await this.#look(path);
		}
	}

	async #look(path: string) {
		const file = await api.editor.read
			.query({ id: this.projectId, path })
			.catch(() => null);
		const doc = this.#state.docs.get(path);
		if (!file || !doc || doc.isSaving) return;
		if (file.kind === "missing" || file.path !== path) {
			this.#patch(path, { issue: "gone" });
			return;
		}
		if (file.kind !== "text") {
			this.#patch(path, { file, issue: undefined });
			return;
		}
		if (file.version === doc.version && doc.issue !== "gone") return;
		const theirs = Text.of(file.text.split("\n"));
		// Only its date is new, or both wrote the same.
		if (theirs.eq(this.#docOf(doc))) {
			this.#patch(path, {
				saved: theirs,
				version: file.version,
				isDirty: false,
				issue: undefined,
				theirs: undefined,
			});
			return;
		}
		if (doc.isDirty) {
			this.#patch(path, { issue: "conflict", theirs: file });
			return;
		}
		this.#patch(path, {
			saved: theirs,
			version: file.version,
			issue: undefined,
		});
		this.#replace(path, file.text, true);
	}

	/** Ends a conflict: with what somebody else wrote, or with what's in the editor. */
	async settle(path: string, how: "theirs" | "mine") {
		const doc = this.#state.docs.get(path);
		if (!doc?.theirs) return;
		if (how === "mine") {
			await this.save(path, { isForced: true });
			return;
		}
		const { text, version } = doc.theirs;
		this.#stopComparing(path);
		this.#patch(path, {
			saved: Text.of(text.split("\n")),
			version,
			issue: undefined,
			theirs: undefined,
			comparesTo: undefined,
		});
		this.#replace(path, text, false);
		this.#patch(path, { isDirty: false });
		this.#keep();
	}

	/** Marks what's different, right in the text. Again turns it off. */
	async compare(path: string, to: Doc["comparesTo"] | null) {
		const doc = this.#state.docs.get(path);
		if (doc?.file.kind !== "text") return;
		if (!to) {
			this.#stopComparing(path);
			this.#patch(path, { comparesTo: undefined });
			return;
		}
		const original =
			to === "theirs"
				? doc.theirs?.text
				: await api.editor.original
						.query({ id: this.projectId, path })
						.catch(() => null);
		const view = this.viewOf(path);
		if (original === undefined || !view) return;
		this.#patch(path, { comparesTo: to });
		view.dispatch({
			effects: parts.changes.reconfigure(
				unifiedMergeView({
					original: original ?? "",
					mergeControls: false,
					gutter: true,
					highlightChanges: true,
					syntaxHighlightDeletions: true,
					collapseUnchanged: { margin: 4, minSize: 12 },
				}),
			),
		});
	}

	#stopComparing(path: string) {
		this.viewOf(path)?.dispatch({ effects: parts.changes.reconfigure([]) });
	}

	// Problems

	#lintSoon(after: number) {
		clearTimeout(this.#linting);
		this.#linting = setTimeout(() => void this.#lint(), after);
	}

	async #lint() {
		const doc = this.#shown && this.#state.docs.get(this.#shown);
		if (!doc || !this.#view || !this.#state.settings.lint) return;
		if (doc.saved.length > BIG || isOutside(doc.path)) return;
		if (!["luau", "python"].includes(doc.language.id)) return;
		this.#lintRun += 1;
		const run = this.#lintRun;
		const text = this.#view.state.doc;
		const lint = await api.editor.lint
			.mutate({
				id: this.projectId,
				path: doc.path,
				text: text.toString(),
			})
			.catch(() => null);
		const now = this.#state.docs.get(doc.path);
		if (!lint || !now || run !== this.#lintRun) return;
		if (this.#shown !== doc.path || !this.#view.state.doc.eq(text)) return;
		this.#patch(doc.path, { problems: { ...now.problems, lint } });
		this.#showProblems(doc.path);
	}

	#showProblems(path: string) {
		const view = this.viewOf(path);
		const doc = this.#state.docs.get(path);
		if (!view || !doc) return;
		const { length } = view.state.doc;
		const all = [...doc.problems.server, ...doc.problems.lint].map(
			({ from, to, severity, message, code, source }): Diagnostic => ({
				from: Math.min(from, length),
				to: Math.min(Math.max(from, to), length),
				severity,
				message,
				source: [source, code].filter(Boolean).join(" · "),
				actions: [
					{
						name: "Fix with an agent",
						apply: (own, at) =>
							this.fix(path, [
								{ line: own.state.doc.lineAt(at).number, message },
							]),
					},
				],
			}),
		);
		view.dispatch(setDiagnostics(view.state, all));
	}

	/** Asks an agent to repair something. */
	fix(path: string, problems: { line: number; message: string }[]) {
		const [first] = problems;
		if (!first) return;
		const plain = (message: string) => message.replace(/\s+/g, " ").trim();
		if (this.#state.docs.get(path)?.isDirty) void this.save(path);
		this.onAsk?.(
			problems.length === 1
				? `Fix this in ${toCodeMention({ path, from: first.line })}: ${plain(first.message)}`
				: `Fix these in ${toCodeMention({ path })}:\n\n${problems
						.map(({ line, message }) => `- Line ${line}: ${plain(message)}`)
						.join("\n")}`,
		);
	}

	/** Everything that's wrong in the file in front, the errors first. */
	fixAll() {
		const doc = this.active;
		const text = this.#view?.state.doc;
		if (!doc || !text) return;
		const all = [...doc.problems.server, ...doc.problems.lint];
		const errors = all.filter(({ severity }) => severity === "error");
		this.fix(
			doc.path,
			(errors.length > 0 ? errors : all)
				.slice(0, MOST_PROBLEMS)
				.map(({ from, message }) => ({
					line: text.lineAt(Math.min(from, text.length)).number,
					message,
				})),
		);
	}

	// Settings

	async change(change: Partial<EditorSettings>) {
		this.#set({ settings: { ...this.#state.settings, ...change } });
		if (change.hidden) this.#showList();
		this.#configure();
		await attempt(api.editor.change.mutate(change));
		if (change.tools) {
			for (const [tool, isOn] of Object.entries(change.tools)) {
				if (!isOn) this.servers.stop(tool as keyof EditorSettings["tools"]);
			}
			this.wake();
		}
		if (change.lint === false && this.#shown) {
			const doc = this.#state.docs.get(this.#shown);
			if (doc) {
				this.#patch(doc.path, { problems: { ...doc.problems, lint: [] } });
			}
			this.#showProblems(this.#shown);
		} else if (change.lint || change.tools) this.#lintSoon(0);
	}

	/** After a tool was added or switched on. */
	wake() {
		const doc = this.active;
		const tool = doc?.language.tool;
		if (doc?.file.kind === "text" && tool) {
			const isOn = this.#state.settings.tools[tool] !== false;
			this.servers.want(isOn ? tool : null);
		}
		this.servers.retry();
		this.#lintSoon(0);
	}

	/** Its tabs go too, except where something isn't saved. */
	deleted(path: string) {
		const isIn = (one: string) => one === path || one.startsWith(`${path}/`);
		const { tabs, docs } = this.#state;
		this.close(
			...tabs
				.map((tab) => tab.path)
				.filter((one) => isIn(one) && !docs.get(one)?.isDirty),
		);
	}

	/** The files themselves moved, so what's open goes with them. */
	renamed(from: string, to: string) {
		const isIn = (path: string) => path === from || path.startsWith(`${from}/`);
		const next = (path: string) => to + path.slice(from.length);
		this.#syncNotes();
		this.#set({
			notes: this.#state.notes.map((note) =>
				isIn(note.path) ? { ...note, path: next(note.path) } : note,
			),
		});
		const own = this.#state.tabs.filter(({ path }) => isIn(path));
		if (own.length === 0) return;
		const { active, docs } = this.#state;
		const written = own.map(({ path }) =>
			docs.get(path)?.isDirty ? this.textOf(path) : null,
		);
		this.close(...own.map(({ path }) => path));
		void (async () => {
			for (const [index, { path }] of own.entries()) {
				const text = written[index];
				await this.open(next(path));
				// What wasn't saved moves along.
				if (typeof text === "string") this.#replace(next(path), text, false);
			}
			if (active) await this.select(isIn(active) ? next(active) : active);
		})();
	}
}

const sessions = new Map<string, EditorSession>();
export function sessionOf(projectId: string) {
	const known = sessions.get(projectId);
	if (known) return known;
	const session = new EditorSession(projectId);
	sessions.set(projectId, session);
	return session;
}

/** Text that isn't saved, in any Project. */
export const unsaved = () =>
	[...sessions.values()].flatMap((session) =>
		[...session.snapshot().docs.values()].filter(({ isDirty }) => isDirty),
	);

export const useSession = (session: EditorSession) =>
	React.useSyncExternalStore(session.subscribe, session.snapshot);
