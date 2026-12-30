import { afterEach, beforeEach, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	isUnsent,
	type Model,
	type ThreadEvent,
} from "@kubyx-studio/api/contract";
import { createDb, prepareDb } from "@kubyx-studio/db";
import type {
	AgentMessage,
	AgentOptions,
	AgentProvider,
	SubagentEvent,
	TurnEnd,
} from "./agents/agent";
import { toAppAction, withAppResult } from "./agents/app-tools";
import { cleanSuggestion, cleanTitle } from "./agents/short-texts";
import { Attachments } from "./attachments";
import { DesignRoom } from "./designs/room";
import type { Memory } from "./memory/memory";
import { ModelRoom } from "./models/room";
import { Store } from "./store";
import { KubyxStudio, toTitle } from "./studio";

/** Stands in for Claude, and does only what a test tells it to. */
class FakeAgent {
	sent: AgentMessage[] = [];
	answers: string[] = [];
	isClosed = false;
	constructor(readonly options: AgentOptions) {
		options.onEvent({ type: "session", id: "session-1" });
	}
	send(message: AgentMessage) {
		this.sent.push(message);
	}
	/** Everything it was told, in words. */
	get heard() {
		return this.sent.map(({ parts }) =>
			parts.map((part) => (part.type === "text" ? part.text : "")).join(""),
		);
	}
	async stop() {
		this.end({ type: "stopped" });
	}
	/** What it was asked to do after summarizing. */
	afterShortening: (AgentMessage | undefined)[] = [];
	shorten(next?: AgentMessage) {
		this.afterShortening.push(next);
	}
	/** Messages it already read. */
	read = new Set<string>();
	async withdraw(id: string) {
		return !this.read.has(id);
	}
	reads(id: string) {
		this.read.add(id);
		this.options.onEvent({ type: "read", id });
	}
	/** How often it was told that no Delegate works anymore. */
	waitsEnded = 0;
	endWait() {
		this.waitsEnded += 1;
	}
	/** Uses one of the app's own tools. */
	async use(name: string, input: Record<string, unknown>) {
		const tool = this.options.tools.find(
			(candidate) => candidate.name === name,
		);
		if (!tool) throw new Error(`no ${name}`);
		return String(await tool.run(input));
	}
	talk(text: string) {
		this.options.onEvent({
			type: "item",
			final: true,
			item: {
				id: randomUUID(),
				kind: "agent",
				at: Date.now(),
				text,
				streaming: false,
			},
		});
	}
	answer(_id: string, answer: string) {
		this.answers.push(answer);
		this.options.onEvent({ type: "approval", approval: null });
	}
	async configure() {}
	close() {
		this.isClosed = true;
	}
	end(end: TurnEnd) {
		this.options.onEvent({ type: "end", end });
	}
	edit(id: string, added: number) {
		this.options.onEvent({
			type: "item",
			final: true,
			item: {
				id,
				kind: "step",
				at: Date.now(),
				endedAt: Date.now(),
				status: "done",
				action: {
					type: "edit",
					path: "a.luau",
					isNew: false,
					added,
					removed: 1,
				},
			},
		});
	}
}

let folder: string;
let databases: ReturnType<typeof createDb>[];
let agents: FakeAgent[];
/** Agents that only write a short text. */
let writers: FakeAgent[];
let hasWriter = false;
/** What Codex was asked to make pictures of. */
let drawn: string[] = [];
let forks: { sessionId: string; cut: { id: string } | null }[] = [];
let studio: KubyxStudio;
/** Each time the PC was told to stay awake, or that it may sleep again. */
let awake: boolean[] = [];

async function open(memory?: Memory, hasDesigns = false, hasModels = false) {
	const db = createDb({
		DATABASE_URL: `file:${join(folder, "test.db").replaceAll("\\", "/")}`,
	});
	databases.push(db);
	await prepareDb(db);
	return KubyxStudio.open(
		new Store(db),
		new Attachments(join(folder, "attachments")),
		{
			claude: fake([
				{
					id: "opus",
					provider: "claude",
					name: "Opus 5.6",
					efforts: ["low", "high", "max"],
					hasFast: false,
				},
			]),
			codex: {
				picture: async ({ prompt }) => {
					drawn.push(prompt);
					return { mediaType: "image/png", data: "iVBORw0KGgo=" };
				},
				...fake([
					{
						id: "gpt-6.3-astra",
						provider: "codex",
						name: "GPT-6.3 Astra",
						efforts: ["low", "medium", "high", "ultra"],
						hasFast: true,
					},
					...(hasWriter
						? [
								{
									id: "gpt-6-luna",
									provider: "codex" as const,
									name: "GPT-6 Luna",
									efforts: ["low" as const, "medium" as const],
									hasFast: true,
								},
							]
						: []),
				]),
			},
			gemini: fake([]),
		},
		folder,
		undefined,
		memory,
		undefined,
		(on) => void awake.push(on),
		hasDesigns
			? (host) => new DesignRoom({ ...host, dataFolder: folder, address: "" })
			: undefined,
		hasModels
			? (host) => new ModelRoom({ ...host, dataFolder: folder, address: "" })
			: undefined,
	);
}

