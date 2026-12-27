import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { basename, join } from "node:path";
import {
	type MemoryDraft,
	type MemoryKind,
	type MemoryPage,
	type MemoryState,
	memoryKinds,
	type Project,
} from "@kubyx-studio/api/contract";
import type { AgentTool } from "../agents/agent";
import { Channel, throttle } from "../channel";
import { newId, type Store } from "../store";
import type { MemoryEngine } from "./engine";
import { linksOf } from "./links";
import { claudeNotes, type Note, notesFolder } from "./notes";
import { memoryTools, syncTools } from "./tools";

/** What's known about Claude's notes for one Project. */
type Saved = {
	/** Notes that were gone through, with how they were then. */
	done: Record<string, string>;
	/** An agent is going through them, or the user still has to look at what it suggests. */
	run: {
		threadId: string;
		notes: Record<string, string>;
		draft: MemoryDraft;
		bestPractices?: boolean;
	} | null;
};

type Hit = { path: string; title: string; snippet?: string };

const folders: Record<MemoryKind, string> = {
	rule: "rules",
	fact: "facts",
	plan: "plans",
};

const kindOf = (path: string) =>
	memoryKinds.find((kind) => path.startsWith(`${folders[kind]}/`));

export const toSlug = (title: string) =>
	title
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "")
		.slice(0, 60) || "memory";

/** The same folder keeps its memories, also when the Project is removed from the app and added again. */
export const keyOf = ({ path }: Pick<Project, "path">) =>
	`${toSlug(basename(path))}-${createHash("md5").update(path.toLowerCase()).digest("hex").slice(0, 8)}`;

const plain = (snippet: string) =>
	snippet
		.replace(/<\/?mark>/g, "")
		.replace(/&#39;/g, "'")
		.replace(/&quot;/g, '"')
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&amp;/g, "&");

/** Rules every agent reads before it starts. With more, the newest ones count. */
const MAX_RULES = 100;
const BATCH = 80;

