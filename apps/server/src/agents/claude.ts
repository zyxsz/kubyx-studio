import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
	type CanUseTool,
	createSdkMcpServer,
	type HookCallback,
	type Options,
	type PermissionMode,
	type PermissionResult,
	type PermissionUpdate,
	type Query,
	query,
	type SDKMessage,
	type SDKUserMessage,
	type SlashCommand,
	tool,
} from "@anthropic-ai/claude-agent-sdk";
import type {
	AccessMode,
	Answer,
	Approval,
	Effort,
	Job,
	McpServer,
	Skill,
	StepStatus,
} from "@kubyx-studio/api/contract";
import { isInside, shortPath } from "../files";
import { TRAIL } from "../trail/trail";
import {
	type AgentMessage,
	type AgentOptions,
	type AgentSession,
	type AgentSettings,
	type AgentTool,
	BARE,
	type Discovery,
	instructionsFor,
	type TurnEnd,
} from "./agent";
import { APP_SERVER, withAppResult } from "./app-tools";
import {
	type ClaudeContext,
	claudeGoal,
	toContextUsage,
} from "./claude-history";
import { toAction, toLiveEdit, toProposal, withResult } from "./claude-steps";
import { describedShells, planShells } from "./described-shell";
import { studioServers } from "./studio-servers";
import { Transcript } from "./transcript";
import {
	claudePlan,
	claudeWindow,
	claudeWindows,
	readClaudeResets,
	type UsageNews,
} from "./usage";

const modes: Record<AccessMode, PermissionMode> = {
	ask: "default",
	auto: "auto",
	full: "bypassPermissions",
};

/** What the app's own tools are called in front of Claude. */
const OWN = `mcp__${APP_SERVER}__`;
/** How Claude Code says that a tool never ran, because it was called wrongly. */
const REFUSED =
	/InputValidationError|Input validation error|Invalid arguments for tool|-32602/;

const writers = new Set(["Edit", "Write", "NotebookEdit"]);
const shells = new Set(["Bash", "PowerShell"]);
/** Claude ends a command after two minutes. Shortly before, it's moved to the background instead. */
const HOLDS = 110_000;
/** How Claude's subagents give their answer. It reads like a message, so it's shown as one. */
const ANSWER = "SubagentHandback";
/** Claude's own way to start a subagent. */
const starters = new Set(["Agent", "Task"]);

/** What Claude Code hands down to everything it starts. It's about that one session, and would confuse another. */
const HANDED_DOWN = [
	"CLAUDECODE",
	"CLAUDE_CODE_ENTRYPOINT",
	"CLAUDE_CODE_SESSION_ID",
	"CLAUDE_CODE_CHILD_NOTES_DIR",
	"CLAUDE_CODE_LAUNCHED_BY_SESSION_IDS",
	"CLAUDE_CODE_MESSAGING_SOCKET",
	"CLAUDE_CODE_MESSAGING_TOKEN",
	"CLAUDE_CODE_TASK_LIST_ID",
	"CLAUDE_AGENT_SDK_VERSION",
	"CLAUDE_PROJECT_DIR",
];

/**
 * What this app calls itself to Claude. Under the SDK's own name, `sdk-ts`, the same work takes up to three times as much
 * of the 5-hour limit: github.com/pingdotgg/t3code/issues/24649
 */
const NAME = "kubyx-studio";

/** The variables Claude starts with. What the user set on purpose stays. */
export function claudeEnvironment(
	from: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
	const env = { ...from };
	// Only when this app was started from inside Claude Code. Otherwise the user set them on purpose.
	if (env.CLAUDECODE) for (const name of HANDED_DOWN) delete env[name];
	return {
		// Under any name but the SDK's, Claude loads its tools for artifacts: 13,000 tokens nobody needs here.
		CLAUDE_CODE_ARTIFACT: "0",
		// Credits for the API are only for names Anthropic knows, and there's no 5-hour limit with a key.
		...(!env.ANTHROPIC_API_KEY && { CLAUDE_CODE_ENTRYPOINT: NAME }),
		// Without it, a call to somebody's MCP server may hang for a day, and the agent with it.
		MCP_TOOL_TIMEOUT: String(5 * 60_000),
		// Claude ends what runs in the background after two hours otherwise, and an export may take longer.
		BASH_MAX_TIMEOUT_MS: String(12 * 60 * 60_000),
		...env,
		// Makes Claude say when it's really idle, see `#endOnceIdle`.
		CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: "1",
	};
}

/** The SDK can take a message back, but doesn't list it among its types yet. */
type Withdraws = { cancelAsyncMessage?(id: string): Promise<boolean> };

/** If Claude neither goes on nor says that it's idle for this long, its turn is over anyway. */
const IDLE = 2000;

const MINUTE = 60_000;

const shared = {
	env: claudeEnvironment(),
	// The user's own Claude settings, skills and CLAUDE.md files keep working.
	settingSources: ["user", "project", "local"],
	allowDangerouslySkipPermissions: true,
} satisfies Options;

const WAIT = "Waiting for Delegates";
const GO_ON =
	"[From Kubyx Studio, not the user] The user ran a command in between. Go on with what you were doing.";
/** The last line lets it through where the user's own fastsh takes over commands. */
const WAIT_COMMAND = `sleep 1500\n# ${WAIT}\n# allow-shell`;
const isWait = (text: string | undefined) => text?.includes(WAIT) ?? false;

/**
 * A goal wakes Claude up each time it ends its turn, also when it only waits for others. One night, that was two thirds of all
 * it read. Claude leaves the goal alone while a command of its own runs in the background, and that's all it knows about.
 */
const WAITING = `

# Waiting for Delegates while you have a goal

When the user gave you a goal with /goal, its check starts you again each time you end your turn, also while there's nothing for you to do but wait for your Delegates. It stays quiet while a background command of your own runs. So with a goal, before you end your turn while at least one Delegate works:
- Make sure exactly one wait is running. If there's none, call Bash with \`run_in_background: true\`, the description “${WAIT}” and exactly this command:

${WAIT_COMMAND}

- Then end your turn. Don't write that you're waiting, and don't look at the wait. Reports wake you up as always.
- The app ends the wait when your last Delegate is done. If it ends by itself and Delegates still work, start it again and end your turn.
Without a goal, just end your turn.`;

