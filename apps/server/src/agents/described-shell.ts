import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import type { McpSdkServerConfigWithInstance } from "@anthropic-ai/claude-agent-sdk";
import type { Job, Provider } from "@kubyx-studio/api/contract";
import { hostFromAfar, type JobHost, jobReport } from "./jobs";

// Claude's own Bash has a field that says what a command is for, and the app shows that instead of the command. fastsh runs
// commands too, but has no such field. So the app stands between the two: the same server under the same name, whose tools
// also ask for a description. fastsh never sees it. The user's rules, hooks and permissions for `mcp__fastsh__…` still fit.
// Codex has no such field for any command, so it gets the same.

type Launch = {
	command: string;
	args: string[];
	env: Record<string, string>;
};

type Listed = {
	type?: string;
	command?: unknown;
	args?: unknown;
	env?: unknown;
};
type Config = {
	mcpServers?: Record<string, Listed>;
	projects?: Record<string, { mcpServers?: Record<string, Listed> }>;
};

const isFastsh = ({ type = "stdio", command }: Listed) =>
	type === "stdio" &&
	typeof command === "string" &&
	/(^|[\\/])fastsh(\.exe)?$/i.test(command);

const plain = (path: string) => path.replaceAll("\\", "/").toLowerCase();

/** What the user set up, by name. `null` is one that only the agent itself can start. */
type Found = Map<string, Launch | null>;

const launchOf = ({ command, args, env }: Listed): Launch | null => {
	const launch = {
		command: String(command),
		args: Array.isArray(args) ? args.map(String) : [],
		env: (env ?? {}) as Record<string, string>,
	};
	// Claude fills these in itself, so it better starts that one on its own.
	return JSON.stringify(launch).includes("${") ? null : launch;
};

const fastshIn = (servers: Record<string, Listed> = {}): Found =>
	new Map(
		Object.entries(servers).flatMap(([name, server]) =>
			isFastsh(server) ? [[name, launchOf(server)] as const] : [],
		),
	);

const readFile = (path: string, parse: (text: string) => unknown) => {
	try {
		return parse(readFileSync(path, "utf8"));
	} catch {
		return undefined;
	}
};

/**
 * Every fastsh the user gave an agent, by its name. One that a Project brings along in its own files isn't among them:
 * the agent asks the user before it starts those, and that must stay so.
 */
export function findFastsh(
	provider: Provider,
	folder: string,
	home = homedir(),
): Found {
	if (provider === "codex") {
		const config = readFile(
			join(home, ".codex", "config.toml"),
			Bun.TOML.parse,
		) as { mcp_servers?: Record<string, Listed> } | undefined;
		return fastshIn(config?.mcp_servers);
	}
	if (provider === "gemini") {
		const config = readFile(
			join(home, ".gemini", "config", "mcp_config.json"),
			JSON.parse,
		) as Config | undefined;
		return fastshIn(config?.mcpServers);
	}
	const config = readFile(join(home, ".claude.json"), JSON.parse) as
		| Config
		| undefined;
	const local = Object.entries(config?.projects ?? {}).find(
		([path]) => plain(path) === plain(folder),
	)?.[1];
	// What's set for one folder counts more, as it does for Claude.
	return fastshIn({ ...config?.mcpServers, ...local?.mcpServers });
}

/** Which fastsh an agent gets from the app, and which ones of its own it doesn't get. */
export function planShells(
	provider: Provider,
	folder: string,
	/** Where fastsh is. `null` turns it off, and without a word everything stays as the user has it. */
	fastsh: string | null | undefined,
	home = homedir(),
) {
	const launches = new Map<string, Launch>();
	if (fastsh === undefined) return { launches, off: [] };
	const found = findFastsh(provider, folder, home);
	if (fastsh === null) return { launches, off: [...found.keys()] };
	if (found.size === 0) {
		launches.set("fastsh", { command: fastsh, args: ["mcp"], env: {} });
	}
	for (const [name, launch] of found) {
		if (!launch) continue;
		const isGone = isAbsolute(launch.command) && !existsSync(launch.command);
		launches.set(name, isGone ? { ...launch, command: fastsh } : launch);
	}
	return { launches, off: [] };
}

