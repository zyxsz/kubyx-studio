import { open } from "node:fs/promises";
import type {
	HistoryEntry,
	HistoryTurn,
	ToolGroup,
} from "@kubyx-studio/api/contract";
import { APP_NAME } from "./app-tools";
import type { CodexServer } from "./codex-server";
import { type Cut, cap, type History, textOf, toJson } from "./history";

type Item = Record<string, unknown> & {
	type: string;
	id: string;
	startedAtMs?: number | null;
	completedAtMs?: number | null;
};

export type Turn = {
	id: string;
	items: Item[];
	startedAt: number | null;
	completedAt: number | null;
};

async function readTurns(server: CodexServer, threadId: string) {
	const turns: Turn[] = [];
	let cursor: string | null = null;
	do {
		const page: { data: Turn[]; nextCursor: string | null } =
			await server.request("thread/turns/list", {
				threadId,
				cursor,
				limit: 50,
				sortDirection: "asc",
				itemsView: "full",
				deferImages: true,
			});
		turns.push(...page.data);
		cursor = page.nextCursor;
	} while (cursor);
	return turns;
}

/** Codex only knows the second a turn began in, but the millisecond of its first message. */
const startOf = ({ items, startedAt }: Turn) =>
	items.find((item) => item.startedAtMs)?.startedAtMs ??
	(startedAt === null ? 0 : startedAt * 1000 + 999);

/** The first turn that's left out. */
export const findTurn = (turns: Turn[], { at }: Cut) =>
	turns.find((turn) => startOf(turn) >= at);

export async function forkCodex(
	server: CodexServer,
	threadId: string,
	folder: string,
	cut: Cut | null,
) {
	const turns = cut ? await readTurns(server, threadId) : [];
	const before = cut ? findTurn(turns, cut) : undefined;
	if (before && before === turns[0]) return { sessionId: null, tokens: 0 };
	const { thread } = await server.request<{ thread: { id: string } }>(
		"thread/fork",
		{
			threadId,
			cwd: folder,
			excludeTurns: true,
			...(before && { beforeTurnId: before.id }),
		},
	);
	return { sessionId: thread.id };
}

function toEntries(item: Item, fallback: number): HistoryEntry[] {
	const at = item.startedAtMs ?? fallback;
	const text = (value: unknown) => (typeof value === "string" ? value : "");
	const call = (
		about: { name: string; server?: string; input: unknown; output?: unknown },
		isFailed = item.status === "failed" || item.status === "declined",
	): HistoryEntry[] => [
		{
			type: "call",
			at,
			id: item.id,
			isFailed,
			name: about.name,
			server: about.server,
			input: cap(toJson(about.input)),
			...(item.completedAtMs && { endedAt: item.completedAtMs }),
			...(about.output !== undefined && { output: cap(textOf(about.output)) }),
		},
	];
	switch (item.type) {
		case "userMessage":
			return [
				{
					type: "user",
					at,
					text: cap(
						textOf(
							(item.content as Item[]).filter(({ type }) => type !== "skill"),
						),
					),
					isFromApp: false,
				},
			];
		case "agentMessage":
			return [{ type: "agent", at, text: text(item.text) }];
		case "reasoning": {
			const words = [
				...(item.summary as string[]),
				...(item.content as string[]),
			].join("\n\n");
			const seconds = ((item.completedAtMs ?? at) - at) / 1000;
			return [
				{
					type: "thinking",
					at,
					text: words,
					...(seconds > 0 && { seconds }),
				},
			];
		}
		case "commandExecution": {
			const code = item.exitCode;
			return call({
				name: "shell",
				input: `${text(item.command)}\n\n# in ${text(item.cwd)}`,
				output: `${text(item.aggregatedOutput)}${
					typeof code === "number" && code !== 0 ? `\n(Exit code ${code})` : ""
				}`,
			});
		}
		case "fileChange": {
			const changes = item.changes as { path: string; diff: string }[];
			return call({
				name: "apply_patch",
				input: changes
					.map(({ path, diff }) => `# ${path}\n${diff}`)
					.join("\n\n"),
			});
		}
		case "mcpToolCall": {
			const result = item.result as { content?: unknown } | null;
			const error = item.error as { message: string } | null;
			return call({
				name: text(item.tool),
				server: text(item.server),
				input: item.arguments,
				output: error?.message ?? result?.content,
			});
		}
		case "dynamicToolCall":
			return call({
				name: text(item.tool),
				server: APP_NAME,
				input: item.arguments,
				output: item.contentItems ?? undefined,
			});
		case "contextCompaction":
			return [{ type: "note", at, title: "Older messages were summarized" }];
		default: {
			const {
				type,
				id: _,
				startedAtMs: __,
				completedAtMs: ___,
				...rest
			} = item;
			return call({ name: type, input: rest });
		}
	}
}

export const toTurns = (turns: Turn[]): HistoryTurn[] =>
	turns.map((turn) => {
		const startedAt = Math.min(startOf(turn), (turn.startedAt ?? 0) * 1000);
		return {
			id: turn.id,
			startedAt,
			endedAt: turn.completedAt ? turn.completedAt * 1000 : Date.now(),
			entries: turn.items.flatMap((item) => toEntries(item, startedAt)),
		};
	});

