import { beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	type AgentMessage,
	type AgentOptions,
	type AgentSession,
	type AgentTool,
	instructionsFor,
} from "../agents/agent";
import type { Store } from "../store";
import type { MemoryEngine } from "./engine";
import { keyOf, Memory, toSlug } from "./memory";
import { notesFolder, toNote } from "./notes";
import { rewrite, type Text } from "./rewrite";

type Page = { path: string; title: string; body: string };

/** Stands in for ai-memory, and searches by simple words. */
class FakeEngine implements MemoryEngine {
	isOn = true;
	readonly stored = new Map<string, Page>();
	isInstalled = () => this.isOn;
	install = async () => {
		this.isOn = true;
	};
	close() {}
	pages = async () =>
		[...this.stored.values()].map(({ path, title }) => ({
			path,
			title,
			updated_at: "2026-12-24T19:03:03Z",
		}));
	async call<Result>(tool: string, input: Record<string, unknown>) {
		const page = input as unknown as Page & { pages: Page[]; query: string };
		const answer = () => {
			switch (tool) {
				case "memory_write_page":
					this.stored.set(page.path, page);
					return {};
				case "memory_write_pages_batch":
					for (const one of page.pages) this.stored.set(one.path, one);
					return {};
				case "memory_delete_page":
					this.stored.delete(page.path);
					return {};
				case "memory_read_page":
					return this.stored.get(page.path);
				default:
					return {
						hits: [...this.stored.values()]
							.filter(({ body }) => body.includes(page.query))
							.map(({ path, title }) => ({
								path,
								title,
								snippet: "it&#39;s <mark>here</mark>",
							})),
					};
			}
		};
		return answer() as Result;
	}
}

const project = {
	id: "p",
	name: "Pets",
	path: "C:\\www\\my-pets",
	openedAt: 0,
};
let engine: FakeEngine;
let memory: Memory;
let folder: string;
let values: Map<string, unknown>;

const open = () =>
	new Memory(
		{
			value: async (key: string) => values.get(key),
			saveValue: async (key: string, value: unknown) =>
				void values.set(key, structuredClone(value)),
		} as unknown as Store,
		engine,
		() => folder,
	);
const note = (name: string, text: string, about = `About ${name}`) =>
	writeFileSync(
		join(folder, `${name}.md`),
		`---\nname: ${name}\ndescription: "${about}"\n---\n\n${text}\n`,
	);
const use = async (tools: AgentTool[], name: string, input: object) => {
	const tool = tools.find((candidate) => candidate.name === name);
	if (!tool) throw new Error(`no ${name}`);
	return String(await tool.run(input as never));
};

beforeEach(() => {
	engine = new FakeEngine();
	values = new Map();
	if (folder) rmSync(folder, { recursive: true, force: true });
	folder = mkdtempSync(join(tmpdir(), "kubyx-notes-"));
	memory = open();
});

test("Claude's notes are found and read", () => {
	expect(notesFolder("C:\\Users\\me\\www\\treasure-tide", "C:\\home")).toBe(
		join("C:\\home", "projects", "C--Users-me-www-treasure-tide", "memory"),
	);
	const { about, text } = toNote(
		"a",
		'---\nname: a\ndescription: "Never: publish"\n---\n\nThe user said so.\n',
	);
	expect({ about, text }).toEqual({
		about: "Never: publish",
		text: "The user said so.",
	});
	expect(toNote("b", "Only text").text).toBe("Only text");
	expect(toSlug("Só publique às 9h!")).toBe("so-publique-as-9h");
	// Adding the same folder again finds the same memories.
	expect(keyOf(project)).toBe(keyOf({ path: "c:\\WWW\\my-pets" }));
});