type Schema = {
	properties?: Record<string, unknown>;
	required?: string[];
};
type Tool = { name: string; inputSchema?: Schema };

const DESCRIPTION = {
	type: "string",
	description:
		"What this is for, in a few plain words in the language of the user's app, which your instructions name, beginning with a verb, such as \"Rebuild the dog's page\". The user sees it instead of the command.",
};

const BACKGROUND = {
	type: "boolean",
	description:
		"True for whatever may take longer than a minute, such as an export, a render, a bake, a build, or waiting for something. It then runs in the background for up to 12 hours, also after your turn. You get the result as a message, so end your turn when there's nothing else to do, and never wait or check in a loop. Anything that takes longer than 2 minutes goes there by itself.",
};

/** Asks for a description wherever a command can be run. Without a command, such as for reading a session, it can be left out. */
export function describe<One extends Tool>(tool: One): One {
	const { properties = {}, required = [] } = tool.inputSchema ?? {};
	const runs = ["cmd", "cmds", "jobs"].some((name) => name in properties);
	if (!runs || "description" in properties) return tool;
	const isAlways = !("action" in properties);
	return {
		...tool,
		inputSchema: {
			...tool.inputSchema,
			// First, so it's there while the command is still being written.
			properties: {
				description: DESCRIPTION,
				...(isAlways &&
					"timeout_ms" in properties && { background: BACKGROUND }),
				...properties,
			},
			required: isAlways ? ["description", ...required] : required,
		},
	};
}

/** A command holds the agent up for this long at most. Then it goes on in the background. */
const HOLDS = 2 * 60_000;
/** One that's meant for the background gets a moment too, because it may fail right away. */
const BEGINS = 1500;
/** Nothing runs forever, or a command that hangs would keep the PC awake for days. */
const MOST = 12 * 60 * 60_000;
/** If fastsh itself doesn't answer that long after the limit, it hangs. */
const PATIENCE = 30_000;

const numberIn = (input: Record<string, unknown>, name: string) =>
	typeof input[name] === "number" && input[name] > 0 ? input[name] : undefined;

/** The same input with a limit, so nothing runs forever. */
export function limit(input: Record<string, unknown>) {
	const most = (value: Record<string, unknown>) =>
		Math.min(numberIn(value, "timeout_ms") ?? MOST, MOST);
	return {
		...input,
		timeout_ms: most(input),
		...(Array.isArray(input.jobs) && {
			jobs: input.jobs.map((job) =>
				numberIn(job ?? {}, "timeout_ms")
					? { ...job, timeout_ms: most(job) }
					: job,
			),
		}),
	};
}

/** How long a session may take to answer, by what it was asked. */
const sessionWait = (input: Record<string, unknown>) =>
	numberIn(input, "timeout_ms") ?? numberIn(input, "wait_ms") ?? 10_000;

const commandOf = ({ cmd, cmds, jobs }: Record<string, unknown>) =>
	[
		cmd,
		...(Array.isArray(cmds) ? cmds : []),
		...(Array.isArray(jobs) ? jobs.map((job) => job?.cmd) : []),
	]
		.filter((one) => typeof one === "string")
		.join("\n")
		.slice(0, 2000);

type Id = string | number;
type Message = {
	jsonrpc: "2.0";
	id?: Id;
	method?: string;
	params?: Record<string, unknown>;
	result?: Record<string, unknown>;
	error?: { code: number; message: string };
};

type Transport = {
	start(): Promise<void>;
	send(message: Message): Promise<void>;
	onmessage?: (message: Message) => void;
	onclose?: () => void;
};

/** How the app's own greeting is told from Claude's, when fastsh has to start again. */
const AGAIN = "kubyx-again";