type McpServer = {
	name: string;
	runtimeStatus: string | null;
	toolsError: string | null;
	tools: Record<string, { description?: string; inputSchema?: unknown }>;
};

const ownTools = [
	["shell", "Runs commands."],
	["apply_patch", "Changes files."],
	["web_search", "Searches the web."],
	["view_image", "Looks at a picture on this computer."],
	["spawn_agent", "Starts a sub-agent."],
].map(([name = "", about]) => ({ name, about }));

/** Codex says which MCP servers it uses. Its own tools are always the same. */
/** Codex waits for every MCP server, also for ones that never start. */
const PATIENCE = 10_000;
/** Still being looked up, so asking again soon is quick. */
const asked = new Map<string, Promise<ToolGroup[]>>();

export function codexTools(server: CodexServer, threadId: string) {
	const known = asked.get(threadId);
	const looking = known ?? readTools(server, threadId);
	if (!known) {
		asked.set(threadId, looking);
		const forget = () => setTimeout(() => asked.delete(threadId), 60_000);
		looking.then(forget, () => asked.delete(threadId));
	}
	return Promise.race([
		looking,
		new Promise<ToolGroup[]>((resolve) =>
			setTimeout(
				() =>
					resolve([
						{ name: "Codex", tools: ownTools },
						{
							name: "MCP servers",
							problem: "Some are still starting. Look again in a moment",
							tools: [],
						},
					]),
				PATIENCE,
			),
		),
	]);
}

async function readTools(
	server: CodexServer,
	threadId: string,
): Promise<ToolGroup[]> {
	const list = (about: Record<string, unknown>) =>
		server.request<{ data: McpServer[] }>("mcpServerStatus/list", {
			detail: "toolsAndAuthOnly",
			...about,
		});
	// The servers of a conversation that's open are already running. Otherwise Codex starts them all.
	const { data } = await list({ threadId }).catch(() => list({}));
	return [
		{ name: "Codex", tools: ownTools },
		...data
			.filter(({ runtimeStatus }) => runtimeStatus !== "disabled")
			.map(({ name, runtimeStatus, toolsError, tools }) => ({
				name,
				...((toolsError || runtimeStatus === "failed") && {
					problem: toolsError?.split("\n")[0] ?? "It didn’t start",
				}),
				tools: Object.entries(tools).map(([tool, about]) => ({
					name: tool,
					about: about.description,
					input: about.inputSchema ? toJson(about.inputSchema) : undefined,
				})),
			})),
	];
}

type Told = {
	type?: string;
	payload?: {
		type?: string;
		role?: string;
		content?: { text?: string }[];
		base_instructions?: { text?: string };
	};
};

/** What each part is about, by how it begins. */
const parts: [RegExp, string][] = [
	[/^You are Codex/, "Codex"],
	[/^<skills_instructions>/, "Skills"],
	[/^<permissions/, "Permissions"],
	[/^<tools>/, "Tools it can load"],
	[/^<multi_agent/, "Sub-agents"],
	[/^# AGENTS\.md/, "AGENTS.md"],
	[/^<environment_context>/, "This PC"],
];

/** What Codex was told before the first message: this app's instructions first, then its own. */
export function toInstructions(lines: string[]): History["instructions"] {
	const found = new Map<string, string[]>();
	const add = (name: string, text: string) => {
		const texts = found.get(name) ?? [];
		if (!texts.includes(text)) found.set(name, [...texts, text]);
	};
	for (const line of lines) {
		const { type, payload } = JSON.parse(line) as Told;
		const base = payload?.base_instructions?.text?.trim();
		if (type === "session_meta" && base) add("Codex", base);
		if (payload?.type !== "message") continue;
		if (payload.role !== "developer" && payload.role !== "user") break;
		for (const { text = "" } of payload.content ?? []) {
			const told = text.trim();
			if (!told) continue;
			const name = parts.find(([begin]) => begin.test(told))?.[1];
			if (name) add(name, told);
			// The first real message.
			else if (payload.role === "user") return inOrder(found);
			else add(APP_NAME, told);
		}
	}
	return inOrder(found);
}

const inOrder = (found: Map<string, string[]>) =>
	[...found]
		.sort(([a], [b]) => Number(b === APP_NAME) - Number(a === APP_NAME))
		.map(([name, texts]) => ({ name, text: texts.join("\n\n") }));

/** They're all at the beginning of Codex's own file. */
const FIRST_LINES = 60;

async function readInstructions(path: string | null) {
	const file = path && (await open(path).catch(() => null));
	if (!file) return [];
	try {
		const lines: string[] = [];
		for await (const line of file.readLines()) {
			if (lines.push(line) >= FIRST_LINES) break;
		}
		return toInstructions(lines);
	} catch {
		// Another version of Codex may write it in another way.
		return [];
	} finally {
		await file.close().catch(() => {});
	}
}

export async function codexHistory(
	server: CodexServer,
	threadId: string,
): Promise<History> {
	const [turns, { thread }] = await Promise.all([
		readTurns(server, threadId),
		server.request<{ thread: { path: string | null } }>("thread/read", {
			threadId,
		}),
	]);
	return {
		turns: toTurns(turns),
		instructions: await readInstructions(thread.path),
	};
}