function fake(models: Model[]): AgentProvider {
	return {
		open: (options) => {
			const agent = new FakeAgent(options);
			(options.isBare ? writers : agents).push(agent);
			return agent;
		},
		discover: async () => ({ signedIn: true, models, usage: null }),
		skills: async () => [],
		fork: async (_folder, sessionId, cut) => {
			forks.push({ sessionId, cut });
			return { sessionId: `fork-${forks.length}`, tokens: 1234 };
		},
	};
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

async function look<Value>(
	watch: (signal: AbortSignal) => AsyncIterable<Value>,
): Promise<Value> {
	for await (const value of watch(new AbortController().signal)) return value;
	throw new Error("nothing");
}
const thread = async (id: string) => {
	const found = (await look((signal) => studio.overview(signal))).threads.find(
		(candidate) => candidate.id === id,
	);
	if (!found) throw new Error("missing");
	return found;
};
const items = async (id: string) => {
	const event = await look<ThreadEvent>((signal) =>
		studio.watchThread(id, signal),
	);
	return event.type === "all" ? event.items : [];
};

async function start(text = "Build a lobby") {
	const project = await studio.openProject(folder);
	const { id } = await studio.startThread({
		projectId: project.id,
		text,
		images: [],
		model: "opus",
		effort: "high",
		fast: false,
		accessMode: "auto",
	});
	const agent = agents.at(-1);
	if (!agent) throw new Error("no agent");
	return { id, agent };
}
const say = (id: string, text: string, mode: "send" | "steer" | "queue") =>
	studio.send({ id, text, images: [], mode });

beforeEach(async () => {
	folder = mkdtempSync(join(tmpdir(), "kubyx-"));
	agents = [];
	awake = [];
	writers = [];
	hasWriter = false;
	drawn = [];
	databases = [];
	studio = await open();
});
afterEach(async () => {
	await studio.close();
	await settle();
	for (const db of databases) db.$client.close();
	try {
		rmSync(folder, { recursive: true, force: true });
	} catch {
		// Windows can hold on to a database file a little longer. It's in the temporary folder.
	}
});

test("the Thread that went through Claude's notes settles once every note is covered", async () => {
	let isComplete = false;
	let syncing = "";
	await studio.close();
	studio = await open({
		ready: async () => {},
		setUp: async () => {},
		isUsedIn: () => false,
		freshNotes: async () => [{ name: "shop", about: "", text: "", sum: "" }],
		beginSync: async (_: unknown, id: string) => {
			syncing = id;
		},
		isSyncing: (_: unknown, id: string) => id === syncing,
		isComplete: () => isComplete,
		syncThread: () => syncing,
		accept: async () => {},
		discard: async () => {},
		toolsFor: () => [],
		forAgent: () => undefined,
		close: () => {},
	} as unknown as Memory);
	const project = await studio.openProject(folder);
	const { threadId } = await studio.syncMemory(project.id, true);
	expect(agents.at(-1)?.options).toMatchObject({
		model: "opus",
		effort: "high",
	});
	agents.at(-1)?.end({ type: "done" });
	expect((await thread(threadId)).settledAt).toBeNull();
	await studio.send({ id: threadId, text: "Go on", images: [], mode: "send" });
	isComplete = true;
	agents.at(-1)?.end({ type: "done" });
	expect(await thread(threadId)).toMatchObject({
		status: "idle",
		settledAt: expect.any(Number),
	});
	// The user decides while the agent still writes its last message.
	isComplete = false;
	const next = await studio.syncMemory(project.id, false);
	await studio.acceptMemories({ id: project.id, without: [], restored: [] });
	expect((await thread(next.threadId)).settledAt).toBeNull();
	agents.at(-1)?.end({ type: "done" });
	expect((await thread(next.threadId)).settledAt).not.toBeNull();
});

const withWriter = async () => {
	await studio.close();
	hasWriter = true;
	studio = await open();
	await settle();
};

test("a small model names a new Thread, unless the user was faster", async () => {
	await withWriter();
	await studio.changeSettings({ titleInstructions: "Always in English" });
	const { id } = await start("please can you make the lobby bigger");
	expect((await thread(id)).title).toBe("please can you make the lobby bigger");
	const writer = writers.at(-1);
	expect(writer?.options).toMatchObject({
		model: "gpt-6-luna",
		effort: "low",
		fast: true,
		isBare: true,
		tools: [],
	});
	expect(writer?.heard[0]).toContain("Always in English");
	writer?.talk('**"Bigger lobby."**');
	writer?.end({ type: "done" });
	await settle();
	expect((await thread(id)).title).toBe("Bigger lobby");

	const other = await start("another one");
	await studio.rename(other.id, "Mine");
	writers.at(-1)?.talk("Something else");
	writers.at(-1)?.end({ type: "done" });
	await settle();
	expect((await thread(other.id)).title).toBe("Mine");
	// Asked for by the user, it's replaced anyway.
	const work = studio.retitle(other.id);
	await settle();
	writers.at(-1)?.talk("Shop signs");
	writers.at(-1)?.end({ type: "done" });
	await work;
	expect((await thread(other.id)).title).toBe("Shop signs");
	// A name that never comes leaves the beginning of the message.
	const last = await start("fix the door");
	writers.at(-1)?.end({ type: "limit", resetsAt: null });
	await settle();
	expect((await thread(last.id)).title).toBe("fix the door");
});

test("a deleted Thread is gone with everything it started, also after a restart", async () => {
	const { id, agent } = await start();
	await agent.use("delegate", {
		title: "Signs",
		task: "Make signs",
		model: "opus",
	});
	await settle();
	const child = agents.at(-1);
	const other = await start("Something else");
	await studio.deleteThread(id);
	expect(agent.isClosed).toBe(true);
	expect(child?.isClosed).toBe(true);
	const left = async () =>
		(await look((signal) => studio.overview(signal))).threads.map(
			(one) => one.id,
		);
	expect(await left()).toEqual([other.id]);
	// Whatever its agent still says is ignored.
	agent.talk("still here");
	agent.end({ type: "done" });
	await settle();
	await studio.close();
	studio = await open();
	expect(await left()).toEqual([other.id]);
	expect(studio.deleteThread(id)).rejects.toThrow("no longer exists");
});

test("reloading starts the agent again with the same conversation", async () => {
	const { id, agent } = await start();
	expect(studio.reloadThread(id)).rejects.toThrow("Wait until");
	agent.talk("The lobby is done.");
	agent.end({ type: "done" });
	await studio.reloadThread(id);
	expect(agent.isClosed).toBe(true);
	await say(id, "And now a shop", "send");
	expect(agents.at(-1)).not.toBe(agent);
	expect(agents.at(-1)?.options.sessionId).toBe("session-1");
	expect(await studio.transcript(id)).toBe(
		"# Build a lobby\n\n**You**\n\nBuild a lobby\n\n**Claude**\n\nThe lobby is done.\n\n**You**\n\nAnd now a shop",
	);
});

test("the next message is suggested until something new is said", async () => {
	await withWriter();
	const suggestion = async (id: string) => {
		const event = await look<ThreadEvent>((signal) =>
			studio.watchThread(id, signal),
		);
		return event.type === "all" ? event.suggestion : undefined;
	};
	// Claude has its own.
	const { id, agent } = await start();
	expect(agent.options.suggests).toBe(true);
	agent.end({ type: "done" });
	const count = writers.length;
	agent.options.onEvent({ type: "suggestion", text: "now add a door" });
	expect(await suggestion(id)).toBe("now add a door");
	await say(id, "Something else", "send");
	expect(await suggestion(id)).toBeNull();
	// Too late.
	agent.options.onEvent({ type: "suggestion", text: "now add a roof" });
	expect(await suggestion(id)).toBeNull();
	expect(writers).toHaveLength(count);

	// Codex gets one from the small model.
	const project = await studio.openProject(folder);
	const codex = await studio.startThread({
		projectId: project.id,
		text: "Make a shop",
		images: [],
		model: "gpt-6.3-astra",
		effort: "high",
		fast: false,
		accessMode: "auto",
	});
	agents.at(-1)?.talk("The shop is done. Should I add a sign?");
	agents.at(-1)?.end({ type: "done" });
	await settle();
	expect(writers.at(-1)?.heard[0]).toContain("Should I add a sign?");
	writers.at(-1)?.talk("yes, add a sign");
	writers.at(-1)?.end({ type: "done" });
	await settle();
	expect(await suggestion(codex.id)).toBe("yes, add a sign");
	await studio.changeSettings({ suggestPrompts: false });
	const before = writers.length;
	await say(codex.id, "yes", "send");
	agents.at(-1)?.talk("Done.");
	agents.at(-1)?.end({ type: "done" });
	await settle();
	expect(writers).toHaveLength(before);
	expect(await suggestion(codex.id)).toBeNull();
});

test("names and suggestions lose what a model puts around them", () => {
	expect(cleanTitle('Title: "Rainbow shop sign"')).toBe("Rainbow shop sign");
	expect(cleanTitle("\n# Lobby map\n")).toBe("Lobby map");
	expect(
		cleanTitle(`I can't name this, ${"because ".repeat(12)}`),
	).toBeUndefined();
	expect(cleanTitle("")).toBeUndefined();
	expect(cleanSuggestion("“add a sign”")).toBe("add a sign");
	expect(cleanSuggestion("NOTHING")).toBeNull();
	expect(cleanSuggestion("one\ntwo")).toBeNull();
});

test("a turn ends as Done, with what it changed", async () => {
	const { id, agent } = await start();
	expect((await thread(id)).status).toBe("working");
	agent.edit("1", 4);
	agent.edit("2", 2);
	agent.end({ type: "done" });
	expect((await thread(id)).status).toBe("done");
	expect((await items(id)).at(-1)).toMatchObject({
		kind: "outcome",
		files: [{ path: "a.luau", added: 6, removed: 2 }],
	});
	await studio.seen(id);
	expect((await thread(id)).status).toBe("idle");
});

test("a message steers a working agent, and a Queued Message waits for the end", async () => {
	const { id, agent } = await start();
	await say(id, "Bigger", "steer");
	await say(id, "Then playtest", "queue");
	expect(agent.heard).toEqual(["Build a lobby", "Bigger"]);
	expect((await thread(id)).queued?.text).toBe("Then playtest");
	agent.end({ type: "done" });
	await settle();
	expect(agent.heard.at(-1)).toBe("Then playtest");
	expect(await thread(id)).toMatchObject({ queued: null, status: "working" });
	expect(
		(await items(id)).flatMap((item) =>
			item.kind === "user" ? [item.steered] : [],
		),
	).toEqual([false, true, false]);
});

test("writing instead of answering an approval means no", async () => {
	const { id, agent } = await start();
	agent.options.onEvent({
		type: "approval",
		approval: {
			id: "a",
			request: { type: "command", command: "rm x" },
			canAlwaysAllow: false,
		},
	});
	expect((await thread(id)).status).toBe("needs-you");
	await say(id, "Keep it", "steer");
	expect(agent.answers).toEqual(["deny"]);
	expect((await thread(id)).status).toBe("working");
});

test("an agent asks, waits, and hears what the user chose", async () => {
	const { id, agent } = await start();
	const input = {
		questions: [
			{
				question: "Where does the shop go?",
				options: [
					{ label: "Lobby", detail: "Everyone sees it." },
					{ label: "Plots" },
				],
			},
		],
	};
	const asking = agent.use("ask_user", input);
	await settle();
	expect((await thread(id)).status).toBe("needs-you");
	const event = await look((signal) => studio.watchThread(id, signal));
	const approval = event.type === "all" ? event.approval : null;
	expect(approval?.request).toEqual({ type: "question", ...input });
	await studio.reply(id, approval?.id ?? "", ["Lobby"]);
	const output = await asking;
	expect(JSON.parse(output)).toEqual({
		answers: [{ question: "Where does the shop go?", answer: "Lobby" }],
	});
	expect((await thread(id)).status).toBe("working");
	// Its step then shows both.
	const action = toAppAction("ask_user", input);
	expect(action && withAppResult(action, output)).toMatchObject({
		type: "ask",
		answers: ["Lobby"],
	});

	// A message is an answer too, and the agent doesn't wait any longer.
	const again = agent.use("ask_user", input);
	await settle();
	await say(id, "Neither, drop the shop", "steer");
	expect(await again).toContain("If they sent a message, follow it");
	expect(agent.heard.at(-1)).toBe("Neither, drop the shop");
});

test("a question that doesn't hold the agent up is answered with a message", async () => {
	const { id, agent } = await start();
	const questions = [
		{
			question: "Red or blue?",
			options: [{ label: "Red" }, { label: "Blue" }],
		},
	];
	const approvalOf = async () => {
		const event = await look((signal) => studio.watchThread(id, signal));
		return event.type === "all" ? event.approval : null;
	};
	agent.options.onEvent({ type: "question", questions });
	// Its turn ends, and the question stays.
	agent.end({ type: "done" });
	expect((await thread(id)).status).toBe("needs-you");
	const approval = await approvalOf();
	await studio.reply(id, approval?.id ?? "", ["Blue"]);
	await settle();
	expect(agent.heard.at(-1)).toBe("The user answered:\n“Red or blue?” Blue");
	expect((await thread(id)).status).toBe("working");
	expect(await approvalOf()).toBeNull();
	expect((await items(id)).find(({ kind }) => kind === "step")).toMatchObject({
		status: "done",
		action: { type: "ask", answers: ["Blue"] },
	});
	agent.end({ type: "done" });
	expect((await thread(id)).status).toBe("done");

	// Stopping while only the answer is missing ends it for good.
	await say(id, "Again", "send");
	agent.options.onEvent({ type: "question", questions });
	agent.end({ type: "done" });
	await studio.stop(id);
	expect((await thread(id)).status).toBe("idle");
	expect(await approvalOf()).toBeNull();
});

test("a Delegate asks the agent it works for, and never the user", async () => {
	const { id, agent } = await start();
	const started = await agent.use("delegate", {
		title: "Shop",
		task: "Build the shop",
		model: "opus",
	});
	const childId = started.match(/"delegate_id":\s*"([^"]+)"/)?.[1] ?? "";
	const child = agents.at(-1) as FakeAgent;
	expect(child.options.isDelegate).toBe(true);
	agent.end({ type: "done" });
	const ask = () =>
		child.options.onEvent({
			type: "question",
			questions: [
				{
					question: "One or two?",
					options: [{ label: "One" }, { label: "Two" }],
				},
			],
		});
	ask();
	await settle();
	expect((await thread(childId)).status).toBe("working");
	expect((await thread(id)).status).toBe("working");
	expect(agent.heard.at(-1)).toContain('Your Delegate "Shop"');
	expect(agent.heard.at(-1)).toContain("One or two?\n- One\n- Two");
	expect(
		(await items(childId)).find(({ kind }) => kind === "step"),
	).toMatchObject({
		status: "done",
		action: { type: "ask", isForAgent: true },
	});

	// It ends its turn without an answer, and then gets one.
	child.end({ type: "done" });
	await settle();
	expect(JSON.parse(await agent.use("check_delegates", {}))).toMatchObject([
		{
			status: "waiting for your answer",
			asks_you: [{ question: "One or two?", options: ["One", "Two"] }],
		},
	]);
	expect(agent.heard.at(-1)).toContain(
		"waits for your answer to: “One or two?”",
	);
	await agent.use("message_delegate", { delegate_id: childId, message: "Two" });
	expect(child.heard.at(-1)).toBe("Two");
	child.talk("Built two.");
	child.end({ type: "done" });
	await settle();
	expect(agent.heard.at(-1)).toContain("is done. The last thing it said");
});