/** Passes everything on between Claude and one fastsh, and changes nothing but the description. */
export class DescribedShell {
	#child: ChildProcessWithoutNullStreams | undefined;
	#transport: Transport | undefined;
	#rest = "";
	/** Claude's greeting, to say it again to a fastsh that was started again. */
	#hello: Message | undefined;
	#isClosed = false;
	/** What Claude still waits for. */
	readonly #asked = new Map<Id, string>();
	readonly #timers = new Map<Id, ReturnType<typeof setTimeout>>();
	/** Commands that hold the agent up right now, and those that don't anymore. */
	readonly #commands = new Map<Id, Job>();
	readonly #jobs = new Map<Id, Job>();
	readonly #name = randomUUID().slice(0, 8);
	/** The tools that run a command, and know a time limit. */
	readonly #limited = new Set<string>();
	/** The tools that got a description here. A tool with one of its own keeps it. */
	readonly #described = new Set<string>();

	constructor(
		private readonly launch: Launch,
		private readonly folder: string,
		private readonly host: JobHost,
		private readonly times = { holds: HOLDS, patience: PATIENCE },
	) {}

	async connect(transport: Transport) {
		this.#transport = transport;
		transport.onmessage = (message) => this.#fromClaude(message);
		transport.onclose = () => this.close();
		this.#start();
		await transport.start();
	}

