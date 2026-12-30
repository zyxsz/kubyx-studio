import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import {
	type AccessMode,
	type Answer,
	type Approval,
	type Effort,
	efforts,
	type McpServer,
	type Skill,
	type UsageWindow,
} from "@kubyx-studio/api/contract";
import { z } from "zod";
import { isInside, shortPath } from "../files";
import { mediaTypeOf } from "../images/media";
import {
	type AgentMessage,
	type AgentOptions,
	type AgentProvider,
	type AgentSession,
	type AgentSettings,
	type AgentTool,
	BARE,
	type Discovery,
	instructionsFor,
	type SoundFile,
	type SoundTalk,
	type SubagentEvent,
	type ToolResult,
	type TurnEnd,
} from "./agent";
import { APP_NAME, APP_SERVER } from "./app-tools";
import { codexHistory, codexTools, forkCodex } from "./codex-history";
import { type CodexListener, CodexServer, hasCodex } from "./codex-server";
import {
	type CodexItem,
	pictureProblem,
	toAgentTitle,
	toEdit,
	toResult,
	toSteps,
} from "./codex-steps";
import { JOBS_AT, planShells, relayCommand } from "./described-shell";
import type { Cut } from "./history";
import { openJobLink } from "./jobs";
import { studioServers } from "./studio-servers";
import { Transcript } from "./transcript";
import {
	type CodexLimits,
	type CodexResets,
	codexUsage,
	freeAt,
	type UsageNews,
} from "./usage";

type Json = Record<string, unknown>;

type CodexTurn = {
	id: string;
	status: "completed" | "interrupted" | "failed" | "inProgress";
	error: { message: string; codexErrorInfo: unknown } | null;
};

type CodexModel = {
	id: string;
	displayName: string;
	hidden: boolean;
	supportedReasoningEfforts: { reasoningEffort: string }[];
	serviceTiers: { id: string; name: string }[];
};

type CodexSkill = {
	name: string;
	description: string;
	shortDescription?: string;
	interface?: { shortDescription?: string };
	path: string;
	scope: "user" | "repo" | "system" | "admin";
	enabled: boolean;
	pluginId: string | null;
};

/** What Codex calls Fast. */
const FAST = "priority";

/** What each Access Mode lets Codex do by itself. Its own sandbox enforces it. */
function toAccess(mode: AccessMode, folder: string) {
	if (mode === "full") {
		return {
			approvalPolicy: "never",
			sandboxPolicy: { type: "dangerFullAccess" },
		};
	}
	if (mode === "ask") {
		return {
			approvalPolicy: "untrusted",
			sandboxPolicy: { type: "readOnly", networkAccess: false },
		};
	}
	return {
		approvalPolicy: "on-request",
		sandboxPolicy: {
			type: "workspaceWrite",
			writableRoots: [folder],
			networkAccess: false,
			excludeTmpdirEnvVar: false,
			excludeSlashTmp: false,
		},
	};
}

const toTool = ({ name, description, input, rare }: AgentTool) => ({
	type: "function",
	name,
	description,
	inputSchema: z.toJSONSchema(z.object(input)),
	deferLoading: rare !== undefined,
});

/** Codex only waits with loading tools that are in a group. */
function toTools(tools: AgentTool[]) {
	const rare = tools.filter((one) => one.rare);
	return [
		...tools.filter((one) => !one.rare).map(toTool),
		...(rare.length > 0
			? [
					{
						type: "namespace",
						name: APP_SERVER,
						description: `More tools of ${APP_NAME}.`,
						tools: rare.map(toTool),
					},
				]
			: []),
	];
}

const isEffort = (value: string): value is Effort =>
	(efforts as readonly string[]).includes(value);

/** OpenAI keeps a conversation ready for at least this long after each request, and often longer without saying so. */
const CACHED = 30 * 60_000;

/** How long a server on the web gets to say who's signed in. */
const ANSWERS_WITHIN = 8000;

const PICTURES =
	"You make pictures. Call your image generation tool exactly once, with the user's whole description word for word, and with every reference picture they gave you. Don't add ideas of your own, don't look at files, and don't call another tool. Then reply “Done”.";

/** The only model that hears. */
const HEARS = "gpt-6.3-astra";

type SoundLink = {
	mimeType?: string;
	_meta?: { "openai/downloadUrl"?: string };
};

/** Codex itself: one process for all its Threads, started when it's first needed. */
class Codex implements AgentProvider {
	readonly asksLater = true;
	#server: Promise<CodexServer> | undefined;
	#windows: UsageWindow[] = [];
	readonly #sessions = new Set<CodexSession>();
	readonly #skills = new Map<string, CodexSkill[]>();