test("the user chooses once what makes the pictures, and Delegates follow", async () => {
	const { fetch } = globalThis;
	globalThis.fetch = (async () => {
		throw new Error("offline");
	}) as unknown as typeof fetch;
	try {
		const { id, agent } = await start();
		const run = (from: FakeAgent, input: Record<string, unknown>) => {
			const tool = from.options.tools.find(
				({ name }) => name === "image_generate",
			);
			if (!tool) throw new Error("no tool");
			return tool.run(input) as Promise<{ text: string }>;
		};
		await agent.use("delegate", {
			title: "Icons",
			task: "Draw",
			model: "opus",
		});
		const child = agents.at(-1) as FakeAgent;
		expect(run(child, { title: "Coin", prompt: "A coin" })).rejects.toThrow(
			"image_choose",
		);

		const making = run(agent, {
			title: "Coin",
			prompt: "A coin",
			save_to: "icons/coin.png",
		});
		await settle();
		const event = await look((signal) => studio.watchThread(id, signal));
		const approval = event.type === "all" ? event.approval : null;
		expect(approval?.request).toMatchObject({
			type: "image-model",
			title: "Coin",
		});
		await studio.reply(id, approval?.id ?? "", ["codex"]);
		expect((await making).text).toContain("icons/coin.png");
		expect(existsSync(join(folder, "icons/coin.png"))).toBe(true);

		// Nobody is asked again.
		await run(child, { title: "Gem", prompt: "A gem", aspect: "1:1" });
		expect(drawn).toEqual(["A coin", "A gem\nAspect ratio: 1:1."]);
		expect((await studio.imageCosts()).pictures).toBe(2);
		expect(
			run(agent, { title: "X", prompt: "X", save_to: "../x.png" }),
		).rejects.toThrow("inside of the Project");
	} finally {
		globalThis.fetch = fetch;
	}
});