test("an agent saves, corrects, finds and removes a memory", async () => {
	const tools = memory.toolsFor(project, "t");
	const save = (input: object) => use(tools, "memory_save", input);
	engine.call = async () => {
		throw new Error("The engine shouldn't be asked yet.");
	};
	expect(await use(tools, "memory_search", { query: "shop" })).toContain(
		"No memory about this",
	);
	engine.call = FakeEngine.prototype.call;
	await save({ title: "Never publish", kind: "rule", text: "Only the user." });
	await save({ title: "Never publish", kind: "rule", text: "A second one." });
	expect([...engine.stored.keys()]).toEqual([
		"rules/never-publish.md",
		"rules/never-publish-2.md",
	]);
	const found = await use(tools, "memory_search", { query: "Only the user" });
	expect(found).toContain("## Never publish");
	expect(found).toContain("Only the user.");
	// As another kind it moves, and leaves nothing behind.
	await save({
		title: "Publishing",
		kind: "fact",
		text: "Alt+P",
		path: "rules/never-publish.md",
	});
	await save({
		title: "Never publish",
		kind: "rule",
		text: "",
		path: "rules/never-publish-2.md",
	});
	expect([...engine.stored.keys()]).toEqual(["facts/publishing.md"]);
	expect(await use(tools, "memory_search", { query: "nothing" })).toContain(
		"No memory about this",
	);
	expect((await memory.search(project, "Alt"))[0]?.snippet).toBe("it's here");
});

test("memories in the Project's folder are noticed before the engine is set up", async () => {
	const path = mkdtempSync(join(tmpdir(), "kubyx-shared-"));
	expect(memory.isUsedIn({ path })).toBe(false);
	const folder = join(path, ".kubyx-studio", "memories", "rules");
	mkdirSync(folder, { recursive: true });
	expect(memory.isUsedIn({ path })).toBe(false);
	writeFileSync(join(folder, "never-publish.md"), "x");
	expect(memory.isUsedIn({ path })).toBe(true);
	rmSync(path, { recursive: true, force: true });
});

test("agents hear the rules before they start", async () => {
	await memory.write(project, {
		title: "Never publish",
		kind: "rule",
		text: "x",
	});
	await memory.write(project, { title: "Shops", kind: "fact", text: "x" });
	const heard = memory.forAgent(project);
	expect(heard).toEqual({
		rules: ["Never publish"],
		moreRules: 0,
		others: 1,
	});
	expect(instructionsFor({ tools: [], memory: heard })).toContain(
		"  - Never publish",
	);
	engine.isOn = false;
	expect(memory.forAgent(project)).toBeUndefined();
	expect(memory.toolsFor(project, "t")).toEqual([]);
});

test("nothing from Claude's notes is saved before the user agrees", async () => {
	note("publish", "Only the user publishes.");
	note("publish-again", "Said it twice.");
	note("old-plan", "Round 1.");
	note("shop", "The shop is red.");
	writeFileSync(join(folder, "MEMORY.md"), "- the index");
	const notes = await memory.freshNotes(project);
	expect(notes).toHaveLength(4);
	await memory.beginSync(project, "sync", notes);
	const tools = memory.toolsFor(project, "sync");
	expect(tools.map(({ name }) => name)).toEqual([
		"memory_notes",
		"memory_propose",
	]);
	expect(memory.toolsFor(project, "other").map(({ name }) => name)).toContain(
		"memory_save",
	);
	expect(await use(tools, "memory_notes", {})).toContain("# 4 notes");
	expect(await use(tools, "memory_notes", { names: ["shop"] })).toContain(
		"The shop is red.",
	);
	const propose = (input: object) => use(tools, "memory_propose", input);
	const rule = {
		title: "Only the user publishes",
		kind: "rule",
		text: "They said it twice.",
		from: ["publish", "publish-again"],
	};
	expect(
		propose({ memories: [{ ...rule, from: ["publish", "typo"] }] }),
	).rejects.toThrow("typo");
	expect(await propose({ memories: [rule] })).toContain("2 notes are left");
	// The app was closed in between.
	memory = open();
	await memory.ready(project);
	const again = memory.toolsFor(project, "sync");
	expect(
		await use(again, "memory_propose", {
			memories: [
				{ ...rule, text: "Better." },
				{
					title: "The shop is red",
					kind: "fact",
					text: "Red.",
					from: ["shop"],
				},
			],
			dropped: [{ from: "old-plan", reason: "Finished." }],
		}),
	).toContain("last one");
	expect(engine.stored.size).toBe(0);
	expect(memory.isComplete(project, "sync")).toBe(true);
	expect(memory.isComplete(project, "other")).toBe(false);
	const draft = memory.draft(project);
	expect(draft.memories.map(({ text }) => text)).toEqual(["Better.", "Red."]);
	await memory.accept(project, {
		without: [draft.memories[1]?.id ?? ""],
		restored: ["old-plan"],
	});
	expect([...engine.stored.values()].map(({ body }) => body)).toEqual([
		"Better.",
		"Round 1.",
	]);
	// Only what changed since then comes up again.
	expect(await memory.freshNotes(project)).toEqual([]);
	note("shop", "The shop is blue now.");
	expect((await memory.freshNotes(project)).map(({ name }) => name)).toEqual([
		"shop",
	]);
	expect((await memory.state(project)).sync).toBeNull();
});