/** Messages waiting for the agent to read them. */
class Inbox implements AsyncIterable<SDKUserMessage> {
	#messages: SDKUserMessage[] = [];
	#wake = () => {};
	#isClosed = false;

	push(message: SDKUserMessage) {
		this.#messages.push(message);
		this.#wake();
	}

	close() {
		this.#isClosed = true;
		this.#wake();
	}

	async *[Symbol.asyncIterator]() {
		while (!this.#isClosed) {
			const message = this.#messages.shift();
			if (message) yield message;
			else {
				await new Promise<void>((resolve) => {
					this.#wake = resolve;
				});
			}
		}
	}
}

/** Claude's own lists of what to do. */
const ownLists = [
	"TodoWrite",
	"TaskCreate",
	"TaskUpdate",
	"TaskGet",
	"TaskList",
];

type Content = Exclude<SDKUserMessage["message"]["content"], string>;

export function toContent({ parts }: AgentMessage): Content {
	const skills = parts.flatMap((part) =>
		part.type === "skill" ? part.name : [],
	);
	return [
		...parts.flatMap((part): Content => {
			if (part.type === "text") return [{ type: "text", text: part.text }];
			if (part.type === "skill") return [];
			return [
				{
					type: "image",
					source: {
						type: "base64",
						media_type: part.mediaType as "image/png",
						data: part.data,
					},
				},
			];
		}),
		...(skills.length > 0
			? [
					{
						type: "text" as const,
						text: `(I tagged ${skills.length === 1 ? "a skill" : "skills"} with $: ${skills.join(", ")}. Load ${skills.length === 1 ? "it" : "each one"} with the Skill tool before you start.)`,
					},
				]
			: []),
	];
}

/** The app's own tools, running right here. */
function toServer(tools: AgentTool[]) {
	return createSdkMcpServer({
		name: APP_SERVER,
		alwaysLoad: true,
		// A question may wait for the user until tomorrow. The tools that can hang have limits of their own.
		timeout: 7 * 24 * 60 * MINUTE,
		tools: tools.map(({ name, description, input, rare, run }) =>
			tool(
				name,
				description,
				input,
				async (args) => {
					try {
						const result = await run(args);
						const { text, pictures, isFailure } =
							typeof result === "string"
								? { text: result, pictures: [], isFailure: false }
								: result;
						return {
							isError: isFailure,
							content: [
								{ type: "text", text },
								...pictures.map(({ data, mediaType }) => ({
									type: "image" as const,
									data,
									mimeType: mediaType,
								})),
							],
						};
					} catch (error) {
						const text = error instanceof Error ? error.message : String(error);
						return { isError: true, content: [{ type: "text", text }] };
					}
				},
				{ alwaysLoad: !rare },
			),
		),
	});
}

type Pending = {
	approval: Approval;
	suggestions: PermissionUpdate[];
	resolve: (result: PermissionResult) => void;
};

type Subagent = { transcript: Transcript; taskId?: string };

export class ClaudeSession implements AgentSession {
	readonly #inbox = new Inbox();
	readonly #query: Query;
	readonly #options: AgentOptions;
	readonly #main: Transcript;
	/** Calls of the app's own tools that aren't answered yet, and which tool it is. */
	readonly #ownCalls = new Map<string, string>();
	/** The user's fastsh, with descriptions. */
	#shells: ReturnType<typeof describedShells> | undefined;
	/** Claude's own subagents that are still working, by the tool call that started them. */
	readonly #subagents = new Map<string, Subagent>();
	/** Tool calls whose input is still arriving. */
	readonly #inputs = new Map<
		number,
		{ id: string; name: string; json: string }
	>();
	readonly #pending: Pending[] = [];
	readonly #denied = new Set<string>();
	#accessMode: AccessMode;
	/** Tells the texts of one reply from the next. */
	#reply = 0;
	#problem: TurnEnd | undefined;
	#limitResetsAt: number | null = null;
	#isWorking = false;
	#isStopping = false;
	#isClosed = false;
	/** The message that's answered once older ones are summarized. For the user, both are one turn. */
	#afterShortening: string | undefined;