test("3D models stop waiting for the user, and no agent hears about it", async () => {
	await studio.close();
	studio = await open(undefined, false, true);
	const { id, agent } = await start();
	const { projectId } = await thread(id);
	const own = join(folder, ".kubyx-studio/models/fox");
	mkdirSync(own, { recursive: true });
	writeFileSync(join(own, "red.glb"), "");
	const facts = {
		triangles: 1,
		parts: 1,
		materials: 1,
		bones: 0,
		effects: 0,
		bytes: 1,
		size: null,
	};
	writeFileSync(
		join(own, "model.json"),
		JSON.stringify({
			title: "Fox",
			kind: "object",
			createdAt: 1,
			updatedAt: 1,
			status: "ready",
			threadId: id,
			variants: [{ id: "red", title: "Red", facts, madeAt: 1 }],
		}),
	);
	await agent.use("model_review", { model: "fox", ask: "Good?" });
	agent.end({ type: "done" });
	await settle();
	expect((await thread(id)).status).toBe("needs-you");
	const heard = agent.heard.length;
	expect(await studio.putReviewsAside(projectId)).toBe(1);
	expect((await thread(id)).status).toBe("done");
	expect((await studio.models(projectId)).models[0]).toMatchObject({
		review: null,
		variants: [{ isApproved: false }],
	});
	expect(agent.heard.length).toBe(heard);
	expect(await studio.putReviewsAside(projectId)).toBe(0);
});

test("Kubyx leads others, and goes on without the user when told to", async () => {
	const project = await studio.openProject(folder);
	const begin = async (agent?: "kubyx" | "plain") => {
		const { id } = await studio.startThread({
			projectId: project.id,
			text: "Build it",
			images: [],
			agent,
			model: "opus",
			effort: "high",
			fast: false,
			accessMode: "auto",
		});
		return { id, agent: agents.at(-1) as FakeAgent };
	};
	const toolsOf = (one: FakeAgent) => one.options.tools.map(({ name }) => name);

	const plain = await begin("plain");
	expect(plain.agent.options.character).toBeUndefined();
	expect(toolsOf(plain.agent)).not.toContain("kubyx_skill");
	expect(toolsOf(plain.agent)).toContain("notify_user");

	// The one chosen last is used again.
	const main = await begin();
	expect((await thread(main.id)).agent).toBe("kubyx");
	expect(main.agent.options.character).toStartWith("You are Kubyx");
	expect(main.agent.options.character).not.toContain("# Emojis");
	const delegate = async (from: FakeAgent, leads?: boolean) => {
		await from.use("delegate", {
			title: "Part",
			task: "Do it",
			model: "opus",
			leads,
		});
		return agents.at(-1) as FakeAgent;
	};
	const lead = await delegate(main.agent, true);
	expect(toolsOf(lead)).toContain("delegate");
	expect(toolsOf(lead)).not.toContain("ask_user");
	const helper = await delegate(lead, true);
	// Only the first one can start others that lead.
	expect(toolsOf(helper)).not.toContain("delegate");
	expect(toolsOf(helper)).toContain("kubyx_skill");
	expect(helper.options.character).toContain("Another agent leads this work");
	await studio.changeSettings({ emojis: true });
	expect((await begin()).agent.options.character).toContain("# Emojis");
	expect((await delegate(main.agent)).options.character).not.toContain(
		"# Emojis",
	);

	const said = await main.agent.use("work_alone", { on: true });
	expect(said).toContain("Full Access");
	expect((await thread(main.id)).alone).toBe(true);
	const questions = [
		{
			question: "Red or blue?",
			options: [{ label: "Red" }, { label: "Blue" }],
		},
	];
	expect(await main.agent.use("ask_user", { questions })).toContain("away");
	expect((await thread(main.id)).status).toBe("working");

	await main.agent.use("notify_user", { title: "Ready", text: "Publish it." });
	expect((await thread(main.id)).alert).toMatchObject({ title: "Ready" });
	await studio.stop(main.id);
	expect((await thread(main.id)).alone).toBe(false);
});

test("at a usage limit the Thread waits, keeps messages, and continues by itself", async () => {
	const { id, agent } = await start();
	agent.end({ type: "limit", resetsAt: Date.now() - 20_050 });
	expect(await thread(id)).toMatchObject({
		status: "waiting",
		reason: "limit",
	});
	await say(id, "And add a shop", "send");
	expect((await thread(id)).queued?.text).toBe("And add a shop");
	await settle();
	await settle();
	expect(agent.heard.slice(-2)).toEqual([
		"Your usage limit was reset. Continue where you left off.",
		"And add a shop",
	]);
	expect(await thread(id)).toMatchObject({
		status: "working",
		reason: null,
		queued: null,
	});
});

test("an agent goes on when the app opens again, once", async () => {
	const { id, agent } = await start();
	agent.edit("e", 3);
	await say(id, "Make it blue", "steer");
	await settle();
	studio = await open();
	await settle();
	expect((await thread(id)).status).toBe("working");
	expect(agents.at(-1)?.options.sessionId).toBe("session-1");
	const heard = agents.at(-1)?.heard ?? [];
	expect(heard[0]).toStartWith("Kubyx Studio closed while you were working");
	// It never got to this one, so it hears it now.
	expect(heard[1]).toBe("Make it blue");
	expect((await items(id)).slice(-2)).toMatchObject([
		{ kind: "notice", notice: "resumed" },
		{ kind: "user", text: "Make it blue", isUnread: true },
	]);
	// The whole turn counts, also what happened before.
	agents.at(-1)?.end({ type: "done" });
	expect((await items(id)).at(-1)).toMatchObject({
		kind: "outcome",
		files: [{ path: "a.luau", added: 3 }],
	});
});

test("an agent that closes the app every time doesn't go on forever", async () => {
	const { id } = await start();
	await settle();
	studio = await open();
	await settle();
	studio = await open();
	expect((await thread(id)).status).toBe("idle");
	expect((await items(id)).at(-1)).toMatchObject({ notice: "interrupted" });
});

test("a Delegate goes on after a restart, and its agent keeps waiting for it", async () => {
	const { id, agent } = await start();
	const started = await agent.use("delegate", {
		title: "Shop",
		task: "Build it",
		model: "opus",
	});
	const childId = started.match(/"delegate_id":\s*"([^"]+)"/)?.[1] ?? "";
	agent.end({ type: "done" });
	expect((await thread(id)).reason).toBe("delegates");
	await settle();
	const before = agents.length;
	studio = await open();
	await settle();
	expect(agents).toHaveLength(before + 1);
	expect(await thread(id)).toMatchObject({
		status: "waiting",
		reason: "delegates",
	});
	expect((await thread(childId)).status).toBe("working");
	agents.at(-1)?.talk("The shop is there");
	agents.at(-1)?.end({ type: "done" });
	await settle();
	expect((await thread(id)).status).toBe("working");
	expect(agents.at(-1)?.heard[0]).toContain("The shop is there");
});

test("Threads survive a restart, and an interrupted one can continue", async () => {
	const { id, agent } = await start();
	agent.options.onEvent({
		type: "item",
		final: true,
		item: {
			id: "s",
			kind: "step",
			at: 1,
			status: "running",
			action: { type: "command", command: "x" },
		},
	});
	await studio.changeSettings({ continueWork: false });
	await settle();
	studio = await open();
	expect((await thread(id)).status).toBe("idle");
	expect((await items(id)).slice(-2)).toMatchObject([
		{ id: "s", status: "stopped" },
		{ kind: "notice", notice: "interrupted" },
	]);
	await say(id, "Continue", "send");
	expect(agents.at(-1)?.options.sessionId).toBe("session-1");
});

test("agents pause for an update, and go on in the new version whatever the settings say", async () => {
	const { id } = await start();
	await studio.changeSettings({ continueWork: false });
	const before = agents.length;
	expect(await studio.pauseAll()).toBe(1);
	expect((await thread(id)).status).toBe("working");
	await settle();
	studio = await open();
	await settle();
	expect(agents).toHaveLength(before + 1);
	expect(agents.at(-1)?.options.sessionId).toBe("session-1");
	expect((await thread(id)).status).toBe("working");
	// The user stayed after all, right after it had just gone on.
	expect(await studio.pauseAll()).toBe(1);
	await studio.goOn();
	await settle();
	expect(agents).toHaveLength(before + 2);
	expect((await thread(id)).status).toBe("working");
});

