import { randomUUID } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
	type AccessMode,
	type Answer,
	type Approval,
	efforts,
	type Goal,
	type McpServer,
	type Model,
	type Skill,
} from "@kubyx-studio/api/contract";
import { z } from "zod";
import { shortPath } from "../files";
import type { Antigravity } from "../images/antigravity";
import {
	type AgentMessage,
	type AgentOptions,
	type AgentProvider,
	type AgentSession,
	type AgentSettings,
	BARE,
	type Discovery,
	defineTool,
	instructionsFor,
	type SubagentEvent,
	type TurnEnd,
} from "./agent";
import { openToolHost, stillRunning, WAIT } from "./app-mcp";
import { APP_SERVER, toAppAction } from "./app-tools";
import { ASK, readAnswers } from "./ask-tool";
import { JOBS_AT, planShells, relayCommand } from "./described-shell";
import {
	forgetGemini,
	forkGemini,
	geminiHistory,
	geminiTools,
	isConversation,
	readChildren,
	readCopy,
	readEarlier,
	readGeminiSteps,
	resultOf,
	toChildCall,
} from "./gemini-history";
import {
	type ConfigOption,
	GeminiError,
	type GeminiListener,
	GeminiServer,
	hasGemini,
	type Json,
	type Opened,
} from "./gemini-server";
import {
	type GeminiCall,
	isAppServer,
	outputOf,
	plainPath,
	readForm,
	sameKind,
	toGeminiAction,
	toGeminiRequest,
	toGeminiResult,
	toMcp,
	toTrail,
} from "./gemini-steps";
import type { Cut } from "./history";
import { openJobLink } from "./jobs";
import { serversOf, studioServers } from "./studio-servers";
import { Transcript } from "./transcript";
import { freeAt, type UsageNews } from "./usage";

/** Some plans have models of other companies too. Those can be called the same as the ones of Claude or Codex. */
const FOREIGN = "antigravity/";
const toModelId = (value: string) =>
	value.startsWith("gemini") ? value : `${FOREIGN}${value}`;
const toValue = (id: string) =>
	id.startsWith(FOREIGN) ? id.slice(FOREIGN.length) : id;

const optionOf = (options: ConfigOption[] | undefined, category: string) =>
	options?.find((option) => option.category === category);

/** It lists each model once, and once more for each effort, such as "gemini-helium-high". */
export function toModels({ models, configOptions }: Opened): Model[] {
	const all = (models?.availableModels ?? []).map(({ modelId }) => modelId);
	return (optionOf(configOptions, "model")?.options ?? []).map(
		({ value, name }) => ({
			id: toModelId(value),
			provider: "gemini",
			name,
			efforts: efforts.filter((effort) => all.includes(`${value}-${effort}`)),
			hasFast: false,
		}),
	);
}

/** What each Access Mode is called there. With Full Access the app says yes to everything itself. */
const toMode = (mode: AccessMode, known: string[]) =>
	mode !== "auto"
		? "default"
		: known.includes("auto")
			? "auto"
			: "accept-edits";

/** In Auto, Gemini checks its own commands and lets safe ones through. It can't check those of another program. */
const usesFastsh = (mode: AccessMode) => mode !== "auto";

const isLimit = (problem: string) =>
	/\b429\b|quota|resource.?exhausted|rate.?limit|usage limit/i.test(problem);

/** Its own commands that make sense in a Thread. The app has others itself, such as shortening. */
const commands: Record<string, string> = {
	goal: "<what has to be true>",
	plan: "<what to plan>",
	"grill-me": "<your plan>",
	learn: "",
};
const unusedCommands = new Set(["compact", "schedule", "browser", "usage"]);

/** Where a skill comes from. Antigravity doesn't say it. */
function sourceOf(name: string, folder: string): Skill["source"] {
	const home = homedir();
	const has = (...path: string[]) => existsSync(join(...path, name));
	if (
		has(folder, ".agents", "skills") ||
		has(folder, ".agent", "skills") ||
		has(folder, ".gemini", "skills")
	) {
		return "project";
	}
	if (
		has(home, ".gemini", "config", "skills") ||
		has(home, ".gemini", "antigravity-cli", "skills") ||
		has(home, ".gemini", "skills") ||
		has(home, ".agents", "skills")
	) {
		return "personal";
	}
	const plugins = join(home, ".gemini", "config", "plugins");
	const isInPlugin =
		existsSync(plugins) &&
		readdirSync(plugins).some((plugin) => has(plugins, plugin, "skills"));
	return isInPlugin ? "plugin" : "built-in";
}

/** It keeps a conversation open for a moment after it was closed. */
const LETS_GO_WITHIN = 60_000;

/** How long it may take to say what skills there are. */
const LISTS_WITHIN = 5000;

/** Gemini itself: one process for all its Threads, started when it's first needed. */
class Gemini implements AgentProvider {
	#server: Promise<GeminiServer> | undefined;

	constructor(
		private readonly antigravity: Pick<Antigravity, "limits" | "windows">,
	) {}