	constructor(options: AgentOptions) {
		this.#options = options;
		this.#tokenLimit = options.tokenLimit ?? this.#tokenLimit;
		this.#accessMode = options.accessMode;
		this.#main = new Transcript((item, final) =>
			options.onEvent({ type: "item", item, final }),
		);
		const { tools } = options;
		if (options.isBare) {
			this.#query = query({
				prompt: this.#inbox,
				options: {
					...shared,
					settingSources: [],
					tools: [],
					persistSession: false,
					cwd: options.folder,
					model: options.model,
					effort: toEffort(options.effort),
					settings: { fastMode: options.fast, autoMemoryEnabled: false },
					includePartialMessages: true,
					systemPrompt: BARE,
				},
			});
			void this.#read();
			return;
		}
		const { launches, off } = planShells(
			"claude",
			options.folder,
			options.fastsh,
		);
		this.#shells = describedShells(launches, options.folder, {
			changed: (jobs) => options.onEvent({ type: "jobs", from: "shell", jobs }),
			done: (text) => options.onEvent({ type: "report", text }),
		});
		this.#query = query({
			prompt: this.#inbox,
			options: {
				...shared,
				promptSuggestions: options.suggests ?? false,
				// The user's own Chrome, when they have Claude's extension in it. It doesn't depend on their settings then.
				extraArgs: { chrome: null },
				cwd: options.folder,
				resume: options.sessionId ?? undefined,
				model: options.model,
				effort: toEffort(options.effort),
				settings: {
					fastMode: options.fast,
					// The user decides about that, in the message box.
					idleCompaction: false,
					...(options.hasMemory && { autoMemoryEnabled: false }),
					// These don't even start, so what they'd tell the agent takes no room either.
					deniedMcpServers: [
						...studioServers("claude", options.folder, tools),
						...(options.withoutServers ?? []),
						...off,
					].map((serverName) => ({ serverName })),
				},
				// In Auto, Claude itself judges what's safe, also outside of the Project. The app doesn't ask on top of that.
				permissionMode: modes[options.accessMode],
				includePartialMessages: true,
				forwardSubagentText: true,
				askWhenAutoModeCannotCheck: true,
				disallowedTools: [
					"AskUserQuestion",
					"EnterPlanMode",
					"ExitPlanMode",
					// The user would never see these. The app has a tool of its own for it.
					...(tools.some(({ name }) => name === TRAIL) ? ownLists : []),
				],
				systemPrompt: {
					type: "preset",
					preset: "claude_code",
					append:
						instructionsFor(options) +
						(tools.some(({ name }) => name === "delegate") ? WAITING : ""),
				},
				mcpServers: {
					...options.servers,
					...this.#shells.servers,
					...(tools.length > 0 && { [APP_SERVER]: toServer(tools) }),
				},
				...(tools.length > 0 && {
					// A Delegate follows the Thread's Access Mode, so starting one needs no question of its own.
					allowedTools: [
						...tools.map(({ name }) => `mcp__${APP_SERVER}__${name}`),
						`Bash(${WAIT_COMMAND.split("\n")[0]}:*)`,
					],
				}),
				canUseTool: this.#canUseTool,
				hooks: {
					PreToolUse: [{ hooks: [this.#onToolStart] }],
					PostToolUse: [{ hooks: [this.#onToolEnd] }],
				},
			},
		});
		void this.#read();
	}

	send(message: AgentMessage) {
		this.#push(toContent(message), message);
	}

	/** Messages that wait to be read, and what Claude knows each one as. */
	readonly #waiting = new Map<string, { uuid: string; content: Content }>();

	async withdraw(id: string) {
		const source = this.#query as Query & Withdraws;
		const uuid = this.#waiting.get(id)?.uuid ?? id;
		const isBack = (await source.cancelAsyncMessage?.(uuid)) ?? false;
		if (isBack) this.#waiting.delete(id);
		return isBack;
	}

	async hurry(id: string) {
		const content = this.#waiting.get(id)?.content;
		if (!content || !(await this.withdraw(id))) return false;
		// Claude would leave out a message that it knows already, so it goes there as another one.
		const uuid = randomUUID();
		this.#push(content, { id }, { uuid, priority: "now" });
		const [first] = content;
		if (first?.type === "text" && first.text.trimStart().startsWith("/")) {
			// A command only runs between two turns, so it ends this one after its current step.
			this.#push([{ type: "text", text: GO_ON }], { isReport: true });
		}
		return true;
	}

	async context() {
		const context = await this.#query.getContextUsage({ detail: "summary" });
		return toContextUsage(context as ClaudeContext);
	}

	shorten(next?: AgentMessage) {
		this.#push([{ type: "text", text: "/compact" }]);
		if (!next) return;
		const message = { ...next, id: next.id ?? randomUUID() };
		this.#afterShortening = message.id;
		this.send(message);
	}

	#push(
		content: Content,
		{ id, isReport }: Partial<AgentMessage> = {},
		{
			uuid = id ?? randomUUID(),
			// Read in the same turn when the agent is already working, right after its current step.
			priority = "next",
		}: { uuid?: string; priority?: "now" | "next" } = {},
	) {
		this.#isStopping = false;
		this.#isWorking = true;
		if (id) this.#waiting.set(id, { uuid, content });
		this.#inbox.push({
			type: "user",
			uuid: uuid as ReturnType<typeof randomUUID>,
			parent_tool_use_id: null,
			priority,
			...(!isReport && { origin: { kind: "human" } }),
			message: { role: "user", content },
		});
	}

	/** Its wait for Delegates, which the user doesn't have to see among the commands. */
	#waits = new Set<string>();
	endWait() {
		for (const id of this.#waits) {
			void this.#query.stopTask(id).catch(() => {});
		}
	}

	async setGoal(text: string | null) {
		// Only the command can do it, and commands run between two turns.
		this.#push([{ type: "text", text: `/goal ${text ?? "clear"}` }], {
			isReport: true,
		});
	}

	/** Claude Code writes down how its goal stands a moment after a turn, and doesn't say it here. */
	#hasGoal = false;
	#sessionId = "";
	async #checkGoal(isNew = true) {
		await Bun.sleep(400);
		if (this.#isClosed || !this.#sessionId) return;
		const found = await claudeGoal(this.#sessionId).catch(() => null);
		if (!found || this.#isClosed) return;
		if (found.reached && this.#hasGoal && isNew) {
			this.#note("goal-reached", found.reached.reason);
		}
		this.#hasGoal = found.goal !== null;
		this.#options.onEvent({ type: "goal", goal: found.goal });
	}

	#note(
		notice: "goal-set" | "goal-reached" | "goal-cleared",
		detail: string | undefined,
	) {
		this.#main.add({
			id: randomUUID(),
			kind: "notice",
			at: Date.now(),
			notice,
			...(detail && { detail: detail.slice(0, 2000) }),
		});
	}

	/** What Claude Code answers to /goal, which would only repeat the user's own words. */
	#tellGoal(text: string) {
		const [, what, goal = ""] =
			text.match(/^Goal (set|cleared):?\s*([\s\S]*)$/) ?? [];
		if (!what) return false;
		this.#hasGoal = what === "set";
		this.#note(what === "set" ? "goal-set" : "goal-cleared", undefined);
		this.#options.onEvent({
			type: "goal",
			goal: this.#hasGoal
				? { text: goal.trim(), setAt: Date.now(), checks: 0, reason: null }
				: null,
		});
		return true;
	}

	stopJob(id: string) {
		if (this.#jobs.some((job) => job.id === id)) {
			void this.#query.stopTask(id).catch(() => {});
		} else this.#shells?.stopJob(id);
	}

	async stop() {
		this.#isStopping = true;
		this.#shells?.stopJobs();
		if (this.#afterShortening) {
			await this.withdraw(this.#afterShortening).catch(() => {});
			this.#afterShortening = undefined;
		}
		for (const { approval } of [...this.#pending]) {
			this.answer(approval.id, "deny");
		}
		const tasks = [...this.#subagents.values()].flatMap(
			({ taskId }) => taskId ?? [],
		);
		await Promise.allSettled([
			this.#query.interrupt(),
			...tasks.map((id) => this.#query.stopTask(id)),
			...this.#jobs.map(({ id }) => this.#query.stopTask(id)),
			...[...this.#waits].map((id) => this.#query.stopTask(id)),
		]);
		for (const id of [...this.#subagents.keys()]) {
			this.#endSubagent(id, "stopped");
		}
	}

	answer(approvalId: string, answer: Answer, isAway = false) {
		const index = this.#pending.findIndex(
			({ approval }) => approval.id === approvalId,
		);
		const [pending] = index < 0 ? [] : this.#pending.splice(index, 1);
		if (!pending) return;
		if (answer === "deny") {
			this.#denied.add(approvalId);
			pending.resolve({
				behavior: "deny",
				message: isAway
					? "The user is away, so nobody can allow this now. Reach the goal in a way that needs no yes, or go on with everything else and say at the end what you left out."
					: "The user didn't allow this. Don't try it another way. If they sent a message, follow it. Otherwise continue without it, or explain what you need.",
			});
		} else {
			pending.resolve({
				behavior: "allow",
				updatedPermissions:
					answer === "always"
						? pending.suggestions.map((suggestion) => ({
								...suggestion,
								destination: "session" as const,
							}))
						: undefined,
			});
			this.#setStatus(approvalId, "running");
		}
		this.#sendApproval();
	}

	async configure({ model, effort, fast, accessMode }: AgentSettings) {
		this.#accessMode = accessMode;
		await Promise.all([
			this.#query.setModel(model),
			this.#query.applyFlagSettings({
				effortLevel: toEffort(effort),
				fastMode: fast,
			}),
			this.#query.setPermissionMode(modes[accessMode]),
		]);
	}

	close() {
		this.#isClosed = true;
		clearTimeout(this.#ending);
		for (const id of [...this.#subagents.keys()]) {
			this.#endSubagent(id, "stopped");
		}
		for (const timer of this.#holding.values()) clearTimeout(timer);
		if (this.#jobs.length > 0) this.#setJobs([]);
		this.#main.close();
		this.#inbox.close();
		this.#query.close();
		this.#shells?.close();
	}

	/** Claude's own commands in the background. It tells itself when one is over. */
	#jobs: Job[] = [];
	#setJobs(jobs: Job[]) {
		this.#jobs = jobs;
		this.#options.onEvent({ type: "jobs", from: "provider", jobs });
	}
	/** What a command in the background runs, by its task. */
	readonly #commands = new Map<string, string>();
	/** What it's for, in the agent's words. A tool that was moved there is only called by its name otherwise. */
	readonly #titles = new Map<string, string>();
	/** Commands that hold the agent up, until they're moved to the background. */
	readonly #holding = new Map<string, ReturnType<typeof setTimeout>>();

	/** Tools that run already, though the message that calls them isn't here yet. */
	readonly #begun = new Set<string>();

	#transcripts() {
		const own = [...this.#subagents.values()].map(
			({ transcript }) => transcript,
		);
		return [this.#main, ...own];
	}

	/** Tools of one reply may wait for each other, and only this says when one really begins and ends. */
	#onToolStart: HookCallback = async (input, id) => {
		if (id) {
			if ("tool_name" in input && shells.has(input.tool_name)) {
				// Otherwise a command that takes long would hold the agent up, or be ended.
				this.#holding.set(
					id,
					setTimeout(() => {
						this.#holding.delete(id);
						void this.#query.backgroundTasks(id).catch(() => {});
					}, HOLDS),
				);
			}
			this.#begun.add(id);
			for (const transcript of this.#transcripts()) transcript.begin(id);
		}
		return {};
	};

	#onToolEnd: HookCallback = async (input, id) => {
		if (id) {
			clearTimeout(this.#holding.get(id));
			this.#holding.delete(id);
			this.#begun.delete(id);
			if (!this.#subagents.has(id)) {
				for (const transcript of this.#transcripts()) transcript.settle(id);
			}
		}
		const isOwn = !("agent_id" in input && input.agent_id);
		const reminder = isOwn ? this.#options.remind?.() : undefined;
		return reminder
			? {
					hookSpecificOutput: {
						hookEventName: "PostToolUse",
						additionalContext: reminder,
					},
				}
			: {};
	};

	#canUseTool: CanUseTool = (name, input, options) =>
		new Promise((resolve) => {
			const pending: Pending = {
				approval: {
					id: options.toolUseID,
					request: toRequest(name, input, this.#options.folder),
					reason:
						typeof input.description === "string"
							? input.description
							: options.decisionReason,
					canAlwaysAllow:
						Boolean(options.suggestions?.length) &&
						!options.suppressAlwaysAllowRule,
				},
				suggestions: options.suggestions ?? [],
				resolve,
			};
			options.signal.addEventListener("abort", () => {
				const index = this.#pending.indexOf(pending);
				if (index < 0) return;
				this.#pending.splice(index, 1);
				resolve({ behavior: "deny", message: "Stopped." });
				this.#sendApproval();
			});
			this.#pending.push(pending);
			this.#setStatus(options.toolUseID, "needs-you");
			this.#sendApproval();
		});

	#sendApproval() {
		this.#options.onEvent({
			type: "approval",
			approval: this.#pending[0]?.approval ?? null,
		});
	}

	#setStatus(toolId: string, status: StepStatus) {
		this.#main.setStatus(toolId, status);
		for (const { transcript } of this.#subagents.values()) {
			transcript.setStatus(toolId, status);
		}
	}

	async #read() {
		try {
			for await (const message of this.#query) this.#handle(message);
			if (!this.#isClosed) {
				this.#end({ type: "failed", detail: "Claude closed unexpectedly." });
			}
		} catch (error) {
			if (this.#isClosed) return;
			this.#end(
				this.#problem ?? {
					type: "failed",
					detail: error instanceof Error ? error.message : String(error),
				},
			);
		}
	}

	#handle(message: SDKMessage) {
		this.#lookForRead(message);
		switch (message.type) {
			case "prompt_suggestion":
				this.#options.onEvent({
					type: "suggestion",
					text: message.suggestion,
				});
				return;
			case "system":
				this.#handleSystem(message);
				return;
			case "stream_event":
				if (!message.parent_tool_use_id) this.#stream(message.event);
				return;
			case "assistant": {
				const subagent = message.parent_tool_use_id;
				const transcript = subagent
					? this.#subagents.get(subagent)?.transcript
					: this.#main;
				if (!transcript) return;
				if (message.error && !subagent) {
					this.#problem = this.#toProblem(message);
					return;
				}
				message.message.content.forEach((block, index) => {
					if (block.type === "tool_use") {
						if (block.name.startsWith(OWN)) {
							this.#ownCalls.set(block.id, block.name.slice(OWN.length));
						}
						this.#start(
							transcript,
							block.id,
							block.name,
							block.input as Record<string, unknown>,
						);
					}
					// The main agent's words already arrived one by one. What Claude answers to a command didn't.
					const isWhole = subagent || message.message.model === "<synthetic>";
					if (block.type === "text" && isWhole) {
						if (!subagent && this.#tellGoal(block.text)) return;
						transcript.finishText(
							`${message.uuid}-${index}`,
							subagent ? block.text : keepLines(block.text),
						);
					}
				});
				return;
			}
			case "user": {
				const subagent = message.parent_tool_use_id;
				const transcript = subagent
					? this.#subagents.get(subagent)?.transcript
					: this.#main;
				if (!transcript || typeof message.message.content === "string") return;
				for (const block of message.message.content) {
					if (block.type !== "tool_result") continue;
					const text =
						typeof block.content === "string"
							? block.content
							: (block.content ?? [])
									.map((part) => (part.type === "text" ? part.text : ""))
									.join("\n");
					const own = this.#ownCalls.get(block.tool_use_id);
					this.#ownCalls.delete(block.tool_use_id);
					if (own && block.is_error && REFUSED.test(text)) {
						this.#options.onMisuse?.(own, text);
					}
					this.#finish(
						transcript,
						block.tool_use_id,
						block.is_error === true,
						message.tool_use_result,
						text,
					);
				}
				return;
			}
			case "rate_limit_event": {
				const { status, utilization, resetsAt, rateLimitType } =
					message.rate_limit_info;
				const resets = resetsAt ? resetsAt * 1000 : null;
				if (status === "rejected") this.#limitResetsAt = resets;
				const windows = claudeWindow(rateLimitType, utilization, resets);
				if (windows.length > 0) {
					this.#options.onEvent({ type: "usage", usage: { windows } });
				}
				return;
			}
			case "result": {
				const limits = Object.values(message.modelUsage).map(
					({ contextWindow }) => contextWindow,
				);
				if (limits.length > 0) this.#tokenLimit = Math.max(...limits);
				this.#sendTokens();
				if (this.#afterShortening && !this.#isStopping && !this.#problem) {
					this.#afterShortening = undefined;
					return;
				}
				if (this.#isStopping) this.#end({ type: "stopped" });
				else if (this.#problem) this.#end(this.#problem);
				else if (message.is_error) {
					this.#end({
						type: "failed",
						detail:
							message.subtype === "success"
								? message.result
								: message.errors.join("\n"),
					});
				} else if (this.#subagents.size > 0) this.#end({ type: "done" });
				else this.#endOnceIdle();
				void this.#checkUsage();
				if (this.#hasGoal) void this.#checkGoal();
				return;
			}
		}
	}

	/** Claude Code says when it takes a message out of its queue. */
	#lookForRead(message: SDKMessage) {
		const { type, command_uuid, state, isReplay, uuid } =
			message as unknown as Record<string, unknown>;
		const id =
			type === "command_lifecycle" && state === "started"
				? command_uuid
				: isReplay && uuid;
		if (typeof id !== "string") return;
		const [known = id] =
			[...this.#waiting].find(([, { uuid }]) => uuid === id) ?? [];
		this.#waiting.delete(known);
		this.#options.onEvent({ type: "read", id: known });
	}

	#handleSystem(message: Extract<SDKMessage, { type: "system" }>) {
		switch (message.subtype) {
			case "status":
				if (message.status === "compacting") {
					this.#options.onEvent({ type: "shortening" });
				}
				return;
			case "init":
				this.#options.onEvent({ type: "session", id: message.session_id });
				if (this.#sessionId !== message.session_id) {
					this.#sessionId = message.session_id;
					// It may have one from before the app was closed.
					void this.#checkGoal(false);
				}
				// Every turn begins with this, also the ones nobody asked for.
				clearTimeout(this.#ending);
				this.#ending = undefined;
				if (!this.#isWorking) {
					this.#isWorking = true;
					this.#options.onEvent({ type: "start" });
				}
				return;
			case "session_state_changed":
				if (message.state === "idle" && this.#ending) {
					this.#end({ type: "done" });
				}
				return;
			case "task_started": {
				const subagent = this.#subagents.get(message.tool_use_id ?? "");
				if (subagent) subagent.taskId = message.task_id;
				const action = this.#transcripts()
					.map((transcript) => transcript.action(message.tool_use_id ?? ""))
					.find(Boolean);
				const about = action && "about" in action && action.about;
				if (typeof about === "string" && about) {
					this.#titles.set(message.task_id, about);
				}
				if (action?.type === "command") {
					this.#commands.set(message.task_id, action.command);
					if (isWait(action.command)) {
						this.#waits.add(message.task_id);
						this.#setJobs(
							this.#jobs.filter(({ id }) => id !== message.task_id),
						);
						return;
					}
					// Its list may have come before.
					if (this.#jobs.some(({ id }) => id === message.task_id)) {
						this.#setJobs(
							this.#jobs.map((job) =>
								job.id === message.task_id
									? { ...job, command: action.command }
									: job,
							),
						);
					}
				}
				return;
			}
			case "background_tasks_changed": {
				const isWaiting = (task: { task_id: string; description: string }) =>
					isWait(task.description) || isWait(this.#commands.get(task.task_id));
				this.#waits = new Set(
					message.tasks.filter(isWaiting).map(({ task_id }) => task_id),
				);
				this.#setJobs(
					message.tasks
						.filter(
							(task) =>
								task.task_type !== "local_agent" &&
								!task.ambient &&
								!isWaiting(task),
						)
						.map(({ task_id: id, description }) => ({
							startedAt: Date.now(),
							...this.#jobs.find((job) => job.id === id),
							id,
							title: this.#titles.get(id) ?? description,
							command: this.#commands.get(id),
						})),
				);
				return;
			}
			case "task_notification":
				if (message.tool_use_id) {
					this.#endSubagent(
						message.tool_use_id,
						message.status === "completed" ? "done" : message.status,
					);
				}
				return;
			case "compact_boundary":
				this.#main.add({
					id: randomUUID(),
					kind: "notice",
					at: Date.now(),
					notice: "shortened",
				});
		}
	}

	/** When Claude last read the conversation, and how long it stays ready after that: less without a subscription. */
	#askedAt = Date.now();
	#cached = 60 * MINUTE;
	#tokens = 0;
	#tokenLimit = 200_000;
	#sendTokens() {
		if (this.#tokens === 0) return;
		this.#options.onEvent({
			type: "tokens",
			used: this.#tokens,
			// With more in it than that, it's one of the large ones.
			limit: Math.max(
				this.#tokenLimit,
				this.#tokens > this.#tokenLimit ? 1_000_000 : 0,
			),
			cacheUntil: this.#askedAt + this.#cached,
		});
	}

	#toProblem(message: Extract<SDKMessage, { type: "assistant" }>): TurnEnd {
		if (message.error === "rate_limit") {
			return { type: "limit", resetsAt: this.#limitResetsAt };
		}
		if (
			message.error === "authentication_failed" ||
			message.error === "oauth_org_not_allowed"
		) {
			return { type: "signed-out" };
		}
		const detail = message.message.content
			.map((block) => (block.type === "text" ? block.text : ""))
			.join("\n");
		return { type: "failed", detail: detail || (message.error ?? "") };
	}

	#stream(event: Extract<SDKMessage, { type: "stream_event" }>["event"]) {
		switch (event.type) {
			case "message_start": {
				const { usage } = event.message;
				this.#tokens =
					usage.input_tokens +
					(usage.cache_read_input_tokens ?? 0) +
					(usage.cache_creation_input_tokens ?? 0) +
					usage.output_tokens;
				this.#askedAt = Date.now();
				// A request that finds everything ready doesn't say it.
				const made = usage.cache_creation;
				if (made?.ephemeral_1h_input_tokens) this.#cached = 60 * MINUTE;
				else if (made?.ephemeral_5m_input_tokens) this.#cached = 5 * MINUTE;
				this.#reply += 1;
				this.#inputs.clear();
				return;
			}
			case "content_block_start": {
				const block = event.content_block;
				if (block.type === "text" && block.text) {
					this.#main.write(this.#textId(event.index), block.text);
				} else if (block.type === "tool_use") {
					this.#inputs.set(event.index, {
						id: block.id,
						name: block.name,
						json: "",
					});
				}
				return;
			}
			case "content_block_delta": {
				if (event.delta.type === "text_delta") {
					this.#main.write(this.#textId(event.index), event.delta.text);
					return;
				}
				const input = this.#inputs.get(event.index);
				if (
					input &&
					event.delta.type === "input_json_delta" &&
					writers.has(input.name)
				) {
					input.json += event.delta.partial_json;
					const action = toLiveEdit(input.json, this.#options.folder);
					if (action) this.#main.preview(input.id, action);
				}
				return;
			}
			case "content_block_stop":
				this.#main.finishText(this.#textId(event.index));
				return;
			case "message_delta":
				this.#tokens += event.usage.output_tokens;
				this.#sendTokens();
		}
	}

	#textId(index: number) {
		return `${this.#reply}-${index}`;
	}

	/** An agent called a tool, and its input is complete. */
	#start(
		transcript: Transcript,
		id: string,
		name: string,
		input: Record<string, unknown>,
	) {
		if (name === ANSWER) {
			transcript.finishText(id, String(input.message ?? ""));
			return;
		}
		const action = toAction(name, input, this.#options.folder);
		if (starters.has(name)) this.#startSubagent(id, input);
		if (!action) return;
		transcript.start(
			id,
			starters.has(name) && action.type === "delegate"
				? { ...action, threadId: id }
				: action,
			!starters.has(name) && !this.#begun.has(id) && transcript.isBusy,
		);
		// It's written. Saving it takes no time, but Claude may write three more files before it does that.
		if (writers.has(name) && this.#accessMode !== "ask") transcript.settle(id);
	}

	#startSubagent(id: string, input: Record<string, unknown>) {
		const text = (value: unknown) =>
			typeof value === "string" ? value : undefined;
		const tell = (
			event: Extract<
				Parameters<AgentOptions["onEvent"]>[0],
				{ type: "subagent" }
			>["event"],
		) => this.#options.onEvent({ type: "subagent", id, event });
		this.#subagents.set(id, {
			transcript: new Transcript((item, final) =>
				tell({ type: "item", item, final }),
			),
		});
		tell({
			type: "started",
			title: text(input.description) ?? "Subagent",
			task: text(input.prompt),
			model: text(input.model),
			effort: text(input.effort) as Effort | undefined,
		});
	}

	#endSubagent(id: string, result: "done" | "failed" | "stopped") {
		const subagent = this.#subagents.get(id);
		if (!subagent) return;
		this.#subagents.delete(id);
		subagent.transcript.end();
		this.#options.onEvent({
			type: "subagent",
			id,
			event: { type: "ended", result },
		});
	}

	#finish(
		transcript: Transcript,
		id: string,
		isError: boolean,
		output: unknown,
		text: string,
	) {
		const isInBackground =
			(output as { status?: string } | undefined)?.status === "async_launched";
		if (this.#subagents.has(id) && !isInBackground) {
			this.#endSubagent(
				id,
				this.#isStopping ? "stopped" : isError ? "failed" : "done",
			);
		}
		const action = transcript.action(id);
		if (!action) return;
		const wasDenied = this.#denied.delete(id);
		transcript.finish(id, {
			status: this.#isStopping
				? "stopped"
				: wasDenied
					? "skipped"
					: isError
						? "failed"
						: "done",
			action: withAppResult(
				withResult(action, isError ? undefined : output, text),
				isError && action.type === "delegate" ? "" : text,
			),
			error: action.type === "studio" ? undefined : text,
		});
	}

	/**
	 * Subagents that answered while Claude was still writing are read right after, one by one, and each time Claude ends
	 * a turn of its own. For the user that's all one turn.
	 */
	#ending: ReturnType<typeof setTimeout> | undefined;
	#endOnceIdle() {
		clearTimeout(this.#ending);
		this.#ending = setTimeout(() => this.#end({ type: "done" }), IDLE);
	}

	#end(turnEnd: TurnEnd) {
		const end: TurnEnd =
			this.#ending && this.#isStopping ? { type: "stopped" } : turnEnd;
		clearTimeout(this.#ending);
		this.#ending = undefined;
		this.#main.end();
		if (end.type === "failed" || end.type === "signed-out") {
			for (const id of [...this.#subagents.keys()]) {
				this.#endSubagent(id, "stopped");
			}
		}
		this.#inputs.clear();
		this.#denied.clear();
		this.#begun.clear();
		this.#problem = undefined;
		this.#afterShortening = undefined;
		this.#isStopping = false;
		this.#isWorking = false;
		this.#options.onEvent({ type: "end", end });
	}

	async #checkUsage() {
		const usage = await readUsage(this.#query);
		if (usage) this.#options.onEvent({ type: "usage", usage });
	}
}