test("Done Threads settle by themselves, and a message brings them back", async () => {
	const { id, agent } = await start();
	agent.end({ type: "done" });
	await studio.settle(id, true);
	expect(await thread(id)).toMatchObject({
		status: "idle",
		settledAt: expect.any(Number),
	});
	await say(id, "One more thing", "send");
	expect(await thread(id)).toMatchObject({
		status: "working",
		settledAt: null,
	});
	await studio.settle(id, true);
	expect((await thread(id)).settledAt).toBeNull();
});

test("a failed turn says why, and the next message starts a fresh agent", async () => {
	const { id, agent } = await start();
	agent.end({ type: "failed", detail: "No connection" });
	expect((await items(id)).at(-1)).toMatchObject({
		notice: "failed",
		detail: "No connection",
	});
	expect(agent.isClosed).toBe(true);
	await say(id, "Again", "send");
	expect(agents).toHaveLength(2);
});

const children = async (id: string) =>
	(await look((signal) => studio.overview(signal))).threads.filter(
		({ parentId }) => parentId === id,
	);

test("a Delegate from another Provider works in its own Thread, and its report wakes the parent", async () => {
	const { id, agent } = await start();
	const { delegate_id } = JSON.parse(
		await agent.use("delegate", {
			title: "Paint the walls",
			task: "Paint them red.",
			model: "GPT 6.3 Astra",
			effort: "ultra",
			fast: true,
		}),
	);
	expect(await children(id)).toMatchObject([
		{
			id: delegate_id,
			origin: "delegate",
			provider: "codex",
			model: "gpt-6.3-astra",
			effort: "ultra",
			fast: true,
			accessMode: "auto",
			status: "working",
		},
	]);
	const delegate = agents.at(-1);
	expect(delegate?.heard).toEqual(["Paint them red."]);
	// It can't start more of them.
	expect(delegate?.options.tools.some(({ name }) => name === "delegate")).toBe(
		false,
	);

	agent.end({ type: "done" });
	expect(await thread(id)).toMatchObject({
		status: "waiting",
		reason: "delegates",
	});

	// The user talks to it like to any Thread.
	await say(delegate_id, "Darker", "steer");
	delegate?.talk("The walls are dark red.");
	delegate?.end({ type: "done" });
	await settle();
	expect((await thread(delegate_id)).status).toBe("done");
	expect(await thread(id)).toMatchObject({ status: "working", reason: null });
	expect(agent.heard.at(-1)).toContain("The walls are dark red.");
	expect(agent.heard.at(-1)).toContain('told it directly: "Darker"');
	expect((await items(id)).at(-1)).toMatchObject({
		kind: "report",
		threadId: delegate_id,
		result: "done",
	});

	// It only reports what it was asked for.
	const heard = agent.sent.length;
	await say(delegate_id, "Thanks", "send");
	delegate?.end({ type: "done" });
	await settle();
	expect(agent.sent).toHaveLength(heard);
});

test("a report doesn't answer an approval", async () => {
	const { agent } = await start();
	await agent.use("delegate", { title: "a", task: "b", model: "opus" });
	const delegate = agents.at(-1);
	agent.options.onEvent({
		type: "approval",
		approval: {
			id: "a",
			request: { type: "command", command: "rm x" },
			canAlwaysAllow: false,
		},
	});
	delegate?.end({ type: "done" });
	await settle();
	expect(agent.answers).toEqual([]);
	expect(agent.sent.at(-1)?.isReport).toBe(true);
});

test("stopping an agent stops its Delegates, and nobody reports", async () => {
	const { id, agent } = await start();
	await agent.use("delegate", { title: "a", task: "b", model: "opus" });
	agent.end({ type: "done" });
	const heard = agent.sent.length;
	await studio.stop(id);
	await settle();
	expect((await thread(id)).status).toBe("idle");
	expect(await children(id)).toMatchObject([{ status: "idle" }]);
	expect(agent.sent).toHaveLength(heard);
});

test("an unknown model isn't replaced by another one", async () => {
	const { id, agent } = await start();
	expect(
		agent.use("delegate", { title: "a", task: "b", model: "gemini" }),
	).rejects.toThrow("gpt-6.3-astra");
	expect(await children(id)).toEqual([]);
});

test("a model that was turned off can't be chosen, not even by an agent", async () => {
	const { agent } = await start();
	await studio.changeSettings({ hiddenModels: ["gpt-6.3-astra"] });
	expect(
		agent.use("delegate", { title: "a", task: "b", model: "astra" }),
	).rejects.toThrow("no model");
	await studio.changeSettings({ hiddenModels: ["opus"] });
	const { settings } = await look((signal) => studio.overview(signal));
	expect(settings.model).toBe("gpt-6.3-astra");
	expect(
		studio.changeSettings({ hiddenModels: ["opus", "gpt-6.3-astra"] }),
	).rejects.toThrow("at least one");
});

test("a Provider's own subagent gets a Thread to look at", async () => {
	const { id, agent } = await start();
	const tell = (event: SubagentEvent) =>
		agent.options.onEvent({ type: "subagent", id: "toolu_1", event });
	tell({ type: "started", title: "Read the map", task: "Read map.luau" });
	agent.options.onEvent({
		type: "item",
		final: true,
		item: {
			id: "s",
			kind: "step",
			at: Date.now(),
			endedAt: Date.now(),
			status: "done",
			action: { type: "delegate", about: "Read the map", threadId: "toolu_1" },
		},
	});
	const [child] = await children(id);
	if (!child) throw new Error("no child");
	expect(child).toMatchObject({ origin: "subagent", status: "working" });
	expect((await items(id)).at(-1)).toMatchObject({
		action: { threadId: child.id },
	});
	expect(await items(child.id)).toMatchObject([
		{ text: "Read map.luau", fromAgent: true },
	]);
	expect(say(child.id, "Hi", "send")).rejects.toThrow();

	// It still works when the turn ends, and wakes the agent up by itself.
	agent.end({ type: "done" });
	expect((await thread(id)).reason).toBe("delegates");
	tell({
		type: "item",
		final: true,
		item: {
			id: "m",
			kind: "agent",
			at: Date.now(),
			text: "It has **three** islands.",
			streaming: false,
		},
	});
	tell({ type: "ended", result: "done" });
	expect((await items(id)).at(-1)).toMatchObject({
		kind: "report",
		threadId: child.id,
		result: "done",
		text: "It has **three** islands.",
	});
	expect((await thread(child.id)).activity).toEqual({
		steps: 0,
		doing: null,
		said: "It has **three** islands.",
	});
	agent.options.onEvent({ type: "start" });
	expect((await thread(id)).status).toBe("working");
	agent.end({ type: "done" });
	expect((await thread(id)).status).toBe("done");
});

test("a Thread keeps its Provider, and gets an effort its model has", async () => {
	const { id } = await start();
	expect(studio.configure(id, { model: "gpt-6.3-astra" })).rejects.toThrow(
		"Provider",
	);
	await studio.configure(id, { effort: "medium" });
	expect((await thread(id)).effort).toBe("low");
});

test("a title is the first line, without formatting", () => {
	expect(toTitle("\n## **Fix** the `lobby`\nmore")).toBe("Fix the lobby");
	expect(toTitle("![sketch.png](attachment:1) like this")).toBe("like this");
	expect(toTitle("![craft](skill:craft) a shop")).toBe("$craft a shop");
	expect(toTitle("Use studio\\_run once")).toBe("Use studio_run once");
	expect(toTitle("word ".repeat(30)).length).toBeLessThanOrEqual(61);
});

const userItems = async (id: string) =>
	(await items(id)).flatMap((item) => (item.kind === "user" ? item : []));