/** What agents remember about each Project, shared by all of them. */
export class Memory {
	readonly #pages = new Map<string, MemoryPage[]>();
	readonly #saved = new Map<string, Saved>();
	readonly #loading = new Map<string, Promise<void>>();
	/** What memories say, until they change. */
	readonly #texts = new Map<string, string>();
	/** A memory was written or removed in the app. */
	onWritten: (project: Project) => void = () => {};
	readonly #channel = new Channel<null>();
	readonly #changed = throttle(() => this.#channel.send(null), 100);
	#install: { part: number; problem: string | null; isRunning: boolean } = {
		part: 0,
		problem: null,
		isRunning: false,
	};

	constructor(
		private readonly store: Store,
		private readonly engine: MemoryEngine,
		private readonly folderOf: (project: string) => string = notesFolder,
	) {}

	close() {
		this.engine.close();
	}

	get isOn() {
		return this.engine.isInstalled();
	}

	/** Somebody keeps memories in this Project's folder, maybe on another PC or in another copy of the app. */
	isUsedIn({ path }: Pick<Project, "path">) {
		const folder = join(path, ".kubyx-studio", "memories");
		return Object.values(folders).some((name) => {
			try {
				return readdirSync(join(folder, name)).some((file) =>
					file.endsWith(".md"),
				);
			} catch {
				return false;
			}
		});
	}

	// What the user sees

	async state(project: Project): Promise<MemoryState> {
		await this.ready(project).catch(() => {});
		const { done, run } = this.#savedOf(project);
		const notes = await this.#notes(project);
		const covered = run ? this.#covered(run) : new Set();
		return {
			isOn: this.isOn,
			install: this.#install.isRunning ? this.#install.part : null,
			problem: this.#install.problem,
			pages: this.#pages.get(keyOf(project)) ?? [],
			notes: {
				total: notes.length,
				fresh: notes.filter(({ name, sum }) => done[name] !== sum).length,
			},
			sync: run && {
				threadId: run.threadId,
				total: Object.keys(run.notes).length,
				covered: covered.size,
				kept: run.draft.memories.length,
				dropped: run.draft.dropped.length,
			},
		};
	}

	async *watch(project: Project, signal: AbortSignal) {
		const changes = this.#channel.listen(signal);
		let next = changes.next();
		yield await this.state(project);
		while (!(await next).done) {
			next = changes.next();
			yield await this.state(project);
		}
	}

	#settingUp: Promise<void> | undefined;

	/** Whoever asks while it's being set up waits for the same one. */
	setUp() {
		this.#settingUp ??= this.#setUp().finally(() => {
			this.#settingUp = undefined;
		});
		return this.#settingUp;
	}

	async #setUp() {
		if (this.isOn) return;
		this.#install = { part: 0, problem: null, isRunning: true };
		this.#changed.request();
		try {
			await this.engine.install((part) => {
				this.#install.part = part;
				this.#changed.request();
			});
		} catch (error) {
			this.#install.problem =
				error instanceof Error ? error.message : String(error);
			throw error;
		} finally {
			this.#install.isRunning = false;
			this.#changed.request();
		}
	}

	// Loading

	/** Makes sure this Project's memories are known. */
	ready(project: Project): Promise<void> {
		const key = keyOf(project);
		let loading = this.#loading.get(key);
		if (!loading) {
			loading = this.#load(project).catch((error) => {
				this.#loading.delete(key);
				throw error;
			});
			this.#loading.set(key, loading);
		}
		return loading;
	}

	async #load(project: Project) {
		const key = keyOf(project);
		const saved = await this.store.value<Saved>(`memory:${key}`);
		if (saved && !this.#saved.has(key)) this.#saved.set(key, saved);
		if (!this.isOn) {
			// Once it's set up, there's more to load.
			this.#loading.delete(key);
			return;
		}
		await this.#refresh(project);
	}

	async #refresh(project: Project) {
		const key = keyOf(project);
		const found = await this.engine.pages(key);
		this.#pages.set(
			key,
			found
				.flatMap(({ path, title, updated_at }) => {
					const kind = kindOf(path);
					return kind
						? [{ path, title, kind, updatedAt: Date.parse(updated_at) }]
						: [];
				})
				.sort((a, b) => a.title.localeCompare(b.title)),
		);
		this.#changed.request();
	}

	#savedOf(project: Project): Saved {
		return this.#saved.get(keyOf(project)) ?? { done: {}, run: null };
	}

	async #save(project: Project, saved: Saved) {
		const key = keyOf(project);
		this.#saved.set(key, saved);
		await this.store.saveValue(`memory:${key}`, saved);
		this.#changed.request();
	}

	// Reading and writing

	async search(project: Project, query: string, limit = 8) {
		await this.ready(project);
		// The engine doesn't know a Project before its first memory.
		if (!this.#pages.get(keyOf(project))?.length) return [];
		const { hits } = await this.engine.call<{ hits: Hit[] }>("memory_query", {
			project: keyOf(project),
			query,
			limit,
		});
		return hits.flatMap(({ path, title, snippet = "" }) =>
			kindOf(path) ? [{ path, title, snippet: plain(snippet) }] : [],
		);
	}

	async read(project: Project, path: string) {
		const { title, body } = await this.engine.call<{
			title: string;
			body: string;
		}>("memory_read_page", { project: keyOf(project), path });
		return { path, title, text: body, kind: kindOf(path) ?? "fact" };
	}

	/** Writes one memory, a new one without a `path`. Gives back where it is, and others that say nearly the same. */
	async write(
		project: Project,
		memory: { path?: string; title: string; kind: MemoryKind; text: string },
	) {
		await this.ready(project);
		const { path: before, title, kind, text } = memory;
		const path =
			before && kindOf(before) === kind
				? before
				: this.#freePath(project, kind, title);
		const { similar_existing_pages: similar = [] } = await this.engine.call<{
			similar_existing_pages?: { path: string; title: string }[];
		}>("memory_write_page", {
			project: keyOf(project),
			...toPage({ path, title, kind, text }),
		});
		this.#texts.delete(`${keyOf(project)}/${path}`);
		if (before && before !== path) await this.#delete(project, before);
		await this.#refresh(project);
		this.onWritten(project);
		return { path, similar };
	}

	/** What the app itself writes down, always at the same place. Without the engine, there's nothing to do. */
	async keep(
		project: Project,
		memory: { path: string; title: string; text: string },
	) {
		if (!(await this.isReady(project))) return;
		await this.put(project, memory);
		await this.#refresh(project);
		this.onWritten(project);
	}

	async forget(project: Project, path: string) {
		await this.#delete(project, path);
		await this.#refresh(project);
		this.onWritten(project);
	}

	// The Project's folder

	/** Whether its memories are known. Before the engine is set up, they aren't. */
	async isReady(project: Project) {
		if (!this.isOn) return false;
		await this.ready(project);
		return this.#pages.has(keyOf(project));
	}

	/** Every memory with its text. */
	async all(project: Project) {
		const found: { path: string; title: string; text: string }[] = [];
		for (const { path, title } of this.#pages.get(keyOf(project)) ?? []) {
			const key = `${keyOf(project)}/${path}`;
			const text =
				this.#texts.get(key) ?? (await this.read(project, path)).text;
			this.#texts.set(key, text);
			found.push({ path, title, text });
		}
		return found;
	}

	/** Which of them are about the same things. */
	async links(project: Project) {
		await this.ready(project);
		return linksOf(await this.all(project));
	}

	/** Writes one exactly where it was for someone else. */
	async put(
		project: Project,
		memory: { path: string; title: string; text: string },
	) {
		const kind = kindOf(memory.path);
		if (!kind) throw new Error(`${memory.path} isn't a memory.`);
		await this.engine.call("memory_write_page", {
			project: keyOf(project),
			...toPage({ ...memory, kind }),
		});
		this.#texts.set(`${keyOf(project)}/${memory.path}`, memory.text);
	}

	/** Removes one that someone else removed. */
	async take(project: Project, path: string) {
		if (!this.#pages.get(keyOf(project))?.some((page) => page.path === path)) {
			return;
		}
		await this.#delete(project, path);
	}

	reload(project: Project) {
		return this.#refresh(project);
	}

	#delete(project: Project, path: string) {
		this.#texts.delete(`${keyOf(project)}/${path}`);
		return this.engine.call("memory_delete_page", {
			project: keyOf(project),
			path,
		});
	}

	#freePath(
		project: Project,
		kind: MemoryKind,
		title: string,
		taken = new Set<string>(),
	) {
		const known = new Set(
			(this.#pages.get(keyOf(project)) ?? []).map(({ path }) => path),
		);
		const start = `${folders[kind]}/${toSlug(title)}`;
		let path = `${start}.md`;
		for (let count = 2; known.has(path) || taken.has(path); count++) {
			path = `${start}-${count}.md`;
		}
		return path;
	}

	// Agents

	/** What an agent hears about the memory before it starts, or undefined without one. */
	forAgent(project: Project) {
		if (!this.isOn) return undefined;
		const pages = this.#pages.get(keyOf(project)) ?? [];
		const rules = pages
			.filter(({ kind }) => kind === "rule")
			.sort((a, b) => b.updatedAt - a.updatedAt);
		return {
			rules: rules.slice(0, MAX_RULES).map(({ title }) => title),
			moreRules: Math.max(0, rules.length - MAX_RULES),
			others: pages.length - rules.length,
		};
	}

	toolsFor(project: Project, threadId: string): AgentTool[] {
		if (!this.isOn) return [];
		const { run } = this.#savedOf(project);
		const host = {
			search: (query: string, limit: number) =>
				this.search(project, query, limit),
			read: (path: string) => this.read(project, path),
			write: (memory: Parameters<Memory["write"]>[1]) =>
				this.write(project, memory),
			forget: (path: string) => this.forget(project, path),
		};
		if (run?.threadId !== threadId) return memoryTools(host);
		return [
			...syncTools({
				notes: () => this.#notesOf(project, run.notes),
				pages: () => this.#pages.get(keyOf(project)) ?? [],
				propose: (draft) => this.#propose(project, threadId, draft),
				bestPractices: run.bestPractices ?? false,
			}),
			// It only suggests, and the user decides what's saved. Before the first import there's nothing to search either.
			...(this.#pages.get(keyOf(project))?.length
				? memoryTools(host).filter(({ name }) => name !== "memory_save")
				: []),
		];
	}

	/** The Thread whose suggestions the user has to look at, or that still makes them. */
	syncThread(project: Project) {
		return this.#savedOf(project).run?.threadId;
	}

	/** Every note is in a suggestion, or left out. */
	isComplete(project: Project, threadId: string) {
		const { run } = this.#savedOf(project);
		return (
			run?.threadId === threadId &&
			this.#covered(run).size === Object.keys(run.notes).length
		);
	}

	isSyncing(project: Project, threadId: string) {
		return this.#savedOf(project).run?.threadId === threadId;
	}

	// Claude's own notes

	#notes(project: Project) {
		return claudeNotes(this.folderOf(project.path));
	}

	/** How many notes Claude has that nobody went through yet. */
	async freshNotes(project: Project) {
		await this.ready(project).catch(() => {});
		const { done } = this.#savedOf(project);
		const notes = await this.#notes(project);
		return notes.filter(({ name, sum }) => done[name] !== sum);
	}

	async #notesOf(project: Project, wanted: Record<string, string>) {
		const notes = await this.#notes(project);
		const { run } = this.#savedOf(project);
		const covered = run ? this.#covered(run) : new Set();
		return notes
			.filter(({ name }) => name in wanted)
			.map((note): Note & { isCovered: boolean } => ({
				...note,
				isCovered: covered.has(note.name),
			}));
	}

	/** An agent starts to go through the notes. What an earlier one suggested is given up. */
	async beginSync(
		project: Project,
		threadId: string,
		notes: Note[],
		bestPractices = false,
	) {
		const { done } = this.#savedOf(project);
		await this.#save(project, {
			done,
			run: {
				threadId,
				notes: Object.fromEntries(notes.map(({ name, sum }) => [name, sum])),
				draft: { memories: [], dropped: [] },
				bestPractices,
			},
		});
	}

	#covered({ notes, draft }: NonNullable<Saved["run"]>) {
		const names = [
			...draft.memories.flatMap(({ from }) => from),
			...draft.dropped.map(({ from }) => from),
		];
		return new Set(names.filter((name) => name in notes));
	}

	async #propose(
		project: Project,
		threadId: string,
		suggestion: {
			memories: Omit<MemoryDraft["memories"][number], "id">[];
			dropped: MemoryDraft["dropped"];
			/** Titles of earlier suggestions it takes back. */
			remove?: string[];
		},
	) {
		const { done, run } = this.#savedOf(project);
		if (run?.threadId !== threadId) {
			throw new Error("The user already decided about these notes.");
		}
		const names = [
			...suggestion.memories.flatMap(({ from }) => from),
			...suggestion.dropped.map(({ from }) => from),
		];
		const unknown = names.filter((name) => !(name in run.notes));
		if (unknown.length > 0) {
			throw new Error(
				`There are no notes called ${unknown.slice(0, 10).join(", ")}. Nothing was added. Use the names exactly as memory_notes gives them.`,
			);
		}
		const earlier = new Set(run.draft.memories.map(({ title }) => title));
		const missing = (suggestion.remove ?? []).filter(
			(title) => !earlier.has(title),
		);
		if (missing.length > 0) {
			throw new Error(
				`You didn't suggest ${missing.map((title) => `“${title}”`).join(", ")}. Nothing was changed.`,
			);
		}
		const titles = new Set([
			...suggestion.memories.map(({ title }) => title),
			...(suggestion.remove ?? []),
		]);
		const used = new Set(suggestion.memories.flatMap(({ from }) => from));
		const dropped = new Set(suggestion.dropped.map(({ from }) => from));
		const next = {
			...run,
			draft: {
				// The same title again means a better version of it.
				memories: [
					...run.draft.memories.filter(({ title }) => !titles.has(title)),
					...suggestion.memories.map((memory) => ({ ...memory, id: newId() })),
				],
				dropped: [
					...run.draft.dropped.filter(
						({ from }) => !used.has(from) && !dropped.has(from),
					),
					...suggestion.dropped,
				],
			},
		};
		await this.#save(project, { done, run: next });
		const covered = this.#covered(next);
		return Object.keys(run.notes).filter((name) => !covered.has(name));
	}

	draft(project: Project): MemoryDraft {
		return this.#savedOf(project).run?.draft ?? { memories: [], dropped: [] };
	}

	/** Saves what the user agreed with. Notes in `restored` are kept word for word. */
	async accept(
		project: Project,
		{ without, restored }: { without: string[]; restored: string[] },
	) {
		await this.ready(project);
		const { done, run } = this.#savedOf(project);
		if (!run) return;
		const originals = (await this.#notes(project)).filter(({ name }) =>
			restored.includes(name),
		);
		const wanted = [
			...run.draft.memories.filter(({ id }) => !without.includes(id)),
			...originals.map(({ name, about, text }) => ({
				page: null,
				title: about || name.replaceAll("-", " "),
				kind: "fact" as const,
				text,
			})),
		];
		const known = new Set(
			(this.#pages.get(keyOf(project)) ?? []).map(({ path }) => path),
		);
		const taken = new Set<string>();
		const fresh: ReturnType<typeof toPage>[] = [];
		for (const { page, title, kind, text } of wanted) {
			if (page && known.has(page)) {
				await this.write(project, { path: page, title, kind, text });
				continue;
			}
			const path = this.#freePath(project, kind, title, taken);
			taken.add(path);
			fresh.push(toPage({ path, title, kind, text }));
		}
		const [first, ...rest] = fresh;
		// The first one also creates the place where the others go.
		if (first) {
			await this.engine.call("memory_write_page", {
				project: keyOf(project),
				...first,
			});
		}
		for (let start = 0; start < rest.length; start += BATCH) {
			await this.engine.call("memory_write_pages_batch", {
				project: keyOf(project),
				pages: rest
					.slice(start, start + BATCH)
					.map((page) => ({ ...page, create_only: true })),
			});
		}
		await this.#save(project, { done: { ...done, ...run.notes }, run: null });
		await this.#refresh(project);
		this.onWritten(project);
	}

	/** The notes stay new, so the user can start over later. */
	async discard(project: Project) {
		const { done } = this.#savedOf(project);
		await this.#save(project, { done, run: null });
	}
}

const toPage = ({
	path,
	title,
	kind,
	text,
}: {
	path: string;
	title: string;
	kind: MemoryKind;
	text: string;
}) => ({
	path,
	title,
	body: text,
	kind,
	// This kind never fades by itself.
	tier: "semantic",
});