	server() {
		if (!this.#server) {
			const starting = GeminiServer.start(() => {
				if (this.#server === starting) this.#server = undefined;
			});
			this.#server = starting;
			starting.catch(() => {
				if (this.#server === starting) this.#server = undefined;
			});
		}
		return this.#server;
	}

	open(options: AgentOptions) {
		return new GeminiSession(this, options);
	}

	async discover(folder: string): Promise<Discovery> {
		if (!hasGemini()) return { signedIn: false, models: [], usage: null };
		const server = await this.server();
		try {
			// Only a conversation says what models there are.
			const opened = await server.request<Opened>("session/new", {
				cwd: folder,
				mcpServers: [],
			});
			server.unfollow(opened.sessionId);
			void this.end(server, opened.sessionId);
			this.forget(opened.sessionId);
			return {
				signedIn: true,
				models: toModels(opened),
				usage: await this.usage(),
			};
		} catch (error) {
			if (error instanceof GeminiError && error.isSignedOut) {
				return { signedIn: false, models: [], usage: null };
			}
			throw error;
		}
	}

	usage(): Promise<UsageNews | null> {
		return this.antigravity.limits();
	}

	/** When a limit that was reached is over. */
	get resetsAt() {
		return freeAt(this.antigravity.windows);
	}

	async end(server: GeminiServer, sessionId: string) {
		await server.request("session/close", { sessionId }).catch(() => {});
		server.unfollow(sessionId);
	}

	async skills(folder: string): Promise<Skill[]> {
		const server = await this.server();
		const { sessionId } = await server.request<Opened>("session/new", {
			cwd: folder,
			mcpServers: [],
		});
		type Listed = {
			name: string;
			description: string;
			input?: { hint?: string };
		};
		try {
			const found = await new Promise<Listed[]>((resolve) => {
				const timer = setTimeout(() => resolve([]), LISTS_WITHIN);
				server.follow(sessionId, {
					onUpdate: (update) => {
						if (update.sessionUpdate !== "available_commands_update") return;
						clearTimeout(timer);
						resolve(update.availableCommands as Listed[]);
					},
					onRequest: async () => {
						throw new Error("This isn't supported here.");
					},
					onExit: () => {
						clearTimeout(timer);
						resolve([]);
					},
				});
			});
			return found
				.filter(({ name }) => !unusedCommands.has(name))
				.map(({ name, description }): Skill => {
					const hint = commands[name];
					return hint === undefined
						? {
								kind: "skill",
								name,
								about: description,
								source: sourceOf(name, folder),
							}
						: {
								kind: "command",
								name,
								about: description,
								source: "built-in",
								...(hint && { hint }),
							};
				});
		} finally {
			void this.end(server, sessionId);
			this.forget(sessionId);
		}
	}

	async servers(folder: string): Promise<McpServer[]> {
		return Object.entries(serversOf("gemini", folder))
			.filter(([, server]) => !(server as { disabled?: boolean }).disabled)
			.map(([name]) => ({ name, source: "personal" }));
	}

	history(_folder: string, sessionId: string) {
		return geminiHistory(sessionId);
	}

	tools(folder: string) {
		return geminiTools(folder);
	}

	fork(folder: string, sessionId: string, cut: Cut | null) {
		return forkGemini(() => this.server(), folder, sessionId, cut);
	}

	/** Conversations nobody will look at. */
	readonly #unwanted = new Set<string>();
	#tidying: ReturnType<typeof setTimeout> | undefined;

	/** Takes it out of the user's own list, once Gemini really let go of it. */
	forget(sessionId: string) {
		if (!isConversation(sessionId)) return;
		this.#unwanted.add(sessionId);
		this.#tidying ??= setTimeout(() => void this.#tidy(), LETS_GO_WITHIN);
		this.#tidying.unref?.();
	}

	async #tidy() {
		clearTimeout(this.#tidying);
		this.#tidying = undefined;
		const ids = [...this.#unwanted];
		this.#unwanted.clear();
		await forgetGemini(ids).catch(() => {});
	}

	close() {
		void this.#tidy();
		this.#server?.then(
			(server) => server.close(),
			() => {},
		);
	}
}

type Pending = { approval: Approval; answer: (answer: Answer) => void };

type Child = {
	transcript: Transcript;
	title: string;
	isWorking: boolean;
	/** How many of its steps were read. */
	seen: number;
	/** Calls whose result comes in a later step, in the same order. */
	open: GeminiCall[];
};

/** After this long, a stop that nothing answers counts as one. */
const STOPS_WITHIN = 10_000;
/** A message can only be added once Gemini works on the one before. */
const BEGINS_WITHIN = 20_000;
const LOOKS_AT_CHILDREN = 800;
/** It goes on by itself at times, and doesn't say when it's through. */
const QUIET_FOR = 2000;
/** Checks in a row in which it did nothing. Then nothing more will come of it. */
const MOST_IDLE_CHECKS = 3;

const goalCheck = "goal_check";

class GeminiSession implements AgentSession, GeminiListener {
	readonly #main: Transcript;
	/** Gemini's own sub-agents, by their conversation. */
	readonly #children = new Map<string, Child>();
	#looking: ReturnType<typeof setInterval> | undefined;
	readonly #pending: Pending[] = [];
	/** What the user said yes to for the whole Thread. */
	readonly #always = new Set<string>();
	readonly #denied = new Set<string>();
	#settings: AgentSettings;
	#applied: Partial<AgentSettings> = {};
	#session: Promise<{ server: GeminiServer; id: string }> | undefined;
	#sessionId: string | undefined;
	#modes: string[] = [];
	#efforts: string[] = [];
	/** What a copied conversation begins with. */
	#earlier: string | undefined;
	/** Messages reach Gemini in the order they were sent. */
	#line: Promise<unknown> = Promise.resolve();
	/** Each message is a request that's open until its turn is over. The newest one says how it went. */
	#newest = 0;
	#began: () => void = () => {};
	#isWorking = false;
	/** It went on by itself, without a message. */
	#isAlone = false;
	#aloneTimer: ReturnType<typeof setTimeout> | undefined;
	#isStopping = false;
	#isClosed = false;
	readonly #calls = new Map<string, GeminiCall>();
	readonly #texts = new Map<string, string>();
	/** Steps of tools that take longer than Gemini waits, by the name the app gave the call. */
	readonly #late = new Map<string, string>();
	/** Which servers it has, for telling them apart in the names of tools. */
	#servers: string[] = [];
	/** The user turned those off, or the app does it better. */
	#blocked = new Set<string>();
	#hasFastsh = false;
	#goal: Goal | null;
	#wasChecked = false;
	#idleChecks = 0;
	#stepsSinceCheck = 0;
	readonly #jobs = openJobLink({
		changed: (jobs) => this.tell({ type: "jobs", from: "shell", jobs }),
		done: (text) => this.tell({ type: "report", text }),
	});
	readonly #host: ReturnType<typeof openToolHost>;