test("a message the agent hasn't read can be taken back", async () => {
	const { id, agent } = await start();
	agent.talk("On it");
	await say(id, "Make it blue", "steer");
	await say(id, "And bigger", "steer");
	await settle();
	const [, blue, bigger] = await userItems(id);
	expect(blue?.isUnread).toBe(true);
	agent.talk("Still working");
	// Once it's read, it stays, and moves to where the agent got to it.
	agent.reads(blue?.id ?? "");
	expect(await studio.withdraw(id, blue?.id ?? "")).toBeNull();
	expect(await studio.withdraw(id, bigger?.id ?? "")).toEqual({
		text: "And bigger",
		images: [],
	});
	const after = await items(id);
	expect(after.map((item) => ("text" in item ? item.text : ""))).toEqual([
		"Build a lobby",
		"On it",
		"Still working",
		"Make it blue",
	]);
	expect(after.at(-1)).not.toHaveProperty("isUnread");
	// The same order after the app starts again.
	await settle();
	studio = await open();
	expect(
		(await items(id))
			.slice(0, 4)
			.map((item) => ("text" in item ? item.text : "")),
	).toEqual(["Build a lobby", "On it", "Still working", "Make it blue"]);
});

test("stopping keeps messages that weren't read", async () => {
	const { id } = await start();
	await say(id, "Make it blue", "steer");
	await say(id, "And bigger", "steer");
	await studio.stop(id);
	expect((await thread(id)).queued?.text).toBe("Make it blue\n\nAnd bigger");
	expect((await userItems(id)).map(({ text }) => text)).toEqual([
		"Build a lobby",
	]);
});

test("older messages are summarized before the next one, when asked", async () => {
	const { id, agent } = await start();
	agent.end({ type: "done" });
	await studio.send({
		id,
		text: "Go on",
		images: [],
		mode: "send",
		shorten: true,
	});
	expect(agent.afterShortening).toHaveLength(1);
	expect(agent.heard).toHaveLength(1);
	agent.options.onEvent({ type: "shortening" });
	const at = Date.now();
	expect((await items(id)).at(-1)).toMatchObject({ notice: "shortening" });
	agent.options.onEvent({
		type: "item",
		final: true,
		item: { id: randomUUID(), kind: "notice", at, notice: "shortened" },
	});
	const notices = (await items(id)).filter(({ kind }) => kind === "notice");
	expect(notices).toHaveLength(1);
	expect(notices[0]).toMatchObject({ notice: "shortened" });
});

test("a reply tells the agent which message it's about", async () => {
	const { id, agent } = await start();
	agent.talk("Red or blue?");
	agent.end({ type: "done" });
	await studio.send({
		id,
		text: "Blue",
		images: [],
		mode: "send",
		replyTo: { id: randomUUID(), text: "Red or\nblue?" },
	});
	expect(agent.heard.at(-1)).toContain("> Red or\n> blue?\n\nBlue");
	expect((await userItems(id)).at(-1)?.replyTo?.text).toBe("Red or\nblue?");
});

test("a fork knows the conversation up to the end of a turn", async () => {
	forks = [];
	const { id, agent } = await start("One");
	agent.talk("First answer");
	agent.edit(randomUUID(), 2);
	agent.end({ type: "done" });
	const outcome = (await items(id)).at(-1);
	await say(id, "Two", "send");
	agent.talk("Second answer");
	const two = (await userItems(id)).at(-1);
	const forked = await studio.fork(id, outcome?.id ?? "");
	expect(forks[0]).toMatchObject({
		sessionId: "session-1",
		cut: { id: two?.id },
	});
	expect(await thread(forked.id)).toMatchObject({
		title: "One",
		status: "idle",
		tokens: 1234,
	});
	const copied = await items(forked.id);
	expect(copied.map(({ kind }) => kind)).toEqual([
		"user",
		"agent",
		"step",
		"outcome",
	]);
	expect(copied[0]?.id).not.toBe((await items(id))[0]?.id);
	// The original goes on.
	expect((await thread(id)).status).toBe("working");
});

test("going back undoes files, unless they changed again", async () => {
	forks = [];
	const { id, agent } = await start("One");
	agent.talk("First answer");
	agent.end({ type: "done" });
	const change = (path: string, action: { patch: string; isNew: boolean }) =>
		agent.options.onEvent({
			type: "item",
			final: true,
			item: {
				id: randomUUID(),
				kind: "step",
				at: Date.now(),
				endedAt: Date.now(),
				status: "done",
				action: { type: "edit", path, added: 1, removed: 1, ...action },
			},
		});
	const path = (name: string) => join(folder, name);
	writeFileSync(path("a.luau"), "top\r\nlocal x = 2\r\nend\r\n");
	writeFileSync(path("b.luau"), "someone else was here\n");
	writeFileSync(path("new.luau"), "hello\n");
	await say(id, "Two", "send");
	change("a.luau", {
		isNew: false,
		patch:
			"--- a/a.luau\n+++ b/a.luau\n@@ -1,2 +1,2 @@\n top\n-local x = 1\n+local x = 2\n",
	});
	change("b.luau", {
		isNew: false,
		patch: "--- a/b.luau\n+++ b/b.luau\n@@ -1,1 +1,1 @@\n-old\n+new\n",
	});
	change("new.luau", {
		isNew: true,
		patch: "--- a/new.luau\n+++ b/new.luau\n@@ -0,0 +1,1 @@\n+hello\n",
	});
	const two = (await userItems(id)).at(-1);
	const plan = await studio.rewindPlan(id, two?.id ?? "");
	expect(plan.files.toSorted((a, b) => a.path.localeCompare(b.path))).toEqual([
		{ path: "a.luau", canUndo: true },
		{ path: "b.luau", canUndo: false },
		{ path: "new.luau", canUndo: true },
	]);
	// It's still working, so it stops first.
	expect(await studio.rewind(id, two?.id ?? "", true)).toEqual({
		text: "Two",
		images: [],
	});
	expect(readFileSync(path("a.luau"), "utf8")).toBe(
		"top\r\nlocal x = 1\r\nend\r\n",
	);
	expect(readFileSync(path("b.luau"), "utf8")).toBe("someone else was here\n");
	expect(existsSync(path("new.luau"))).toBe(false);
	expect((await items(id)).map(({ kind }) => kind)).toEqual(["user", "agent"]);
	expect(forks.at(-1)?.cut?.id).toBe(two?.id);
	// The next message goes on from the copy.
	await say(id, "Three", "send");
	expect(agents.at(-1)?.options.sessionId).toBe("fork-1");
});

test("a Thread shows where its agent is, until something new begins", async () => {
	const { id } = await start("make a shop");
	const agent = agents.at(-1);
	const trail = agent?.options.tools.find(
		({ name }) => name === "trail_update",
	);
	const steps = (first: string, second: string) => ({
		title: "A shop",
		steps: [
			{ title: "Three directions", state: first },
			{ title: "The chosen one", state: second },
		],
	});
	expect(await trail?.run(steps("working", "todo"))).toContain("step 1 of 2");
	expect((await thread(id)).trail?.steps[0]).toMatchObject({
		state: "working",
		startedAt: expect.any(Number),
	});
	// It's only reminded after it did a lot without saying where it is.
	expect(agent?.options.remind?.()).toBeUndefined();
	for (let count = 0; count < 14; count++) {
		agent?.options.onEvent({
			type: "item",
			final: true,
			item: {
				id: `many-${count}`,
				kind: "step",
				at: Date.now(),
				status: "done",
				action: { type: "web", query: "shops" },
			} as never,
		});
	}
	expect(agent?.options.remind?.()).toContain("Three directions");
	expect(agent?.options.remind?.()).toBeUndefined();
	agent?.end({ type: "done" });
	// Not everything was done, so it stays when the user goes on.
	await studio.send({ id, text: "go on", images: [], mode: "send" });
	expect((await thread(id)).trail).not.toBeNull();
	await trail?.run(steps("done", "done"));
	agents.at(-1)?.end({ type: "done" });
	expect((await thread(id)).trail?.steps).toHaveLength(2);
	await studio.send({ id, text: "now a door", images: [], mode: "send" });
	expect((await thread(id)).trail).toBeNull();
});