/** Claude has no Ultra. */
const toEffort = (effort: Effort) => (effort === "ultra" ? "max" : effort);

function toRequest(
	name: string,
	input: Record<string, unknown>,
	folder: string,
): Approval["request"] {
	const action = toAction(name, input, folder);
	if (action?.type === "command") {
		return { type: "command", command: action.command };
	}
	if (action?.type === "edit") {
		return {
			type: "edit",
			path: shortPath(folder, action.path),
			isOutside: !isInside(folder, action.path),
			patch: toProposal(action.path, input),
		};
	}
	if (name === "WebFetch") return { type: "web", url: String(input.url) };
	const { description: _, ...rest } = input;
	return {
		type: "tool",
		name: action?.type === "tool" ? action.name : name,
		server: action?.type === "tool" ? action.server : undefined,
		input: JSON.stringify(rest, null, 2).slice(0, 4000),
	};
}

/** The plan's limits. Not every account has them, and this part of the SDK may change without notice. */
async function readUsage(source: Query): Promise<UsageNews | null> {
	try {
		const { rate_limits, subscription_type } =
			await source.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({
				skipBehaviors: true,
			});
		const windows = claudeWindows(rate_limits ?? {});
		return windows.length > 0
			? { windows, isAll: true, plan: claudePlan(subscription_type) }
			: null;
	} catch {
		return null;
	}
}