	close() {
		this.#isClosed = true;
		for (const id of [...this.#timers.keys()]) this.#stopWaiting(id);
		this.#child?.kill();
		if (this.#jobs.size === 0) return;
		this.#jobs.clear();
		this.#tellJobs();
	}

	// In the background

	#tellJobs() {
		this.host.changed([...this.#jobs.values()]);
	}

	/** The agent goes on, and the command too. */
	#moveToBackground(id: Id, isWanted: boolean) {
		const job = this.#commands.get(id);
		if (!job || !this.#asked.delete(id)) return;
		this.#stopWaiting(id);
		this.#commands.delete(id);
		this.#jobs.set(id, job);
		this.#tellJobs();
		this.#toClaude({
			jsonrpc: "2.0",
			id,
			result: {
				content: [
					{
						type: "text",
						text: `${isWanted ? "It runs in the background now." : `It still runs after ${Math.round(this.times.holds / 1000)} seconds, so it goes on in the background.`} Its id is ${job.id}: stop_background ends it. What it prints comes with the result, as a message when it's over, also after your turn. Go on with something else, or end your turn. Don't start it again, and don't wait or check in a loop.`,
					},
				],
				isError: false,
			},
		});
	}

	#endJob(id: Id, how: "done" | "failed" | "stopped", output: string) {
		const job = this.#jobs.get(id);
		if (!job) return;
		this.#jobs.delete(id);
		// First, so the agent works again before nothing runs anymore.
		this.host.done(jobReport(job, how, output));
		this.#tellJobs();
	}

	#cancel(id: Id) {
		this.#toShell({
			jsonrpc: "2.0",
			method: "notifications/cancelled",
			params: { requestId: id, reason: "It was stopped." },
		});
	}

	/** The user stopped one, or the agent itself. The agent hears about it. */
	stopJob(jobId: string) {
		for (const [id, job] of this.#jobs) {
			if (job.id !== jobId) continue;
			this.#cancel(id);
			this.#endJob(id, "stopped", "");
		}
	}

	/** The user stopped the agent, so there's nobody to tell. */
	stopJobs() {
		if (this.#jobs.size === 0) return;
		for (const id of this.#jobs.keys()) this.#cancel(id);
		this.#jobs.clear();
		this.#tellJobs();
	}

	#stopWaiting(id: Id) {
		clearTimeout(this.#timers.get(id));
		this.#timers.delete(id);
	}

	/** When fastsh itself hangs, the agent goes on. It's only started again when nothing in the background would be lost. */
	#waitAtMost(id: Id, wait: number) {
		const all = wait + this.times.patience;
		const timer = setTimeout(() => {
			this.#timers.delete(id);
			if (!this.#asked.delete(id)) return;
			const child = this.#jobs.size === 0 ? this.#child : undefined;
			this.#toClaude({
				jsonrpc: "2.0",
				id,
				error: {
					code: -32000,
					message: `fastsh didn't answer for ${Math.round(all / 1000)} seconds${child ? ", so it was started again. Sessions it had are gone" : ""}. Do it in smaller steps or another way, and don't just repeat it.`,
				},
			});
			if (!child) return;
			this.#lose(child);
			child.kill();
		}, all);
		this.#timers.set(id, timer);
	}

	#start() {
		const { command, args, env } = this.launch;
		const child = spawn(command, args, {
			cwd: this.folder,
			env: { ...process.env, ...env },
			windowsHide: true,
		});
		this.#child = child;
		this.#rest = "";
		const lose = () => this.#lose(child);
		child.on("error", lose);
		child.on("exit", lose);
		child.stdin.on("error", () => {});
		child.stderr.resume();
		child.stdout.setEncoding("utf8");
		child.stdout.on("data", (data: string) => {
			const lines = (this.#rest + data).split("\n");
			this.#rest = lines.pop() ?? "";
			for (const line of lines) this.#fromShell(line);
		});
	}

	/** Whatever it still had to answer is over. The next call starts another one. */
	#lose(child: ChildProcessWithoutNullStreams) {
		if (this.#child !== child) return;
		this.#child = undefined;
		if (this.#isClosed) return;
		// Otherwise the agent would wait forever.
		for (const id of this.#asked.keys()) {
			this.#stopWaiting(id);
			this.#toClaude({
				jsonrpc: "2.0",
				id,
				error: { code: -32000, message: "fastsh stopped. Try it again." },
			});
		}
		this.#asked.clear();
		this.#commands.clear();
		for (const id of [...this.#jobs.keys()]) {
			this.#endJob(id, "failed", "fastsh ended, and the command with it.");
		}
	}

	#toShell(message: Message) {
		this.#child?.stdin.write(`${JSON.stringify(message)}\n`);
	}

	#toClaude(message: Message) {
		void this.#transport?.send(message).catch(() => {});
	}

	#fromClaude(message: Message) {
		if (this.#isClosed) return;
		const { id, method, params } = message;
		if (method === "initialize") this.#hello = message;
		if (!this.#child) {
			this.#start();
			if (this.#hello && method !== "initialize") {
				this.#toShell({ ...this.#hello, id: AGAIN });
				this.#toShell({ jsonrpc: "2.0", method: "notifications/initialized" });
			}
		}
		if (method === "notifications/cancelled") {
			// Nobody waits for it anymore, and fastsh doesn't answer it either.
			const gone = params?.requestId as Id;
			this.#stopWaiting(gone);
			this.#asked.delete(gone);
			this.#commands.delete(gone);
		}
		if (id !== undefined && method) this.#asked.set(id, method);
		if (method === "tools/call" && this.#described.has(String(params?.name))) {
			const { description, background, ...input } = (params?.arguments ??
				{}) as Record<string, unknown>;
			const isLimited = this.#limited.has(String(params?.name));
			const isCommand = isLimited && !("action" in input);
			if (id !== undefined && isCommand) {
				const command = commandOf(input);
				this.#commands.set(id, {
					id: `${this.#name}-${id}`,
					title:
						String(description ?? "").trim() || command.split("\n")[0] || "",
					command,
					startedAt: Date.now(),
				});
				const isWanted = background === true;
				this.#timers.set(
					id,
					setTimeout(
						() => this.#moveToBackground(id, isWanted),
						isWanted ? Math.min(BEGINS, this.times.holds) : this.times.holds,
					),
				);
			} else if (id !== undefined && isLimited) {
				this.#waitAtMost(id, sessionWait(input));
			}
			this.#toShell({
				...message,
				params: { ...params, arguments: isCommand ? limit(input) : input },
			});
			return;
		}
		this.#toShell(message);
	}

	#fromShell(line: string) {
		let message: Message;
		try {
			message = JSON.parse(line);
		} catch {
			return;
		}
		if (message.id === AGAIN) return;
		const isAnswer = message.id !== undefined && !message.method;
		const method = isAnswer ? this.#asked.get(message.id as Id) : undefined;
		if (isAnswer) {
			if (this.#jobs.has(message.id as Id)) {
				const { content, isError } = (message.result ?? {}) as {
					content?: { text?: string }[];
					isError?: boolean;
				};
				this.#endJob(
					message.id as Id,
					isError || message.error ? "failed" : "done",
					message.error?.message ??
						(content ?? []).flatMap(({ text }) => text ?? []).join("\n"),
				);
				return;
			}
			this.#stopWaiting(message.id as Id);
			this.#commands.delete(message.id as Id);
			// It was given up already.
			if (!this.#asked.delete(message.id as Id)) return;
		}
		const tools = message.result?.tools;
		if (method === "tools/list" && Array.isArray(tools)) {
			const described = (tools as Tool[]).map((tool) => {
				const next = describe(tool);
				if (next !== tool) this.#described.add(tool.name);
				if ("timeout_ms" in (tool.inputSchema?.properties ?? {})) {
					this.#limited.add(tool.name);
				}
				return next;
			});
			this.#toClaude({
				...message,
				result: { ...message.result, tools: described },
			});
			return;
		}
		this.#toClaude(message);
	}
}