test("comments on a Design go to a Thread, and the Design remembers which", async () => {
	await studio.close();
	studio = await open(undefined, true);
	const { id: projectId } = await studio.openProject(folder);
	const design = "shop";
	const files = join(folder, ".kubyx-studio/designs/shop");
	mkdirSync(files, { recursive: true });
	writeFileSync(join(files, "design.luau"), "return {}");
	const write = (text: string) =>
		studio.commentDesign({
			id: projectId,
			design,
			text,
			variant: null,
			device: "pc",
			x: 0,
			y: 0,
			element: null,
			state: {},
		});
	const comments = () => studio.designComments(projectId, design);
	const refs = async () => [
		{
			id: design,
			title: "Shop",
			comments: (await comments()).filter(isUnsent).map(({ id }) => id),
		},
	];
	const { id, agent } = await start();
	const used = async () =>
		(await studio.designs(projectId)).designs[0]?.threads;
	expect(await used()).toEqual([]);

	// It waits until the agent is done, and can still be taken back.
	await write("Larger");
	const message = { id, text: "Do it", images: [], designs: await refs() };
	await studio.send({ ...message, mode: "queue" });
	expect(await comments()).toMatchObject([{ status: "todo", threadId: id }]);
	expect((await thread(id)).queued?.designs).toEqual(message.designs);
	await studio.unqueue(id, false);
	expect((await comments()).map(isUnsent)).toEqual([true]);

	await studio.send({ ...message, mode: "steer" });
	await settle();
	expect(agent.heard.at(-1)).toContain("Do it");
	expect(agent.heard.at(-1)).toContain("1. Larger");
	expect(agent.heard.at(-1)).toContain("(id: shop)");
	expect(await comments()).toMatchObject([{ threadId: id }]);
	expect(await used()).toEqual([id]);

	await write("Red");
	const { id: second } = await studio.startThread({
		projectId,
		text: "",
		images: [],
		designs: await refs(),
		model: "opus",
		effort: "high",
		fast: false,
		accessMode: "auto",
	});
	await settle();
	expect((await thread(second)).title).toBe("Shop");
	expect(agents.at(-1)?.heard.at(-1)).not.toContain("Larger");
	expect(await comments()).toMatchObject([
		{ text: "Larger", threadId: id },
		{ text: "Red", threadId: second },
	]);
	expect(new Set(await used())).toEqual(new Set([second, id]));
});

test("agents can send feedback about the app until the user turns it off", async () => {
	const { agent, id } = await start();
	const namesOf = (one: FakeAgent) => one.options.tools.map(({ name }) => name);
	expect(namesOf(agent)).toContain("app_feedback");
	await agent.use("app_feedback", {
		kind: "problem",
		title: "issue_read wants a number",
		happened: "I gave it a title.",
	});
	agent.options.onMisuse?.("issue_read", "Invalid input");
	expect(await studio.feedback()).toMatchObject({
		reports: [{ from: "agent", model: "opus", count: 1 }],
		tools: [{ tool: "issue_read", misused: 1, calls: 1 }],
	});
	agent.end({ type: "done" });
	await settle();
	await studio.changeSettings({ autoFeedback: false });
	await settle();
	await say(id, "Go on", "send");
	await settle();
	const next = agents.at(-1);
	expect(next).not.toBe(agent);
	expect(next && namesOf(next)).not.toContain("app_feedback");
	next?.options.onMisuse?.("issue_read", "Invalid input");
	expect((await studio.feedback()).tools[0]?.misused).toBe(1);
	// People can still write their own.
	await studio.writeFeedback("idea", "Themes");
	expect((await studio.feedback()).reports).toHaveLength(2);
});

test("a removed Project stops its agents, and comes back with everything when its folder is opened again", async () => {
	const { id, agent } = await start();
	await settle();
	const [project] = (await look((signal) => studio.overview(signal))).projects;
	if (!project) throw new Error("no project");
	await studio.createIssue({
		projectId: project.id,
		planId: null,
		title: "Doors",
		spec: "",
		priority: "none",
	});
	await studio.removeProject(project.id);
	expect(agent.isClosed).toBe(true);
	const isGone = async () => {
		const { projects, threads } = await look((signal) =>
			studio.overview(signal),
		);
		return projects.length === 0 && threads.length === 0;
	};
	expect(await isGone()).toBe(true);
	expect(existsSync(folder)).toBe(true);
	// Also after the app was closed.
	await studio.close();
	studio = await open();
	expect(await isGone()).toBe(true);

	const back = await studio.openProject(folder);
	expect(back).toMatchObject({ id: project.id, isBack: true });
	expect(await thread(id)).toMatchObject({ status: "idle" });
	expect((await items(id)).some((item) => item.kind === "user")).toBe(true);
	expect((await studio.work(project.id)).issues).toMatchObject([
		{ title: "Doors" },
	]);
	expect((await studio.openProject(folder)).isBack).toBe(false);
	await studio.close();
	studio = await open();
	expect(await isGone()).toBe(false);
});

test("a Project keeps the picture the user chose, and only the newest one", async () => {
	const { id } = await studio.openProject(folder);
	const pictures = async () =>
		(await look((signal) => studio.overview(signal))).projectPictures;
	const image = () => ({
		id: randomUUID(),
		name: "icon.png",
		type: "image/png" as const,
		data: "aGk=",
	});
	const fileOf = (picture: { id: string }) =>
		existsSync(join(folder, "attachments", `${picture.id}.png`));
	const [first, second] = [image(), image()];
	await studio.setProjectPicture({ id, image: first });
	await studio.setProjectPicture({ id, image: second });
	expect(await pictures()).toEqual({ [id]: second.id });
	expect([fileOf(first), fileOf(second)]).toEqual([false, true]);
	await studio.close();
	studio = await open();
	expect(await pictures()).toEqual({ [id]: second.id });
	await studio.setProjectPicture({ id, image: null });
	expect(await pictures()).toEqual({});
	expect(fileOf(second)).toBe(false);
});

test("while the user is away, nothing waits for a yes", async () => {
	const { id, agent } = await start();
	studio.setAlone(id, true);
	agent.options.onEvent({
		type: "approval",
		approval: {
			id: "a",
			request: { type: "command", command: "rm x" },
			canAlwaysAllow: false,
		},
	});
	expect(agent.answers).toEqual(["deny"]);
	expect((await thread(id)).status).toBe("working");
});

test("a Thread waits for its commands in the background, and goes on when one is over", async () => {
	const { id, agent } = await start();
	const job = { id: "j", title: "Export", startedAt: Date.now() };
	const emit = agent.options.onEvent;
	emit({ type: "jobs", from: "shell", jobs: [job] });
	agent.end({ type: "done" });
	expect(await thread(id)).toMatchObject({ status: "waiting", reason: "jobs" });
	emit({ type: "report", text: "Export is done" });
	emit({ type: "jobs", from: "shell", jobs: [] });
	await settle();
	expect((await thread(id)).status).toBe("working");
	expect(agent.heard.at(-1)).toBe("Export is done");
	agent.end({ type: "done" });
	expect((await thread(id)).status).toBe("done");
});

test("the wait for Delegates ends with the last one, and a new task brings a new title", async () => {
	const { agent } = await start();
	const delegate = async (title: string) => {
		const said = await agent.use("delegate", {
			title,
			task: "b",
			model: "opus",
		});
		return { id: JSON.parse(said).delegate_id as string, own: agents.at(-1) };
	};
	const first = await delegate("Snow mobs");
	const second = await delegate("Lake");
	first.own?.end({ type: "done" });
	await settle();
	expect(agent.waitsEnded).toBe(0);
	second.own?.end({ type: "done" });
	await settle();
	expect(agent.waitsEnded).toBe(1);
	expect(agent.heard.at(-1)).toMatch(
		/not the user, at \d\d:\d\d\] Your Delegate "Lake"/,
	);

	await agent.use("message_delegate", {
		delegate_id: first.id,
		message: "Now the Volcano ones",
		title: "Volcano mobs",
	});
	expect((await thread(first.id)).title).toBe("Volcano mobs");
	await agent.use("stop_delegate", { delegate_id: first.id });
	expect(agent.waitsEnded).toBe(2);
});