/** With the banked resets, which take a request of their own. */
async function readAllUsage(source: Query): Promise<UsageNews | null> {
	const [usage, resets] = await Promise.all([
		readUsage(source),
		readClaudeResets(),
	]);
	return usage && { ...usage, resets };
}

export const claudeUsage = (folder: string) =>
	ask(folder, { settingSources: [] }, readAllUsage);

/** Opus 5.5 is here because it can run in Fast, and the newest Opus can't. */
const favorites = ["opus", "claude-opus-5-5", "sonnet", "haiku", "fable"];

/** Opens Claude without sending it a message, so it costs nothing. */
async function ask<Result>(
	folder: string,
	options: Options,
	run: (source: Query) => Promise<Result>,
): Promise<Result> {
	const inbox = new Inbox();
	const source = query({
		prompt: inbox,
		options: {
			...shared,
			strictMcpConfig: true,
			persistSession: false,
			cwd: folder,
			...options,
		},
	});
	try {
		return await run(source);
	} finally {
		inbox.close();
		source.close();
	}
}

/** Who's signed in, and what it can run. */
export const discoverClaude = (folder: string): Promise<Discovery> =>
	// Asking for Fast says whether this account can use it.
	ask(
		folder,
		{ settingSources: [], settings: { fastMode: true } },
		async (source) => {
			const {
				models,
				account,
				fast_mode_disabled_reason: isRefused,
			} = await source.initializationResult();
			const canBeFast = !isRefused || isRefused === "pending";
			return {
				signedIn: Boolean(
					account?.email ?? account?.subscriptionType ?? account?.apiKeySource,
				),
				models: favorites.flatMap((id) => {
					const model = models.find(({ value }) => value === id);
					if (!model || (id === "claude-opus-5-5" && !canBeFast)) return [];
					return {
						id,
						provider: "claude" as const,
						name: model.displayName,
						efforts: (model.supportedEffortLevels ?? []) as Effort[],
						hasFast: canBeFast && (model.supportsFastMode ?? false),
					};
				}),
				usage: await readAllUsage(source),
			};
		},
	);