	constructor(
		private readonly gemini: Gemini,
		private readonly options: AgentOptions,
	) {
		this.#settings = options;
		this.#goal = options.goal ?? null;
		this.#main = new Transcript((item, final) =>
			options.onEvent({ type: "item", item, final }),
		);
		const hasGoals = options.tools.some(({ name }) => name === "goal");
		this.#host = openToolHost({
			tools: [
				// It asks with its own tool, which can wait for as long as it takes.
				...options.tools.filter(({ name }) => name !== ASK),
				...(hasGoals ? [this.#checkTool()] : []),
			],
			onMisuse: options.onMisuse,
			remind: options.remind,
		});
	}

	tell(event: Parameters<AgentOptions["onEvent"]>[0]) {
		if (!this.#isClosed) this.options.onEvent(event);
	}

	// Messages

	send(message: AgentMessage) {
		this.#isStopping = false;
		this.#isWorking = true;
		this.#next(async () => {
			const parts = await this.#withGoal(message);
			if (!parts) {
				this.#end({ type: "done" });
				return;
			}
			await this.#prepare();
			await this.#prompt(this.#toInput({ ...message, parts }));
		});
	}

	/** The user may set a goal with "/goal", as with Claude. Null when there's nothing else to do. */
	async #withGoal({ parts }: AgentMessage) {
		const [first, ...rest] = parts;
		if (first?.type !== "text") return parts;
		const goal = first.text.match(/^\/goal(?:\s+([\s\S]+))?$/)?.[1]?.trim();
		if (goal === undefined) return parts;
		if (/^(clear|stop|off|reset|none|cancel)$/i.test(goal)) {
			await this.setGoal(null);
			return null;
		}
		await this.setGoal(goal);
		return [
			{ type: "text" as const, text: `Work until this is true: ${goal}` },
			...rest,
		];
	}

	#next(run: () => Promise<void>) {
		const start = () => (this.#isClosed ? undefined : run());
		this.#line = this.#line.then(start).catch((error: Error) => {
			this.#end(this.#toProblem(error));
		});
	}

	/** Everything's as the next turn needs it. */
	async #prepare() {
		const isRunning = this.#calls.size > 0;
		if (
			this.#session &&
			!isRunning &&
			this.options.fastsh &&
			this.#hasFastsh !== usesFastsh(this.#settings.accessMode)
		) {
			// Which servers it has is only settled when it's opened.
			await this.#leave();
		}
		await this.#open();
		await this.#apply();
	}

	#toInput({ parts }: AgentMessage): Json[] {
		const earlier = this.#earlier;
		this.#earlier = undefined;
		const skills = parts.flatMap((part) =>
			part.type === "skill" ? part.name : [],
		);
		return [
			...(earlier ? [{ type: "text", text: earlier }] : []),
			...parts.flatMap((part): Json[] =>
				part.type === "text"
					? [{ type: "text", text: part.text }]
					: part.type === "image"
						? [{ type: "image", mimeType: part.mediaType, data: part.data }]
						: [],
			),
			...(skills.length > 0
				? [
						{
							type: "text",
							text: `[The user tagged ${skills.length === 1 ? "this skill" : "these skills"}: ${skills.join(", ")}. Read ${skills.length === 1 ? "its" : "their"} SKILL.md first, and follow it.]`,
						},
					]
				: []),
		];
	}

	/** Comes back once Gemini works on it, so the next message can be added to the same turn. */
	async #prompt(prompt: Json[], over = (end: TurnEnd) => this.#finish(end)) {
		const { server, id: sessionId } = await this.#open();
		// The turn this was meant for may have ended just now.
		if (!this.#isWorking) {
			this.#isWorking = true;
			this.tell({ type: "start" });
		}
		this.#stopBeingAlone();
		this.#newest += 1;
		const mine = this.#newest;
		const began = new Promise<void>((resolve) => {
			this.#began = resolve;
		});
		const timer = setTimeout(this.#began, BEGINS_WITHIN);
		const settle = (end: TurnEnd) => {
			clearTimeout(timer);
			this.#began();
			// A newer message goes on with the same turn.
			if (mine === this.#newest && this.#isWorking) over(end);
		};
		server
			.request<{ stopReason?: string }>("session/prompt", { sessionId, prompt })
			.then(
				({ stopReason }) => settle(toEnd(stopReason)),
				(error: Error) => settle(this.#toProblem(error)),
			);
		await began;
	}

	shorten(next?: AgentMessage) {
		this.#isStopping = false;
		this.#isWorking = true;
		this.#next(async () => {
			await this.#prepare();
			this.tell({ type: "shortening" });
			const { promise, resolve } = Promise.withResolvers<TurnEnd>();
			await this.#prompt([{ type: "text", text: "/compact" }], resolve);
			const end = await promise;
			if (end.type !== "done") {
				this.#end(end);
				return;
			}
			this.#main.add({
				id: randomUUID(),
				kind: "notice",
				at: Date.now(),
				notice: "shortened",
			});
			if (next && !this.#isStopping) await this.#prompt(this.#toInput(next));
			else this.#end({ type: "done" });
		});
	}

	// The conversation

	#open() {
		if (!this.#session) {
			const opening = this.#start();
			this.#session = opening;
			opening.catch(() => {
				if (this.#session === opening) this.#session = undefined;
			});
		}
		return this.#session;
	}

	async #start() {
		const { folder, tools, isBare, withoutServers = [] } = this.options;
		const server = await this.gemini.server();
		const known = this.#sessionId ?? this.options.sessionId ?? undefined;
		const isCopy = known !== undefined && readCopy(known) !== null;
		if (isCopy) this.#earlier = await readEarlier(known);
		const isKnown = known !== undefined && !isCopy;

		const fastsh =
			usesFastsh(this.#settings.accessMode) || this.options.fastsh === undefined
				? this.options.fastsh
				: null;
		const shells = planShells("gemini", folder, fastsh);
		this.#hasFastsh = shells.launches.size > 0;
		const theirs = Object.keys(serversOf("gemini", folder));
		this.#blocked = new Set([
			...studioServers("gemini", folder, tools),
			...withoutServers,
			...shells.off,
		]);
		const stdio = [
			...Object.entries(this.options.servers ?? {}).map(
				([name, { command, args }]) => ({ name, command, args, env: [] }),
			),
			...[...shells.launches].map(([name, launch]) => ({
				name,
				...relayCommand(launch),
				env: Object.entries({
					...launch.env,
					[JOBS_AT]: this.#jobs.url,
				}).map(([key, value]) => ({ name: key, value })),
			})),
		]
			// The user's own one is there already, and two can't have the same name.
			.filter(({ name }) => !theirs.includes(name));
		const mcpServers = isBare ? [] : [...this.#host.servers, ...stdio];
		this.#servers = [...theirs, ...mcpServers.map(({ name }) => name)];

		const off = theirs.filter((name) => this.#blocked.has(name));
		const append = isBare
			? BARE
			: [
					instructionsFor(
						{ ...this.options, fastsh: this.#hasFastsh ? fastsh : null },
						"ask_question",
					),
					off.length > 0 &&
						`These MCP servers are turned off here, and calls to them are refused: ${off.join(", ")}.`,
				]
					.filter(Boolean)
					.join("\n\n");
		const opened = await server.request<Opened>(
			isKnown ? "session/resume" : "session/new",
			{
				...(isKnown && { sessionId: known }),
				cwd: folder,
				mcpServers,
				_meta: {
					antigravity: {
						systemPrompt: { append },
						eagerMcpServers: [APP_SERVER, ...shells.launches.keys()],
					},
				},
			},
		);
		const id = opened.sessionId ?? known;
		this.#sessionId = id;
		this.#applied = {};
		this.#modes = (opened.modes?.availableModes ?? []).map(({ id }) => id);
		this.#hearOptions(opened.configOptions);
		if (this.#isClosed) {
			void this.gemini.end(server, id);
			throw new Error("Closed.");
		}
		server.follow(id, this);
		this.tell({ type: "session", id });
		return { server, id };
	}

	/** Lets go of the conversation. The next message opens it again. */
	async #leave() {
		const session = await this.#session?.catch(() => undefined);
		this.#session = undefined;
		if (session) await this.gemini.end(session.server, session.id);
	}

	#hearOptions(options: ConfigOption[] | undefined) {
		if (!options) return;
		this.#efforts = (optionOf(options, "thought_level")?.options ?? []).map(
			({ value }) => value,
		);
	}

	async #apply() {
		const session = this.#session;
		if (!session) return;
		const { server, id: sessionId } = await session;
		const { model, effort, accessMode } = this.#settings;
		const set = async (configId: string, value: string) => {
			const { configOptions } = await server.request<Opened>(
				"session/set_config_option",
				{ sessionId, configId, value },
			);
			this.#hearOptions(configOptions);
		};
		// Also when it says it has that one already: it may not have loaded it yet.
		if (this.#applied.model !== model) {
			await set("model", toValue(model));
			// The effort belongs to the model.
			this.#applied = { ...this.#applied, model, effort: undefined };
		}
		if (this.#applied.effort !== effort && this.#efforts.includes(effort)) {
			await set("thought_level", effort);
			this.#applied = { ...this.#applied, effort };
		}
		if (this.#applied.accessMode !== accessMode) {
			await server.request("session/set_mode", {
				sessionId,
				modeId: toMode(accessMode, this.#modes),
			});
			this.#applied = { ...this.#applied, accessMode };
		}
	}

	async configure(settings: AgentSettings) {
		this.#settings = settings;
		// The rest of this turn already uses them, as far as it can.
		if (this.#isWorking) await this.#apply().catch(() => {});
	}

	// Ending

	stopJob(id: string) {
		this.#jobs.stop(id);
	}

	async stop() {
		this.#isStopping = true;
		this.#jobs.stopAll();
		for (const { approval } of [...this.#pending]) {
			this.answer(approval.id, "deny");
		}
		this.#began();
		// The turn may still be starting. While it's shortening, the line only goes on once that's over.
		await Promise.race([this.#line, Bun.sleep(1000)]);
		if (!this.#isWorking) return;
		const session = await this.#session?.catch(() => undefined);
		if (!session) {
			this.#end({ type: "stopped" });
			return;
		}
		session.server.notify("session/cancel", { sessionId: session.id });
		if (this.#isAlone) {
			this.#end({ type: "stopped" });
			return;
		}
		const mine = this.#newest;
		setTimeout(() => {
			if (!this.#isWorking || this.#newest !== mine || this.#isClosed) return;
			this.#newest += 1;
			this.#end({ type: "stopped" });
			void this.#leave();
		}, STOPS_WITHIN);
	}

	close() {
		if (this.#isClosed) return;
		const wasWorking = this.#isWorking;
		this.#jobs.close();
		this.#host.close();
		for (const id of this.#children.keys()) this.#endChild(id, "stopped");
		this.#isClosed = true;
		clearInterval(this.#looking);
		clearTimeout(this.#aloneTimer);
		this.#began();
		this.#main.close();
		for (const pending of this.#pending.splice(0)) pending.answer("deny");
		void this.#session
			?.then(async ({ server, id }) => {
				if (wasWorking) server.notify("session/cancel", { sessionId: id });
				await this.gemini.end(server, id);
				if (this.options.isBare) this.gemini.forget(id);
			})
			.catch(() => {});
	}

	onExit(detail: string) {
		this.#session = undefined;
		if (this.#isWorking) this.#end({ type: "failed", detail });
	}

	#toProblem(error: Error): TurnEnd {
		if (this.#isStopping) return { type: "stopped" };
		if (error instanceof GeminiError && error.isSignedOut) {
			return { type: "signed-out" };
		}
		return isLimit(error.message)
			? { type: "limit", resetsAt: this.gemini.resetsAt }
			: { type: "failed", detail: error.message };
	}

	/** The turn is over, unless there's a goal that isn't reached. */
	#finish(end: TurnEnd) {
		if (end.type !== "done" || !this.#goal || this.#isStopping) {
			this.#end(end);
			return;
		}
		if (this.#stepsSinceCheck > 0) this.#idleChecks = 0;
		else if (this.#wasChecked) this.#idleChecks += 1;
		this.#stepsSinceCheck = 0;
		// Others work for it, and wake it up when they're done. Or it doesn't get any further.
		if (this.options.isHelped?.() || this.#idleChecks >= MOST_IDLE_CHECKS) {
			this.#idleChecks = 0;
			this.#wasChecked = false;
			this.#end(end);
			return;
		}
		this.#wasChecked = true;
		const { text } = this.#goal;
		this.#next(() =>
			this.#prompt([
				{
					type: "text",
					text: `[From Kubyx Studio, not the user] This Thread has a goal: “${text}”

Is it true now, going by what this conversation shows and not by what you believe? Call ${goalCheck} before anything else, and be strict. When something is missing, go on with the work right after it. When it's true, end your turn without another message.`,
				},
			]),
		);
	}

	#end(end: TurnEnd) {
		this.#stopBeingAlone();
		this.#finishTexts();
		this.#main.end();
		this.#calls.clear();
		this.#late.clear();
		this.#denied.clear();
		for (const id of this.#children.keys()) {
			this.#endChild(id, end.type === "done" ? "done" : "stopped");
		}
		clearInterval(this.#looking);
		this.#looking = undefined;
		for (const pending of this.#pending.splice(0)) pending.answer("deny");
		this.#isWorking = false;
		this.#isStopping = false;
		this.tell({ type: "end", end });
		void this.gemini
			.usage()
			.then((usage) => usage && this.tell({ type: "usage", usage }))
			.catch(() => {});
	}

	// The goal

	/** Gemini has goals too, but doesn't say how they stand. So the app keeps it, and asks after each turn. */
	async setGoal(text: string | null) {
		if (text === null && !this.#goal) return;
		this.#goal = text
			? { text, setAt: Date.now(), checks: 0, reason: null }
			: null;
		this.#idleChecks = 0;
		this.#wasChecked = false;
		this.#note(text ? "goal-set" : "goal-cleared");
		this.tell({ type: "goal", goal: this.#goal });
	}

	#note(notice: "goal-set" | "goal-reached" | "goal-cleared", detail?: string) {
		this.#main.add({
			id: randomUUID(),
			kind: "notice",
			at: Date.now(),
			notice,
			...(detail && { detail: detail.slice(0, 2000) }),
		});
	}

	#checkTool = () =>
		defineTool({
			name: goalCheck,
			description:
				"Says how the goal of this Thread stands. Only call it when Kubyx Studio asks you to.",
			input: {
				reached: z
					.boolean()
					.describe("True only when all of it is true and was checked."),
				why: z
					.string()
					.trim()
					.max(1000)
					.describe(
						"What shows that it's reached, or what's still missing. One or two sentences, for the user.",
					),
			},
			run: async ({ reached, why }) => {
				if (!this.#goal) return "This Thread has no goal anymore.";
				if (reached) {
					this.#goal = null;
					this.#note("goal-reached", why);
					this.tell({ type: "goal", goal: null });
					return "The goal is reached. End your turn now.";
				}
				this.#goal = {
					...this.#goal,
					checks: this.#goal.checks + 1,
					reason: why,
				};
				this.tell({ type: "goal", goal: this.#goal });
				return "Then go on with the work now. When only the user can do what's missing, say so in your last message and end your turn.";
			},
		});

	// What it does

	onUpdate(update: Json & { sessionUpdate: string }) {
		if (this.#isClosed) return;
		const kind = update.sessionUpdate;
		if (kind === "usage_update") {
			const { used, size } = update as { used?: number; size?: number };
			if (!used) return;
			this.#began();
			this.tell({ type: "tokens", used, limit: size ?? 1_048_576 });
			if (this.#isAlone && this.#calls.size === 0) this.#endSoon();
			return;
		}
		if (kind === "agent_thought_chunk") {
			this.#began();
			return;
		}
		if (kind === "agent_message_chunk") {
			const { messageId, content } = update as {
				messageId?: string;
				content?: { type: string; text?: string };
			};
			if (content?.type !== "text" || !content.text) return;
			this.#wakeUp();
			this.#began();
			const id = messageId ?? "text";
			// The one before is complete.
			if (!this.#texts.has(id)) this.#finishTexts();
			this.#texts.set(id, (this.#texts.get(id) ?? "") + content.text);
			this.#main.write(id, content.text);
			return;
		}
		if (kind === "tool_call" || kind === "tool_call_update") {
			if (kind === "tool_call") this.#wakeUp();
			this.#began();
			this.#handleCall(update as unknown as GeminiCall);
		}
	}

	/** Something it left running is over, and it goes on without a message. */
	#wakeUp() {
		if (this.#isAlone) clearTimeout(this.#aloneTimer);
		if (this.#isWorking || this.#isStopping) return;
		this.#isWorking = true;
		this.#isAlone = true;
		this.tell({ type: "start" });
	}

	#endSoon() {
		clearTimeout(this.#aloneTimer);
		this.#aloneTimer = setTimeout(() => {
			if (this.#isAlone) this.#finish({ type: "done" });
		}, QUIET_FOR);
	}

	#stopBeingAlone() {
		clearTimeout(this.#aloneTimer);
		this.#isAlone = false;
	}

	#finishTexts() {
		for (const [id, text] of this.#texts) {
			// Later parts of an answer begin with empty lines.
			this.#main.finishText(
				id,
				withPlainLinks(text, this.options.folder).trimStart(),
			);
		}
		this.#texts.clear();
	}

	#handleCall(update: GeminiCall) {
		const { toolCallId: id } = update;
		// One of a sub-agent. Its own notes say more.
		if (/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}:/i.test(id)) return;
		const call = { ...this.#calls.get(id), ...update };
		const isOver = call.status === "completed" || call.status === "failed";
		const mcp = toMcp(call, this.#servers);
		if (isOver) this.#calls.delete(id);
		else this.#calls.set(id, call);
		if (!isOver && mcp?.tool !== goalCheck) this.#finishTexts();

		if (call.name === "update_steps") {
			const steps = toTrail(call);
			if (isOver && steps.length > 0) this.tell({ type: "trail", steps });
			return;
		}
		if (mcp && isAppServer(mcp.server) && mcp.tool === WAIT) {
			if (isOver) this.#hearLate(String(mcp.input.call ?? ""), call);
			return;
		}
		if (call.name === "invoke_subagent" && isOver) {
			void this.#startChild(call);
			return;
		}
		const action = toGeminiAction(call, this.options.folder, this.#servers);
		if (!action) return;
		if (!this.#main.has(id)) {
			// An update that comes after its turn ended.
			if (!this.#isWorking) return;
			this.#stepsSinceCheck += 1;
			this.#main.start(id, action);
		}
		if (!isOver) return;
		const late = stillRunning(outputOf(call));
		if (late && mcp && isAppServer(mcp.server)) {
			this.#late.set(late, id);
			this.#calls.set(id, call);
			return;
		}
		this.#finishCall(call);
	}

	#finishCall(call: GeminiCall) {
		const { toolCallId: id } = call;
		const { folder } = this.options;
		const action = toGeminiAction(call, folder, this.#servers);
		if (!action) return;
		const result = toGeminiResult(call, action, folder);
		this.#main.finish(id, {
			...result,
			status: this.#denied.delete(id)
				? "skipped"
				: this.#isStopping && result.status === "failed"
					? "stopped"
					: result.status,
		});
	}

	/** It went on waiting for a tool, and now that one may be done. */
	#hearLate(name: string, { rawOutput, content, status }: GeminiCall) {
		const id = this.#late.get(name);
		const call = id && this.#calls.get(id);
		if (!call || stillRunning(outputOf({ toolCallId: "", rawOutput }))) return;
		this.#late.delete(name);
		this.#calls.delete(id);
		this.#finishCall({ ...call, rawOutput, content, status });
	}

	// Sub-agents

	async #startChild(call: GeminiCall) {
		const { toolCallId: stepId, rawInput = {}, status } = call;
		const title = String(rawInput.Role ?? "") || "Subagent";
		const { sessionId = "" } = { sessionId: this.#sessionId };
		let found: ReturnType<typeof readChildren>[number] | undefined;
		for (
			let tries = 0;
			status === "completed" && !found && tries < 10;
			tries += 1
		) {
			const free = readChildren(sessionId).filter(
				({ id }) => !this.#children.has(id),
			);
			// Those from before this session was opened are older.
			found = free.findLast(({ role }) => role === title) ?? free.at(-1);
			if (!found) await Bun.sleep(200);
		}
		if (this.#isClosed) return;
		this.#main.finish(stepId, {
			status: found ? "done" : "failed",
			action: {
				type: "delegate",
				about: title,
				...(found && { threadId: found.id }),
			},
			...(!found && { error: outputOf(call) }),
		});
		if (!found || !this.#isWorking) return;
		const { id } = found;
		this.#children.set(id, {
			transcript: new Transcript((item, final) =>
				this.#tellAbout(id, { type: "item", item, final }),
			),
			title,
			isWorking: true,
			seen: 0,
			open: [],
		});
		this.#tellAbout(id, {
			type: "started",
			title,
			...(typeof rawInput.Prompt === "string" && { task: rawInput.Prompt }),
		});
		this.#looking ??= setInterval(() => void this.#look(), LOOKS_AT_CHILDREN);
	}

	#isLooking = false;
	async #look() {
		if (this.#isLooking) return;
		this.#isLooking = true;
		try {
			for (const id of this.#children.keys()) await this.#readChild(id);
		} finally {
			this.#isLooking = false;
		}
	}

	async #readChild(id: string) {
		const child = this.#children.get(id);
		const steps = await readGeminiSteps(id).catch(() => []);
		if (!child || this.#isClosed || !this.#isWorking) return;
		const { folder } = this.options;
		const { transcript } = child;
		for (const step of steps.slice(child.seen)) {
			if (step.type === "PLANNER_RESPONSE") {
				if (step.content?.trim()) {
					transcript.finishText(
						String(step.step_index),
						withPlainLinks(step.content, folder),
					);
				}
				for (const index of (step.tool_calls ?? []).keys()) {
					const call = toChildCall(step, index);
					if (!call) continue;
					child.open.push(call);
					const action = toGeminiAction(call, folder, this.#servers);
					if (action) transcript.start(call.toolCallId, action);
				}
				if (!step.tool_calls?.length) this.#endChild(id, "done");
			} else if (step.source === "MODEL") {
				const call = child.open.shift();
				const action = call && toGeminiAction(call, folder, this.#servers);
				if (!call || !action) continue;
				const result = toGeminiResult(
					{
						...call,
						rawOutput: resultOf(step),
						status: /ERROR|FAIL|CANCEL/.test(step.status)
							? "failed"
							: "completed",
					},
					action,
					folder,
				);
				transcript.finish(call.toolCallId, result);
			} else if (child.seen > 0 && !child.isWorking) {
				// It was given something else to do.
				child.isWorking = true;
				this.#tellAbout(id, { type: "started", title: child.title });
			}
		}
		child.seen = steps.length;
	}

	#endChild(id: string, result: "done" | "stopped") {
		const child = this.#children.get(id);
		if (!child?.isWorking) return;
		child.isWorking = false;
		child.transcript.end();
		this.#tellAbout(id, { type: "ended", result });
	}

	#tellAbout(id: string, event: SubagentEvent) {
		this.tell({ type: "subagent", id, event });
	}

	// Asking the user

	answer(approvalId: string, answer: Answer) {
		const index = this.#pending.findIndex(
			({ approval }) => approval.id === approvalId,
		);
		const [pending] = index < 0 ? [] : this.#pending.splice(index, 1);
		pending?.answer(answer);
		this.#sendApproval();
	}

	async onRequest(method: string, params: Json): Promise<unknown> {
		if (method === "session/request_permission") return this.#permit(params);
		if (method === "elicitation/create") return this.#fillForm(params);
		throw new Error("This isn't supported here.");
	}

	async #permit({ toolCall, options }: Json) {
		const call = toolCall as GeminiCall;
		const choices = (options ?? []) as { optionId: string; kind: string }[];
		const choose = (isAllowed: boolean) => {
			const option =
				choices.find(
					({ kind }) => kind === (isAllowed ? "allow_once" : "reject_once"),
				) ??
				choices.find(({ kind }) =>
					kind.startsWith(isAllowed ? "allow" : "reject"),
				);
			if (!isAllowed) this.#denied.add(call.toolCallId);
			return {
				outcome: option
					? { outcome: "selected", optionId: option.optionId }
					: { outcome: "cancelled" },
			};
		};
		const mcp = toMcp(call, this.#servers);
		if (mcp && isAppServer(mcp.server)) return choose(true);
		if (this.options.isBare || (mcp && this.#blocked.has(mcp.server))) {
			return choose(false);
		}
		if (this.#settings.accessMode === "full") return choose(true);
		const request = toGeminiRequest(call, this.options.folder, this.#servers);
		const kind = sameKind(request);
		if (this.#always.has(kind)) return choose(true);
		const reason = call.rawInput?.toolSummary;
		const answer = await this.#ask(call.toolCallId, {
			request,
			...(typeof reason === "string" && { reason }),
			canAlwaysAllow: true,
		});
		if (answer === "always") this.#always.add(kind);
		return choose(answer !== "deny");
	}

	/** Its own questions, which the user sees like those of every other agent. */
	async #fillForm({ toolCallId, requestedSchema }: Json) {
		const id = String(toolCallId ?? randomUUID());
		const { questions, fill } = readForm(requestedSchema);
		const tool = this.options.tools.find(({ name }) => name === ASK);
		if (!tool || questions.length === 0) return { action: "decline" };
		this.#finishTexts();
		const input = {
			questions: questions.map(({ question, options, isMulti }) => ({
				question,
				options,
				several: isMulti,
			})),
		};
		const action = toAppAction(ASK, input);
		if (action) this.#main.start(id, action);
		const said = await tool.run(input);
		const answers = readAnswers(typeof said === "string" ? said : said.text);
		if (action?.type === "ask") {
			this.#main.finish(id, {
				status: answers ? "done" : "skipped",
				action: answers ? { ...action, answers } : action,
			});
		}
		return answers
			? { action: "accept", content: fill(answers) }
			: { action: "decline" };
	}

	/** Waits for the user. Its step shows it too. */
	#ask(stepId: string, approval: Omit<Approval, "id">): Promise<Answer> {
		return new Promise((resolve) => {
			this.#pending.push({
				approval: { id: randomUUID(), ...approval },
				answer: (answer) => {
					if (answer !== "deny") this.#main.setStatus(stepId, "running");
					resolve(answer);
				},
			});
			this.#main.setStatus(stepId, "needs-you");
			this.#sendApproval();
		});
	}

	#sendApproval() {
		this.tell({
			type: "approval",
			approval: this.#pending[0]?.approval ?? null,
		});
	}
}

const toEnd = (stopReason = "end_turn"): TurnEnd =>
	stopReason === "cancelled"
		? { type: "stopped" }
		: stopReason === "refusal"
			? { type: "failed", detail: "Gemini refused to go on with this." }
			: { type: "done" };

/** It links files as "file:///C:/games/pets/shop.luau#L3". The app opens them by their path. */
export const withPlainLinks = (text: string, folder: string) =>
	text.replace(
		/\]\(file:\/\/(\/[^)\s#]+)(?:#L(\d+)[^)\s]*)?\)/g,
		(whole, path: string, line?: string) => {
			try {
				const plain = shortPath(folder, plainPath(decodeURIComponent(path)));
				return `](${encodeURI(plain)}${line ? `:${line}` : ""})`;
			} catch {
				return whole;
			}
		},
	);

export const openGemini = (
	antigravity: Pick<Antigravity, "limits" | "windows">,
): AgentProvider => new Gemini(antigravity);