test("a goal is kept with its Thread until it's reached", async () => {
	const { id, agent } = await start("/goal All done");
	const goal = { text: "All done", setAt: 1, checks: 3, reason: "One is open" };
	agent.options.onEvent({ type: "goal", goal });
	expect((await thread(id)).goal).toEqual(goal);
	await settle();
	await studio.close();
	studio = await open();
	expect((await thread(id)).goal).toEqual(goal);
	agents.at(-1)?.options.onEvent({ type: "goal", goal: null });
});

test("what's refused while the user is away is said at once, and only once", async () => {
	const { id, agent } = await start();
	await agent.use("work_alone", { on: true });
	const ask = (approvalId: string) =>
		agent.options.onEvent({
			type: "approval",
			approval: {
				id: approvalId,
				request: { type: "command", command: "x" },
				canAlwaysAllow: false,
			},
		});
	ask("1");
	const { alert } = await thread(id);
	expect(alert?.title).toBe("Something needs your yes");
	ask("2");
	expect((await thread(id)).alert?.id).toBe(alert?.id ?? "");
});

test("an agent changes how hard its Delegate thinks", async () => {
	const { agent } = await start();
	const { delegate_id } = JSON.parse(
		await agent.use("delegate", {
			title: "Icons",
			task: "Draw",
			model: "opus",
			effort: "max",
		}),
	);
	const before = (await look((signal) => studio.overview(signal))).settings;
	expect(
		JSON.parse(
			await agent.use("change_delegate", { delegate_id, effort: "low" }),
		),
	).toMatchObject({ effort: "low" });
	expect((await thread(delegate_id)).effort).toBe("low");
	// What an agent chose says nothing about the user's next Thread.
	expect((await look((signal) => studio.overview(signal))).settings).toEqual(
		before,
	);
	expect(agent.use("change_delegate", { delegate_id })).rejects.toThrow(
		"Say what should change",
	);
});

test("an agent sets up something for later, and it comes back to it by itself", async () => {
	const { id, agent } = await start();
	const said = await agent.use("schedule_set", {
		title: "Pictures again",
		prompt: "Make the other two icons.",
		in_minutes: 30,
	});
	expect(said).toContain("in this Thread");
	const [made] = (await look((signal) => studio.overview(signal))).schedules;
	expect(made).toMatchObject({
		threadId: id,
		target: "own",
		madeBy: { threadId: id },
	});
	// While it works, it waits.
	const wanted = { id: made?.id };
	await agent.use("schedule_run", wanted);
	expect(await agent.use("schedule_list", {})).toContain("waiting");
	agent.end({ type: "done" });
	await Bun.sleep(200);
	const heard = agent.heard.at(-1) ?? "";
	expect(heard).toContain("Scheduled task “Pictures again”");
	expect(heard).toContain("Make the other two icons.");
	expect(
		(await items(id)).findLast(({ kind }) => kind === "user"),
	).toMatchObject({
		text: "Make the other two icons.",
		fromSchedule: "Pictures again",
	});
	await agent.use("schedule_remove", wanted);
	expect(await agent.use("schedule_list", {})).toContain("no scheduled tasks");
	// A command nobody is asked about needs the same trust.
	await expect(
		agent.use("schedule_set", { prompt: "x", time: "02:00", check: "dir" }),
	).rejects.toThrow("Full Access");
});

test("the PC stays awake while an agent works or waits a few hours for a limit", async () => {
	const { id, agent } = await start();
	expect(awake).toEqual([true]);
	agent.end({ type: "limit", resetsAt: Date.now() + 3 * 3_600_000 });
	expect(awake).toEqual([true]);
	await studio.stop(id);
	expect(awake).toEqual([true, false]);
	await say(id, "Go on", "send");
	agents.at(-1)?.end({ type: "limit", resetsAt: Date.now() + 72 * 3_600_000 });
	// Nobody wants it on for days.
	expect(awake).toEqual([true, false, true, false]);
	await studio.stop(id);
	await studio.changeSettings({ keepAwake: false });
	await say(id, "Go on", "send");
	expect(awake).toHaveLength(4);
});

test("a run gets a Thread of its own, and a fresh one forgets what was before", async () => {
	const { id: first } = await start();
	const { projectId } = await thread(first);
	const about = {
		projectId,
		title: "Bug hunt",
		prompt: "Look for bugs",
		isOn: true,
		when: { type: "every" as const, minutes: 60 },
		target: "fresh" as const,
		threadId: null,
		whenBusy: "wait" as const,
		agent: "plain" as const,
		model: "opus",
		effort: "high" as const,
		fast: false,
		accessMode: "auto" as const,
		check: "",
	};
	const { id } = await studio.saveSchedule(about);
	await studio.runSchedule(id);
	const own = async () =>
		(await look((signal) => studio.overview(signal))).schedules[0];
	const threadId = (await own())?.threadId ?? "";
	expect(await thread(threadId)).toMatchObject({
		title: "Bug hunt",
		status: "working",
	});
	agents.at(-1)?.end({ type: "done" });
	await settle();
	expect(await own()).toMatchObject({ last: "done", runs: 1 });
	const before = agents.length;
	await studio.runSchedule(id);
	expect(agents.length).toBe(before + 1);
	expect(agents.at(-1)?.options.sessionId).toBeNull();
	expect((await own())?.threadId).toBe(threadId);
	await studio.deleteThread(threadId);
	expect(await own()).toBeUndefined();
});

test("one Thread's agent writes to another, and hears when it's done", async () => {
	const { id, agent } = await start();
	const { id: otherId, agent: other } = await start("Build a shop");
	other.talk("The shop stands.");
	other.end({ type: "done" });
	await settle();
	await agent.use("thread_send", {
		thread: otherId,
		message: "Leave ShopItems.luau alone.",
		tell_me: true,
	});
	await settle();
	const heard = other.heard.at(-1) ?? "";
	expect(heard).toContain("From another agent, not the user");
	expect(heard).toContain("Leave ShopItems.luau alone.");
	expect(
		(await items(otherId)).findLast(({ kind }) => kind === "user"),
	).toMatchObject({
		text: "Leave ShopItems.luau alone.",
		fromAgent: true,
		fromThread: id,
	});
	other.talk("Understood.");
	other.end({ type: "done" });
	await settle();
	expect(agent.heard.at(-1)).toContain("is done");
	expect(agent.heard.at(-1)).toContain("Understood.");
});

test("a conversation that nobody needs leaves the memory, and comes back whole", async () => {
	const { id, agent } = await start();
	agent.talk("Done.");
	const later = Date.now() + 60 * 60_000;
	// It works, so it stays.
	await studio.restUnused(later);
	agent.talk("And the door too.");
	agent.end({ type: "done" });
	const before = await items(id);
	// Agents that aren't working close when a setting for them changes.
	await studio.changeSettings({ emojis: true });
	await settle();
	expect(agent.isClosed).toBe(true);

	await studio.restUnused(later);
	await say(id, "Now a window", "send");
	expect(agents.at(-1)).not.toBe(agent);
	const after = await items(id);
	expect(after.slice(0, before.length)).toEqual(before);
	expect(after.length).toBeGreaterThan(before.length);
	// And it's the same in the database.
	agents.at(-1)?.end({ type: "done" });
	const last = await items(id);
	await studio.close();
	studio = await open();
	expect(await items(id)).toEqual(last);
});