test("an agent rewrites a memory the way the user asks, without saving it", async () => {
	let options: AgentOptions | undefined;
	let heard = "";
	let isClosed = false;
	const provider = {
		open: (given: AgentOptions) => {
			options = given;
			return {
				send: ({ parts }: AgentMessage) => {
					heard = parts[0]?.type === "text" ? parts[0].text : "";
				},
				answer: () => {},
				close: () => {
					isClosed = true;
				},
			} as unknown as AgentSession;
		},
	};
	const ask = (signal?: AbortSignal) =>
		rewrite(provider, {
			memory: { title: "Shops are red", kind: "rule", text: "Since May." },
			wish: "Make it blue",
			folder: "C:/game",
			model: "sonnet",
			effort: "medium",
			fast: false,
			tools: [],
			signal,
		});
	const changed = { title: "Shops are blue", kind: "rule", text: "Since May." };
	const work = ask();
	expect(heard).toContain("Since May.");
	expect(heard).toEndWith("Make it blue");
	expect(options?.accessMode).toBe("ask");
	await use(options?.tools ?? [], "memory_rewrite", changed);
	expect(await work).toEqual(changed as Text);
	await new Promise((resolve) => setTimeout(resolve, 5));
	expect(isClosed).toBe(true);
	const failing = ask();
	options?.onEvent({ type: "end", end: { type: "limit", resetsAt: null } });
	expect(failing).rejects.toThrow("usage limit");
	const stopping = new AbortController();
	const stopped = ask(stopping.signal);
	stopping.abort();
	expect(stopped).rejects.toThrow("Stopped");
	expect(engine.stored.size).toBe(0);
});

test("the agent only gets the best practices when the user wants them, and can take suggestions back", async () => {
	note("shop", "The shop is red.");
	note("door", "Doors creak.");
	const notes = await memory.freshNotes(project);
	await memory.beginSync(project, "plain", notes);
	expect(
		await use(memory.toolsFor(project, "plain"), "memory_notes", {}),
	).not.toContain("newest models");
	await memory.beginSync(project, "best", notes, true);
	const tools = memory.toolsFor(project, "best");
	expect(await use(tools, "memory_notes", {})).toContain("newest models");
	const one = (title: string, from: string[]) => ({
		title,
		kind: "fact",
		text: "x",
		from,
	});
	const propose = (input: object) => use(tools, "memory_propose", input);
	expect(
		await propose({
			memories: [one("Shops", ["shop"]), one("Doors", ["door"])],
		}),
	).toContain("once more");
	expect(propose({ memories: [], remove: ["Door"] })).rejects.toThrow("“Door”");
	await propose({
		memories: [one("How the game looks and sounds", ["shop", "door"])],
		remove: ["Shops", "Doors"],
	});
	expect(memory.draft(project).memories.map(({ title }) => title)).toEqual([
		"How the game looks and sounds",
	]);
	// Taking one back also gives its note back.
	expect(
		await propose({ memories: [], remove: ["How the game looks and sounds"] }),
	).toContain("2 notes are left");
});

test("suggestions the user discards leave the notes for another time", async () => {
	note("shop", "The shop is red.");
	await memory.beginSync(project, "sync", await memory.freshNotes(project));
	expect((await memory.state(project)).sync).toMatchObject({
		total: 1,
		covered: 0,
	});
	await memory.discard(project);
	expect(await memory.freshNotes(project)).toHaveLength(1);
	expect(engine.stored.size).toBe(0);
});

test("what the app writes down itself stays one rule, however often it changes", async () => {
	const path = "rules/how-3d-models-are-made.md";
	await memory.keep(project, { path, title: "In Blender", text: "a" });
	await memory.keep(project, { path, title: "With code", text: "b" });
	expect(memory.forAgent(project)?.rules).toEqual(["With code"]);
	expect((await memory.read(project, path)).text).toBe("b");
});