	server() {
		if (!this.#server) {
			const starting = CodexServer.start(() => {
				if (this.#server === starting) this.#server = undefined;
			});
			this.#server = starting;
			starting.then(
				(server) =>
					server.watch((method, params) => this.#hear(method, params)),
				() => {
					if (this.#server === starting) this.#server = undefined;
				},
			);
		}
		return this.#server;
	}

	open(options: AgentOptions) {
		const session = new CodexSession(this, options, () =>
			this.#sessions.delete(session),
		);
		this.#sessions.add(session);
		return session;
	}

	async discover(): Promise<Discovery> {
		if (!hasCodex()) return { signedIn: false, models: [], usage: null };
		const server = await this.server();
		const [{ account }, { data }] = await Promise.all([
			server.request<{ account: unknown }>("account/read", {}),
			server.request<{ data: CodexModel[] }>("model/list", {}),
		]);
		const usage = await this.usage();
		return {
			signedIn: account !== null,
			models: data
				.filter(({ hidden }) => !hidden)
				.map((model) => ({
					id: model.id,
					provider: "codex" as const,
					// "GPT-6.3-Astra" as "GPT-6.3 Astra".
					name: model.displayName.replace(/^(GPT-[\d.]+)-/, "$1 "),
					efforts: model.supportedReasoningEfforts
						.map(({ reasoningEffort }) => reasoningEffort)
						.filter(isEffort),
					hasFast: model.serviceTiers.some(({ id }) => id === FAST),
				})),
			usage,
		};
	}

	async skills(folder: string): Promise<Skill[]> {
		const found = await this.#findSkills(folder);
		return found.map((skill) => ({
			kind: "skill",
			name: skill.name,
			about:
				skill.interface?.shortDescription ??
				skill.shortDescription ??
				skill.description,
			source: skill.pluginId
				? "plugin"
				: ({
						repo: "project",
						user: "personal",
						system: "built-in",
						admin: "built-in",
					}[skill.scope] as Skill["source"]),
		}));
	}

	/** Of most, only their names. Codex would wait long for the ones that never start. */
	async servers(folder: string): Promise<McpServer[]> {
		const server = await this.server();
		const { config } = await server.request<{
			config: {
				mcp_servers?: Record<
					string,
					{
						enabled?: boolean;
						url?: string | null;
						bearer_token_env_var?: string | null;
					}
				>;
			};
		}>("config/read", { cwd: folder });
		return Promise.all(
			Object.entries(config.mcp_servers ?? {})
				// The user already turned those off in Codex.
				.filter(([, { enabled }]) => enabled !== false)
				.map(async ([name, { url, bearer_token_env_var: token }]) => ({
					name,
					source: "personal" as const,
					...(url && !token && (await this.#lookAtServer(server, name))),
				})),
		);
	}

	/** Whether the user is signed in to one that's on the web. */
	async #lookAtServer(
		server: CodexServer,
		name: string,
	): Promise<Partial<McpServer>> {
		const found = await Promise.race([
			server
				.request<{
					data: {
						name: string;
						authStatus: string;
						tools: Record<string, unknown>;
					}[];
				}>("mcpServerStatus/list", {
					detail: "toolsAndAuthOnly",
					serverName: name,
				})
				.then(({ data }) => data.find((one) => one.name === name))
				.catch(() => undefined),
			Bun.sleep(ANSWERS_WITHIN).then(() => undefined),
		]);
		// It still may have accounts.
		if (!found) return { signIn: "app" };
		const { authStatus, tools } = found;
		const count = Object.keys(tools ?? {}).length;
		return {
			...(count > 0 && { tools: count }),
			...(authStatus === "notLoggedIn" && { problem: "sign-in" }),
			...(authStatus !== "unsupported" &&
				authStatus !== "bearerToken" && { signIn: "app" }),
		};
	}

	async signIn(
		_folder: string,
		name: string,
		onUrl: (url: string) => void,
		signal: AbortSignal,
	) {
		const server = await this.server();
		const { promise, resolve, reject } = Promise.withResolvers<void>();
		let loginId: string | undefined;
		const forget = server.watch((method, params) => {
			if (method !== "mcpServer/oauthLogin/completed" || params.name !== name)
				return;
			// An earlier try that ran out of time.
			if (loginId && params.loginId && params.loginId !== loginId) return;
			if (params.success) resolve();
			else reject(new Error(String(params.error ?? "It didn’t work.")));
		});
		signal.addEventListener("abort", () => resolve());
		try {
			const login = await server.request<{
				authorizationUrl: string;
				loginId?: string;
			}>("mcpServer/oauth/login", { name, timeoutSecs: 600 });
			loginId = login.loginId;
			onUrl(login.authorizationUrl);
			await promise;
		} finally {
			forget();
		}
	}

	/** A small conversation of its own that does nothing else. Codex' own picture tool runs on the user's plan. */
	async picture({
		folder,
		prompt,
		references,
		signal,
	}: Parameters<NonNullable<AgentProvider["picture"]>>[0]) {
		const server = await this.server();
		const { data } = await server.request<{ data: CodexModel[] }>(
			"model/list",
			{},
		);
		const model =
			data.find(({ id }) => id.endsWith("-luna")) ??
			data.find(({ hidden }) => !hidden);
		const { thread } = await server.request<{ thread: { id: string } }>(
			"thread/start",
			{
				cwd: folder,
				...(model && { model: model.id }),
				approvalPolicy: "never",
				sandbox: "read-only",
				ephemeral: true,
				baseInstructions: PICTURES,
				developerInstructions: PICTURES,
				config: { web_search: "disabled" },
				environments: [],
				dynamicTools: [],
			},
		);
		const { promise, resolve, reject } =
			Promise.withResolvers<Extract<CodexItem, { type: "imageGeneration" }>>();
		let said = "";
		const stop = () => {
			reject(new Error("Stopped."));
			server
				.request("thread/unsubscribe", { threadId: thread.id })
				.catch(() => {});
		};
		signal.addEventListener("abort", stop);
		server.follow(thread.id, {
			onNotice: (method, params) => {
				if (method === "item/completed") {
					const item = params.item as CodexItem;
					if (item.type === "agentMessage") said = item.text;
					if (item.type !== "imageGeneration") return;
					if (item.result) resolve(item);
					else reject(new Error(pictureProblem(item)));
				}
				if (method === "turn/completed") {
					const { error } = params.turn as CodexTurn;
					reject(
						new Error(error?.message || said || "Codex didn’t make a picture."),
					);
				}
			},
			onRequest: async () => {
				throw new Error("This isn't supported here.");
			},
			onExit: (detail) => reject(new Error(detail)),
		});
		try {
			// A problem can come before the turn has even answered.
			promise.catch(() => {});
			await server.request("turn/start", {
				threadId: thread.id,
				effort: "low",
				input: [
					...references.map((path) => ({ type: "localImage", path })),
					{
						type: "text",
						text: `${prompt}${references.length > 0 ? `\n\nThe reference pictures above are these files, in this order:\n${references.join("\n")}` : ""}`,
						text_elements: [],
					},
				],
			});
			const { result = "", revisedPrompt, savedPath } = await promise;
			// The app keeps it from here on.
			if (savedPath) await rm(savedPath, { force: true }).catch(() => {});
			return {
				mediaType: mediaTypeOf(result),
				data: result,
				...(revisedPrompt && { prompt: revisedPrompt }),
			};
		} finally {
			signal.removeEventListener("abort", stop);
			server.unfollow(thread.id);
		}
	}

	/**
	 * A conversation of its own about sounds. The model hears them, and makes new ones with Codex' own Sound tool, which runs
	 * on the user's plan. It has no files and no shell: the app takes each new sound from the tool's answer itself.
	 */
	async talkAboutSounds({
		folder,
		instructions,
		parts,
		tools,
		onSound,
		onDoing,
		signal,
	}: SoundTalk) {
		const server = await this.server();
		const { data } = await server.request<{ data: CodexModel[] }>(
			"model/list",
			{},
		);
		if (!data.some(({ id }) => id === HEARS)) {
			throw new Error(
				"This needs GPT-6.3 Astra, and Codex doesn’t offer it here. Update Codex, or look at the plan.",
			);
		}
		signal.throwIfAborted();
		const { thread } = await server.request<{ thread: { id: string } }>(
			"thread/start",
			{
				cwd: folder,
				model: HEARS,
				approvalPolicy: "never",
				sandbox: "read-only",
				ephemeral: true,
				baseInstructions: instructions,
				developerInstructions: instructions,
				config: { web_search: "disabled" },
				environments: [],
				dynamicTools: tools.map(
					({ name, description, input }): Json => ({
						type: "function",
						name,
						description,
						inputSchema: z.toJSONSchema(z.object(input)),
					}),
				),
			},
		);
		const { promise, resolve, reject } = Promise.withResolvers<string>();
		promise.catch(() => {});
		let said = "";
		/** Sounds on their way here, in the order they were made. */
		let arriving: Promise<unknown> = Promise.resolve();
		const stop = () => {
			reject(new Error("Stopped."));
			server
				.request("thread/unsubscribe", { threadId: thread.id })
				.catch(() => {});
		};
		signal.addEventListener("abort", stop);
		server.follow(thread.id, {
			onNotice: (method, params) => {
				const item = params.item as CodexItem | undefined;
				if (
					method === "item/started" &&
					item?.type === "mcpToolCall" &&
					/generate_audio$/.test(item.tool)
				) {
					onDoing?.("Making a sound");
				}
				if (method === "item/completed" && item?.type === "agentMessage") {
					said = item.text;
				}
				if (method === "item/completed" && item?.type === "mcpToolCall") {
					const { result, arguments: asked } = item as {
						result?: { content?: SoundLink[] } | null;
						arguments?: unknown;
					};
					const link = result?.content?.find(
						({ mimeType }) => mimeType === "audio/wav",
					);
					const url = link?._meta?.["openai/downloadUrl"];
					if (url && onSound) {
						const wanted = JSON.stringify(asked ?? {});
						arriving = arriving.then(async () => {
							const answer = await fetch(url, {
								signal: AbortSignal.timeout(60_000),
							});
							if (!answer.ok) {
								throw new Error("A sound couldn’t be fetched from OpenAI.");
							}
							await onSound(new Uint8Array(await answer.arrayBuffer()), wanted);
						});
						arriving.catch(reject);
					}
				}
				if (method === "turn/completed") {
					const { error } = params.turn as CodexTurn;
					if (error) reject(new Error(error.message));
					else arriving.then(() => resolve(said), reject);
				}
			},
			onRequest: async (method, params) => {
				if (method !== "item/tool/call") {
					throw new Error("This isn't supported here.");
				}
				const reply = (
					success: boolean,
					text: string,
					sounds: SoundFile[] = [],
				) => ({
					success,
					contentItems: [
						{ type: "inputText", text },
						...sounds.map(({ data, type }) => ({
							type: "inputAudio",
							audioUrl: `data:${type};base64,${Buffer.from(data).toString("base64")}`,
						})),
					],
				});
				const tool = tools.find(({ name }) => name === params.tool);
				if (!tool) return reply(false, "This tool doesn't exist.");
				const read = z.object(tool.input).safeParse(params.arguments);
				if (!read.success) return reply(false, read.error.message);
				try {
					// What it made a moment ago has to be here first.
					await arriving;
					const { text, sounds } = await tool.run(read.data);
					return reply(true, text, sounds);
				} catch (error) {
					return reply(
						false,
						error instanceof Error ? error.message : String(error),
					);
				}
			},
			onExit: (detail) => reject(new Error(detail)),
		});
		try {
			signal.throwIfAborted();
			await server.request("turn/start", {
				threadId: thread.id,
				effort: "medium",
				input: parts.map((part) =>
					part.type === "text"
						? { type: "text", text: part.text, text_elements: [] }
						: part.type === "picture"
							? {
									type: "image",
									url: `data:${part.mediaType};base64,${part.data}`,
								}
							: { type: "localAudio", path: part.path },
				),
			});
			return await promise;
		} finally {
			signal.removeEventListener("abort", stop);
			server.unfollow(thread.id);
		}
	}

	/** Codex wants to know where a skill is, not only its name. */
	async skillPath(folder: string, name: string) {
		const known = this.#skills.get(folder) ?? (await this.#findSkills(folder));
		return known.find((skill) => skill.name === name)?.path;
	}

	async history(_folder: string, sessionId: string) {
		return codexHistory(await this.server(), sessionId);
	}

	async tools(_folder: string, sessionId: string) {
		return codexTools(await this.server(), sessionId);
	}

	async fork(folder: string, sessionId: string, cut: Cut | null) {
		return forkCodex(await this.server(), sessionId, folder, cut);
	}

	async reload(folder: string) {
		const server = await this.server();
		await server.request("config/mcpServer/reload", {});
		await this.#findSkills(folder, true);
	}

	async #findSkills(folder: string, forceReload = false) {
		const server = await this.server();
		const { data } = await server.request<{ data: { skills: CodexSkill[] }[] }>(
			"skills/list",
			{ cwds: [folder], forceReload },
		);
		// The same skill can be in several folders. The first one counts.
		const found = data
			.flatMap((entry) => entry.skills)
			.filter(({ enabled }) => enabled);
		const skills = [
			...new Map(
				found.toReversed().map((skill) => [skill.name, skill]),
			).values(),
		];
		this.#skills.set(folder, skills);
		return skills;
	}

	async usage(): Promise<UsageNews | null> {
		if (!hasCodex()) return null;
		const server = await this.server();
		const found = await server
			.request<{
				rateLimits: CodexLimits;
				rateLimitsByLimitId?: Record<string, CodexLimits>;
				rateLimitResetCredits?: CodexResets;
			}>("account/rateLimits/read", {})
			.catch(() => null);
		if (!found) return null;
		const usage = codexUsage(
			found.rateLimitsByLimitId?.codex ?? found.rateLimits,
			found.rateLimitResetCredits,
		);
		if (usage.windows.length === 0) return null;
		this.#windows = usage.windows;
		return { ...usage, isAll: true };
	}

	/** When a limit that was reached is over. */
	get resetsAt() {
		return freeAt(this.#windows);
	}

	close() {
		this.#server?.then(
			(server) => server.close(),
			() => {},
		);
	}

	#hear(method: string, params: Json) {
		if (method !== "account/rateLimits/updated") return;
		// Only what changed.
		const usage = codexUsage(params.rateLimits as CodexLimits);
		if (usage.windows.length === 0) return;
		const isNew = ({ id }: UsageWindow) =>
			usage.windows.some((window) => window.id === id);
		this.#windows = [
			...usage.windows,
			...this.#windows.filter((window) => !isNew(window)),
		];
		const [session] = this.#sessions;
		session?.tell({ type: "usage", usage });
	}
}

type CodexGoal = { objective: string; status: string; createdAt: number };

type Pending = { approval: Approval; answer: (answer: Answer) => void };

type Subagent = {
	transcript: Transcript;
	title: string;
	isWorking: boolean;
	turnId?: string;
};

class CodexSession implements AgentSession, CodexListener {
	readonly #main: Transcript;
	/** Codex's own subagents, by their Codex thread. */
	readonly #subagents = new Map<string, Subagent>();
	readonly #pending: Pending[] = [];
	#settings: AgentSettings;
	#thread: Promise<{ server: CodexServer; id: string }> | undefined;
	#threadId: string | undefined;
	/** Messages reach Codex in the order they were sent. */
	#line: Promise<unknown> = Promise.resolve();
	#turnId: string | undefined;
	/** The app asked for a turn, so the next one that starts isn't a surprise. */
	#isWorking = false;
	#isStopping = false;
	#isClosed = false;
	/** Commands of its fastsh that run in the background. */
	readonly #jobs = openJobLink({
		changed: (jobs) => this.tell({ type: "jobs", from: "shell", jobs }),
		done: (text) => this.tell({ type: "report", text }),
	});
	/** Older messages are being summarized. */
	#onShortened: ((end: TurnEnd) => void) | undefined;

	constructor(
		private readonly codex: Codex,
		private readonly options: AgentOptions,
		private readonly onClose: () => void,
	) {
		this.#settings = options;
		this.#main = new Transcript((item, final) =>
			options.onEvent({ type: "item", item, final }),
		);
	}

	tell(event: Parameters<AgentOptions["onEvent"]>[0]) {
		if (!this.#isClosed) this.options.onEvent(event);
	}

	send(message: AgentMessage) {
		this.#isStopping = false;
		this.#isWorking = true;
		this.#next(async () => {
			const { server, id: threadId } = await this.#open();
			const input = await this.#toInput(message);
			if (this.#turnId) {
				try {
					await server.request("turn/steer", {
						threadId,
						expectedTurnId: this.#turnId,
						input,
					});
					return;
				} catch {
					// That turn just ended, so this starts a new one.
				}
			}
			// The turn this was meant for may have ended just now.
			if (!this.#isWorking) {
				this.#isWorking = true;
				this.tell({ type: "start" });
			}
			await this.#startTurn(input);
		});
	}

	async setGoal(text: string | null) {
		const { server, id: threadId } = await this.#open();
		if (text === null) await server.request("thread/goal/clear", { threadId });
		else {
			await server.request("thread/goal/set", {
				threadId,
				objective: text,
				status: "active",
			});
		}
	}

	#hasGoal = false;
	/** Codex says itself how its goal stands. */
	#hearGoal(goal: CodexGoal | null) {
		const isReached = goal?.status === "complete";
		const isOver = !goal || isReached;
		const note = isReached
			? "goal-reached"
			: isOver
				? "goal-cleared"
				: "goal-set";
		if (this.#hasGoal === isOver) {
			this.#main.add({
				id: randomUUID(),
				kind: "notice",
				at: Date.now(),
				notice: note,
			});
		}
		this.#hasGoal = !isOver;
		this.tell({
			type: "goal",
			goal: isOver
				? null
				: {
						text: goal.objective,
						setAt: goal.createdAt * 1000,
						checks: 0,
						reason: null,
					},
		});
	}

	async #startTurn(input: Json[]) {
		const { server, id: threadId } = await this.#open();
		const { turn } = await server.request<{ turn: CodexTurn }>("turn/start", {
			threadId,
			input,
			...this.#turnSettings(),
		});
		if (this.#isWorking) this.#turnId = turn.id;
	}

	/** Codex takes no messages until it's done with this, so they wait in line. */
	shorten(next?: AgentMessage) {
		this.#isStopping = false;
		this.#isWorking = true;
		this.#next(async () => {
			const { server, id: threadId } = await this.#open();
			const over = new Promise<TurnEnd>((resolve) => {
				this.#onShortened = resolve;
			});
			await server.request("thread/compact/start", { threadId });
			const end = await over;
			if (next && end.type === "done" && !this.#isStopping) {
				await this.#startTurn(await this.#toInput(next));
			} else if (this.#isWorking) this.#end(end);
		});
	}

	stopJob(id: string) {
		this.#jobs.stop(id);
	}

	async stop() {
		this.#isStopping = true;
		this.#jobs.stopAll();
		if (this.#onShortened) {
			await this.#interrupt();
			return;
		}
		for (const { approval } of [...this.#pending]) {
			this.answer(approval.id, "deny");
		}
		// The turn may still be starting.
		await this.#line;
		await this.#interrupt();
	}

	async #interrupt() {
		const turns = [
			{ threadId: this.#threadId, turnId: this.#turnId },
			...[...this.#subagents].map(([threadId, { isWorking, turnId }]) => ({
				threadId,
				turnId: isWorking ? turnId : undefined,
			})),
		];
		const thread = await this.#thread;
		await Promise.allSettled(
			turns.flatMap((turn) =>
				turn.turnId ? thread?.server.request("turn/interrupt", turn) : [],
			),
		);
	}

	answer(approvalId: string, answer: Answer) {
		const index = this.#pending.findIndex(
			({ approval }) => approval.id === approvalId,
		);
		const [pending] = index < 0 ? [] : this.#pending.splice(index, 1);
		pending?.answer(answer);
		this.#sendApproval();
	}

	async configure(settings: AgentSettings) {
		this.#settings = settings;
		if (!this.#turnId || !this.#thread) return;
		// The rest of this turn already uses them. Codex doesn't allow every change halfway, and the next turn has them all.
		const { server, id: threadId } = await this.#thread;
		await server
			.request("turn/settings/update", {
				threadId,
				turnId: this.#turnId,
				model: settings.model,
				effort: settings.effort,
				serviceTier: settings.fast ? FAST : null,
			})
			.catch(() => {});
	}

	close() {
		if (this.#isClosed) return;
		this.#jobs.close();
		const interrupted = this.#interrupt();
		for (const id of this.#subagents.keys()) this.#endSubagent(id, "stopped");
		this.#isClosed = true;
		this.#main.close();
		this.onClose();
		void interrupted
			.then(async () => {
				const thread = await this.#thread;
				if (!thread) return;
				const { server, id } = thread;
				for (const child of this.#subagents.keys()) server.unfollow(child);
				server.unfollow(id);
				await server.request("thread/unsubscribe", { threadId: id });
			})
			.catch(() => {});
	}

	onExit(detail: string) {
		this.#thread = undefined;
		this.#end({ type: "failed", detail });
	}

	#next(run: () => Promise<void>) {
		const start = () => (this.#isClosed ? undefined : run());
		this.#line = this.#line.then(start).catch((error: Error) => {
			this.#end(
				/unauthorized|not logged in|log ?in/i.test(error.message)
					? { type: "signed-out" }
					: { type: "failed", detail: error.message },
			);
		});
	}

	#open() {
		if (!this.#thread) {
			const opening = this.#start();
			this.#thread = opening;
			opening.catch(() => {
				if (this.#thread === opening) this.#thread = undefined;
			});
		}
		return this.#thread;
	}

	async #start() {
		const { folder, sessionId, tools, isBare, hasMemory } = this.options;
		const { model, fast, accessMode } = this.#settings;
		const server = await this.codex.server();
		const known = this.#threadId ?? sessionId;
		const shells = planShells("codex", folder, this.options.fastsh);
		const settings = {
			cwd: folder,
			model,
			serviceTier: fast ? FAST : null,
			approvalPolicy: toAccess(accessMode, folder).approvalPolicy,
			developerInstructions: instructionsFor(this.options, "later"),
			config: {
				...Object.fromEntries(
					[
						...studioServers("codex", folder, tools),
						...(this.options.withoutServers ?? []),
						...shells.off,
					].map((name) => [`mcp_servers.${name}.enabled`, false]),
				),
				...Object.fromEntries(
					Object.entries(this.options.servers ?? {}).flatMap(
						([name, { command, args }]) => [
							[`mcp_servers.${name}.command`, command],
							[`mcp_servers.${name}.args`, args],
							[`mcp_servers.${name}.enabled`, true],
						],
					),
				),
				...Object.fromEntries(
					[...shells.launches].flatMap(([name, launch]) => {
						const { command, args } = relayCommand(launch);
						return [
							[`mcp_servers.${name}.command`, command],
							[`mcp_servers.${name}.args`, args],
							[`mcp_servers.${name}.env.${JOBS_AT}`, this.#jobs.url],
							// After two minutes, a command goes on in the background.
							[`mcp_servers.${name}.tool_timeout_sec`, 600],
							[`mcp_servers.${name}.enabled`, true],
						];
					}),
				),
				...(hasMemory && {
					"features.memories": false,
					// Outside the app, Codex would still learn from this conversation later.
					"memories.generate_memories": false,
				}),
			},
		};
		const { thread } = await server.request<{ thread: { id: string } }>(
			known ? "thread/resume" : "thread/start",
			known
				? { ...settings, threadId: known, excludeTurns: true }
				: isBare
					? {
							cwd: folder,
							model,
							serviceTier: settings.serviceTier,
							approvalPolicy: "never",
							baseInstructions: BARE,
							developerInstructions: BARE,
							// Without the user's instructions, servers and tools, it answers in a moment.
							isolatedDynamicTools: true,
							ephemeral: true,
							environments: [],
							dynamicTools: [],
						}
					: { ...settings, dynamicTools: toTools(tools) },
		);
		if (known && hasMemory) {
			// The config only decides that for new conversations. A Codex that doesn't know this has no memory either.
			await server
				.request("thread/memoryMode/set", {
					threadId: thread.id,
					mode: "disabled",
				})
				.catch(() => {});
		}
		this.#threadId = thread.id;
		server.follow(thread.id, this);
		this.tell({ type: "session", id: thread.id });
		return { server, id: thread.id };
	}

	#turnSettings() {
		const { model, effort, fast, accessMode } = this.#settings;
		return {
			model,
			effort,
			serviceTier: fast ? FAST : null,
			...toAccess(accessMode, this.options.folder),
		};
	}

	async #toInput({ parts }: AgentMessage) {
		const input: Json[] = [];
		for (const part of parts) {
			if (part.type === "text") {
				input.push({ type: "text", text: part.text, text_elements: [] });
			} else if (part.type === "image") {
				input.push({
					type: "image",
					url: `data:${part.mediaType};base64,${part.data}`,
				});
			} else {
				const { name } = part;
				const path = await this.codex.skillPath(this.options.folder, name);
				if (path) input.push({ type: "skill", name, path });
			}
		}
		return input;
	}

	onNotice(method: string, params: Json) {
		const threadId = String(params.threadId);
		const subagent = this.#subagents.get(threadId);
		if (!subagent && threadId !== this.#threadId) return;
		const transcript = subagent?.transcript ?? this.#main;
		switch (method) {
			case "turn/started": {
				const { id } = params.turn as CodexTurn;
				if (subagent) {
					subagent.turnId = id;
					// It was given something else to do.
					if (!subagent.isWorking) {
						subagent.isWorking = true;
						this.#tellAbout(threadId, {
							type: "started",
							title: subagent.title,
						});
					}
					return;
				}
				this.#turnId = id;
				if (!this.#isWorking) {
					this.#isWorking = true;
					this.tell({ type: "start" });
				}
				return;
			}
			case "turn/completed": {
				const turn = params.turn as CodexTurn;
				if (subagent) {
					this.#endSubagent(
						threadId,
						turn.status === "completed"
							? "done"
							: turn.status === "failed"
								? "failed"
								: "stopped",
					);
				} else if (this.#onShortened) {
					this.#turnId = undefined;
					this.#onShortened(this.#toEnd(turn));
					this.#onShortened = undefined;
				} else if (this.#isWorking) this.#end(this.#toEnd(turn));
				return;
			}
			case "item/started":
			case "item/completed":
				this.#handleItem(
					transcript,
					params.item as CodexItem,
					method === "item/completed",
				);
				return;
			case "item/agentMessage/delta":
				transcript.write(String(params.itemId), String(params.delta));
				return;
			case "item/fileChange/patchUpdated":
				for (const change of params.changes as Parameters<typeof toEdit>[0][]) {
					transcript.preview(
						`${params.itemId}:${change.path}`,
						toEdit(change, this.options.folder),
					);
				}
				return;
			case "thread/goal/updated":
				if (params.threadId === this.#threadId) {
					this.#hearGoal(params.goal as CodexGoal);
				}
				return;
			case "thread/goal/cleared":
				if (params.threadId === this.#threadId) this.#hearGoal(null);
				return;
			case "turn/plan/updated": {
				if (subagent) return;
				const plan = (params.plan ?? []) as { step: string; status: string }[];
				this.tell({
					type: "trail",
					steps: plan.map(({ step, status }) => ({
						title: step,
						state:
							status === "completed"
								? "done"
								: status === "inProgress"
									? "working"
									: "todo",
					})),
				});
				return;
			}
			case "thread/tokenUsage/updated": {
				if (subagent) return;
				const { last, modelContextWindow } = params.tokenUsage as {
					last: { totalTokens: number };
					modelContextWindow: number | null;
				};
				this.tell({
					type: "tokens",
					used: last.totalTokens,
					limit: modelContextWindow ?? 272_000,
					cacheUntil: Date.now() + CACHED,
				});
			}
		}
	}

	#handleItem(transcript: Transcript, item: CodexItem, isOver: boolean) {
		if (item.type === "agentMessage") {
			if (item.questions?.length && transcript === this.#main) {
				if (!isOver) return;
				this.tell({
					type: "question",
					questions: item.questions.map(({ title, options }) => ({
						question: title,
						options: (options ?? []).map((label) => ({ label })),
					})),
				});
				return;
			}
			if (isOver) transcript.finishText(item.id, item.text);
			return;
		}
		if (item.type === "contextCompaction") {
			if (!isOver) {
				if (transcript === this.#main) this.tell({ type: "shortening" });
				return;
			}
			transcript.add({
				id: randomUUID(),
				kind: "notice",
				at: Date.now(),
				notice: "shortened",
			});
			return;
		}
		if (item.type === "subAgentActivity") {
			if (item.kind !== "started" || isOver) return;
			this.#startSubagent(transcript, item.id, item.agentThreadId, {
				title: toAgentTitle(item.agentPath),
				model: item.model ?? undefined,
				effort: item.reasoningEffort ?? undefined,
			});
			return;
		}
		if (item.type === "collabAgentToolCall") {
			// Older models start their subagents this way.
			const [threadId] = item.receiverThreadIds;
			if (item.tool !== "spawnAgent" || !isOver || !threadId) return;
			this.#startSubagent(transcript, item.id, threadId, {
				title: item.prompt?.split("\n")[0]?.slice(0, 60) || "Subagent",
				task: item.prompt ?? undefined,
				model: item.model ?? undefined,
				effort: item.reasoningEffort ?? undefined,
			});
			return;
		}
		for (const { id, action } of toSteps(item, this.options.folder)) {
			if (!isOver || !transcript.has(id)) transcript.start(id, action);
			if (!isOver) continue;
			const { status, error } = toResult(item);
			transcript.finish(id, {
				status: this.#isStopping && status === "failed" ? "stopped" : status,
				action,
				error,
				exitCode: item.type === "commandExecution" ? item.exitCode : undefined,
			});
		}
	}

	#startSubagent(
		transcript: Transcript,
		stepId: string,
		threadId: string,
		about: { title: string; task?: string; model?: string; effort?: string },
	) {
		if (this.#subagents.has(threadId)) return;
		this.#subagents.set(threadId, {
			transcript: new Transcript((item, final) =>
				this.#tellAbout(threadId, { type: "item", item, final }),
			),
			title: about.title,
			isWorking: true,
		});
		void this.#thread?.then(({ server }) => server.follow(threadId, this));
		this.#tellAbout(threadId, {
			type: "started",
			...about,
			effort: about.effort && isEffort(about.effort) ? about.effort : undefined,
		});
		transcript.start(stepId, {
			type: "delegate",
			about: about.title,
			threadId,
		});
		transcript.finish(stepId, { status: "done" });
	}

	#endSubagent(id: string, result: "done" | "failed" | "stopped") {
		const subagent = this.#subagents.get(id);
		if (!subagent?.isWorking) return;
		subagent.isWorking = false;
		subagent.turnId = undefined;
		subagent.transcript.end();
		this.#tellAbout(id, { type: "ended", result });
	}

	#tellAbout(id: string, event: SubagentEvent) {
		this.tell({ type: "subagent", id, event });
	}

	#toEnd({ status, error }: CodexTurn): TurnEnd {
		if (status === "interrupted") return { type: "stopped" };
		if (status !== "failed") return { type: "done" };
		if (error?.codexErrorInfo === "usageLimitExceeded") {
			return { type: "limit", resetsAt: this.codex.resetsAt };
		}
		if (error?.codexErrorInfo === "unauthorized") return { type: "signed-out" };
		return { type: "failed", detail: error?.message ?? "Codex failed." };
	}

	#end(end: TurnEnd) {
		this.#onShortened?.(end);
		this.#onShortened = undefined;
		this.#main.end();
		if (end.type === "failed" || end.type === "signed-out") {
			for (const id of this.#subagents.keys()) this.#endSubagent(id, "stopped");
		}
		for (const pending of this.#pending.splice(0)) pending.answer("deny");
		this.#turnId = undefined;
		this.#isWorking = false;
		this.#isStopping = false;
		this.tell({ type: "end", end });
	}

	async onRequest(method: string, params: Json): Promise<unknown> {
		const itemId = String(params.itemId ?? randomUUID());
		const reason = (params.reason as string | null) ?? undefined;
		const { folder } = this.options;
		switch (method) {
			case "item/tool/call": {
				const tool = this.options.tools.find(
					({ name }) => name === params.tool,
				);
				const reply = (result: string | ToolResult, success: boolean) => {
					const { text, pictures, isFailure } =
						typeof result === "string"
							? { text: result, pictures: [], isFailure: false }
							: result;
					return {
						success: success && !isFailure,
						contentItems: [
							{ type: "inputText", text },
							...pictures.map(({ mediaType, data }) => ({
								type: "inputImage",
								imageUrl: `data:${mediaType};base64,${data}`,
							})),
						],
					};
				};
				if (!tool) return reply("This tool doesn't exist.", false);
				const read = z.object(tool.input).safeParse(params.arguments);
				if (!read.success) {
					this.options.onMisuse?.(tool.name, read.error.message);
					return reply(read.error.message, false);
				}
				try {
					const result = await tool.run(read.data);
					const reminder = this.options.remind?.();
					if (!reminder) return reply(result, true);
					return reply(
						typeof result === "string"
							? `${result}\n\n${reminder}`
							: { ...result, text: `${result.text}\n\n${reminder}` },
						true,
					);
				} catch (error) {
					return reply(error instanceof Error ? error.message : "", false);
				}
			}
			case "item/commandExecution/requestApproval": {
				const actions = params.commandActions as { command: string }[] | null;
				const [only] = actions ?? [];
				const decisions = params.availableDecisions as unknown[] | null;
				const answer = await this.#ask([itemId], {
					request: {
						type: "command",
						command:
							actions?.length === 1 && only
								? only.command
								: String(params.command ?? ""),
					},
					reason,
					canAlwaysAllow: decisions?.includes("acceptForSession") ?? true,
				});
				return { decision: toDecision(answer) };
			}
			case "item/fileChange/requestApproval": {
				const transcript =
					this.#subagents.get(String(params.threadId))?.transcript ??
					this.#main;
				const edits = transcript.idsStartingWith(`${itemId}:`);
				const [first] = edits;
				const action = first ? transcript.action(first) : undefined;
				const path = action?.type === "edit" ? action.path : "";
				const answer = await this.#ask(edits, {
					request: {
						type: "edit",
						path: shortPath(folder, path),
						isOutside: !isInside(folder, path),
						patch: action?.type === "edit" ? action.patch : undefined,
						others: edits.length > 1 ? edits.length - 1 : undefined,
					},
					reason,
					canAlwaysAllow: true,
				});
				return { decision: toDecision(answer) };
			}
			case "item/permissions/requestApproval": {
				const { permissions } = params;
				const answer = await this.#ask([itemId], {
					request: {
						type: "tool",
						name: "more_access",
						input: JSON.stringify(permissions, null, 2).slice(0, 4000),
					},
					reason,
					canAlwaysAllow: true,
				});
				return {
					permissions: answer === "deny" ? {} : permissions,
					scope: answer === "always" ? "session" : "turn",
				};
			}
			case "mcpServer/elicitation/request": {
				const meta = params._meta as Json | null;
				// Other forms can't be shown here.
				if (meta?.codex_approval_kind !== "mcp_tool_call") {
					return { action: "decline", content: null, _meta: null };
				}
				const answer = await this.#ask([], {
					request: {
						type: "tool",
						name: String(meta.tool_title ?? params.message ?? "tool"),
						server: String(params.serverName),
						input: JSON.stringify(meta.tool_params ?? {}, null, 2).slice(
							0,
							4000,
						),
					},
					canAlwaysAllow: false,
				});
				return {
					action: answer === "deny" ? "decline" : "accept",
					content: answer === "deny" ? null : {},
					_meta: null,
				};
			}
			case "item/tool/requestUserInput":
				return { answers: {} };
			default:
				throw new Error("This isn't supported here.");
		}
	}

	/** Waits for the user. `steps` show it too. */
	#ask(steps: string[], approval: Omit<Approval, "id">): Promise<Answer> {
		const setStatus = (status: "needs-you" | "running") => {
			for (const id of steps) {
				this.#main.setStatus(id, status);
				for (const { transcript } of this.#subagents.values()) {
					transcript.setStatus(id, status);
				}
			}
		};
		return new Promise((resolve) => {
			this.#pending.push({
				approval: { id: randomUUID(), ...approval },
				answer: (answer) => {
					if (answer !== "deny") setStatus("running");
					resolve(answer);
				},
			});
			setStatus("needs-you");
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

const toDecision = (answer: Answer) =>
	({ allow: "accept", always: "acceptForSession", deny: "decline" })[answer];

export const codex: AgentProvider = new Codex();