/** For Claude, whose servers can run right here. */
export function describedShells(
	launches: Map<string, Launch>,
	folder: string,
	host: JobHost,
) {
	const shells: DescribedShell[] = [];
	const all: { jobs: Job[] }[] = [];
	const servers: Record<string, McpSdkServerConfigWithInstance> = {};
	for (const [name, launch] of launches) {
		const own: { jobs: Job[] } = { jobs: [] };
		all.push(own);
		const shell = new DescribedShell(launch, folder, {
			done: host.done,
			changed: (jobs) => {
				own.jobs = jobs;
				host.changed(all.flatMap(({ jobs }) => jobs));
			},
		});
		shells.push(shell);
		servers[name] = {
			type: "sdk",
			name,
			// Its own limits come first.
			timeout: 2 * MOST,
			// Claude only ever connects to it. Everything else is between the two ends.
			instance: shell as unknown as McpSdkServerConfigWithInstance["instance"],
		};
	}
	return {
		servers,
		stopJob: (id: string) => {
			for (const shell of shells) shell.stopJob(id);
		},
		stopJobs: () => {
			for (const shell of shells) shell.stopJobs();
		},
		close: () => {
			for (const shell of shells) shell.close();
		},
	};
}

/** The word that starts this program as a go-between instead of the server, see `main.ts`. */
export const RELAY = "shell-relay";
/** Where the go-between tells the app about commands in the background. */
export const JOBS_AT = "KUBYX_JOBS_AT";

/** For Codex and Gemini, which start their servers themselves. So the app gives it a program to start: its own server, as a go-between. */
export function relayCommand({ command, args }: Launch) {
	const isPacked = /\$bunfs|~BUN/.test(Bun.main);
	return {
		command: process.execPath,
		args: [
			...(isPacked ? [] : [join(import.meta.dir, "..", "main.ts")]),
			RELAY,
			command,
			...args,
		],
	};
}

/** The go-between itself: Codex at one end, fastsh at the other. Ends when Codex lets go. */
export async function relay([command = "", ...args]: string[]) {
	const url = process.env[JOBS_AT];
	delete process.env[JOBS_AT];
	const shell: DescribedShell = new DescribedShell(
		{ command, args, env: {} },
		process.cwd(),
		url
			? hostFromAfar(url, () => shell)
			: { changed: () => {}, done: () => {} },
	);
	const transport: Transport = {
		start: async () => {},
		send: async (message) => {
			process.stdout.write(`${JSON.stringify(message)}\n`);
		},
	};
	await shell.connect(transport);
	let rest = "";
	process.stdin.setEncoding("utf8");
	for await (const data of process.stdin) {
		const lines = (rest + data).split("\n");
		rest = lines.pop() ?? "";
		for (const line of lines) {
			if (line.trim()) transport.onmessage?.(JSON.parse(line) as Message);
		}
	}
	shell.close();
	process.exit(0);
}