function sourceOf(skill: SlashCommand, folder: string): Skill["source"] {
	const isIn = (parent: string) =>
		["skills", "commands"].some(
			(kind) =>
				existsSync(join(parent, ".claude", kind, skill.name)) ||
				existsSync(join(parent, ".claude", kind, `${skill.name}.md`)),
		);
	if (isIn(folder)) return "project";
	if (isIn(homedir())) return "personal";
	return skill.name.includes(":") ? "plugin" : "built-in";
}

/**
 * What a command prints is made for a terminal, where every line stands on its own. Markdown would join them. Tables,
 * lists and headings already keep theirs.
 */
export const keepLines = (text: string) =>
	text
		.replace(/^[ \t]+/gm, "")
		.replace(
			/^(?![|#>]|[-*+] |\d+[.)] )(.*\S)[ \t]*\n(?=\S)(?![|#])/gm,
			"$1  \n",
		);

/** Commands that only do something in Claude's own terminal, or that the app has its own version of. */
const unavailable = new Set([
	"agents",
	"auto-mode-setup",
	"clear",
	"color",
	"compact",
	"config",
	"custom-theme",
	"effort",
	"extra-usage",
	"fast",
	"fireworks",
	"focus",
	"heapdump",
	"import",
	"model",
	"output-style",
	"rename",
	"workflow-launch-exec",
]);

/** Claude doesn't say what these need. */
const hints: Record<string, string> = { goal: "<what has to be true>" };

const STARTING = 8000;

/** Every MCP server Claude would start in this folder, except `denied` ones. */
const startedServers = (folder: string, denied: string[]) =>
	ask(
		folder,
		{
			strictMcpConfig: false,
			settings: {
				deniedMcpServers: denied.map((serverName) => ({ serverName })),
			},
		},
		async (source) => {
			await source.initializationResult();
			const until = Date.now() + STARTING;
			let found = await source.mcpServerStatus();
			while (
				found.some(({ status }) => status === "pending") &&
				Date.now() < until
			) {
				await Bun.sleep(300);
				found = await source.mcpServerStatus();
			}
			return found;
		},
	);

export async function claudeServers(folder: string): Promise<McpServer[]> {
	const first = await startedServers(folder, []);
	// Claude leaves out a server it already has from somewhere else. Without the first ones, those show up.
	const hidden = await startedServers(
		folder,
		first.map(({ name }) => name),
	);
	const sources: Record<string, McpServer["source"]> = {
		user: "personal",
		local: "project",
		project: "project",
		plugin: "plugin",
		claudeai: "connector",
	};
	return [...first, ...hidden].map(
		({ name, status, source, tools, config }) => ({
			name,
			source: sources[source ?? ""] ?? "built-in",
			...(tools && { tools: tools.length }),
			...(status === "needs-auth" && { problem: "sign-in" }),
			...(status === "failed" && { problem: "failed" }),
			...(source === "claudeai"
				? { signIn: "web" as const }
				: canSignIn(config, status) && { signIn: "app" as const }),
		}),
	);
}

/** Only servers on the web have accounts, and those with a fixed key in their setup don't need one. */
function canSignIn(config: unknown, status: string) {
	const { type, headers } = (config ?? {}) as {
		type?: string;
		headers?: Record<string, string>;
	};
	if (type !== "http" && type !== "sse") return false;
	return (
		status === "needs-auth" ||
		!Object.keys(headers ?? {}).some((name) => /authorization|key/i.test(name))
	);
}

/** Long enough to look for a password. */
const SIGNS_IN_WITHIN = 10 * 60_000;

/** The SDK has these, and doesn't say so in its types. */
type SigningIn = Query & {
	mcpAuthenticate?(name: string): Promise<{ authUrl?: string } | undefined>;
	mcpClearAuth?(name: string): Promise<unknown>;
};

export const claudeSignIn = (
	folder: string,
	name: string,
	onUrl: (url: string) => void,
	signal: AbortSignal,
) =>
	ask(folder, { strictMcpConfig: false }, async (query) => {
		const source = query as SigningIn;
		const { mcpAuthenticate, mcpClearAuth } = source;
		if (!mcpAuthenticate || !mcpClearAuth) {
			throw new Error("This version of Claude can’t sign in from here.");
		}
		await source.initializationResult();
		const statusOf = async () =>
			(await source.mcpServerStatus()).find((server) => server.name === name)
				?.status;
		const until = Date.now() + SIGNS_IN_WITHIN;
		const start = Date.now() + STARTING;
		while ((await statusOf()) === "pending" && Date.now() < start) {
			await Bun.sleep(300);
		}
		// Claude forgets the old account anyway once another sign-in begins. This way, it's clear when the new one is there.
		if ((await statusOf()) === "connected") {
			await mcpClearAuth.call(source, name);
		}
		const { authUrl } = (await mcpAuthenticate.call(source, name)) ?? {};
		if (authUrl) onUrl(authUrl);
		while (!signal.aborted) {
			const status = await statusOf();
			if (status === "connected") return;
			if (!authUrl && status !== "pending") {
				throw new Error("This server didn’t offer a page to sign in.");
			}
			if (Date.now() > until) throw new Error("Nobody signed in for a while.");
			await Bun.sleep(700);
		}
	});

export const claudeSkills = (folder: string): Promise<Skill[]> =>
	ask(folder, {}, async (source) => {
		const [{ skills }, { commands }] = await Promise.all([
			source.reloadSkills(),
			source.initializationResult(),
		]);
		const seen = new Set<string>();
		const found: Skill[] = skills.flatMap((skill) => {
			if (seen.has(skill.name)) return [];
			seen.add(skill.name);
			return {
				kind: "skill" as const,
				name: skill.name,
				about: skill.description,
				source: skill.builtin ? "built-in" : sourceOf(skill, folder),
			};
		});
		// What's left are Claude's own commands, and those of plugins and MCP servers that only the user can start.
		for (const command of commands) {
			const { name, description, argumentHint } = command;
			if (seen.has(name) || name.startsWith("_") || unavailable.has(name)) {
				continue;
			}
			seen.add(name);
			found.push({
				kind: "command",
				name,
				about: description,
				hint: argumentHint || hints[name],
				source: command.builtin ? "built-in" : "plugin",
			});
		}
		return found;
	});
