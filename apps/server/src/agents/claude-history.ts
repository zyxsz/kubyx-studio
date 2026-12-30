import { open, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { forkSession } from "@anthropic-ai/claude-agent-sdk";
import type {
	ContextUsage,
	Goal,
	HistoryEntry,
	HistoryTurn,
	ToolGroup,
} from "@kubyx-studio/api/contract";
import { APP_NAME, APP_SERVER } from "./app-tools";
import { type Cut, cap, type History, textOf, toJson } from "./history";

/** One line of the file Claude Code keeps about a conversation. Only what's used here. */
export type Line = {
	type: string;
	subtype?: string;
	uuid?: string;
	timestamp?: string;
	isMeta?: boolean;
	isSidechain?: boolean;
	isCompactSummary?: boolean;
	origin?: { kind?: string };
	thinkingDurationMs?: number;
	compactMetadata?: { preTokens?: number; postTokens?: number };
	message?: {
		id?: string;
		model?: string;
		content?: string | Record<string, unknown>[];
		usage?: {
			input_tokens?: number;
			output_tokens?: number;
			cache_read_input_tokens?: number;
			cache_creation_input_tokens?: number;
		};
	};
	attachment?: {
		type: string;
		prompt?: unknown;
		source_uuid?: string;
		origin?: { kind?: string };
		systemPrompt?: string[];
		tools?: { name: string; description?: string; input_schema?: unknown }[];
		addedNames?: string[];
		removedNames?: string[];
		addedLines?: string[];
		/** Of a `goal_status`. `sentinel` means that the user set it or took it back, and nothing was checked. */
		met?: boolean;
		sentinel?: boolean;
		condition?: string;
		reason?: string;
		iterations?: number;
	};
};

const timeOf = ({ timestamp }: Line) =>
	timestamp ? Date.parse(timestamp) : Number.NaN;

const AT_ONCE = 1024 * 1024;
const LINE_END = 10;

/** Hands over one line after the other, so a file of 1.5 GB never is in the memory as a whole. False without a file. */
async function eachLine(path: string, use: (line: Buffer) => void) {
	const file = await open(path).catch(() => null);
	if (!file) return false;
	try {
		const buffer = Buffer.allocUnsafe(AT_ONCE);
		/** The beginning of a line that goes on in what's read next. */
		let begun: Buffer[] = [];
		while (true) {
			const { bytesRead } = await file.read(buffer, 0, AT_ONCE);
			if (bytesRead === 0) break;
			const read = buffer.subarray(0, bytesRead);
			let from = 0;
			while (true) {
				const end = read.indexOf(LINE_END, from);
				if (end < 0) break;
				const rest = read.subarray(from, end);
				use(begun.length > 0 ? Buffer.concat([...begun, rest]) : rest);
				begun = [];
				from = end + 1;
			}
			// The buffer is used again, so this needs a copy.
			if (from < bytesRead) begun.push(Buffer.from(read.subarray(from)));
		}
		if (begun.length > 0) use(Buffer.concat(begun));
		return true;
	} finally {
		await file.close();
	}
}

type Part = Record<string, unknown>;

/** Pictures say nothing here, and are most of a file. */
const withoutPictures = (content: unknown): unknown =>
	Array.isArray(content)
		? content.map((part: Part) =>
				part?.type === "image"
					? { type: "image" }
					: part?.type === "tool_result"
						? { ...part, content: withoutPictures(part.content) }
						: part,
			)
		: content;

function toLine(text: string): Line {
	// What tools gave back is in there a second time.
	const { toolUseResult: _, ...line } = JSON.parse(text) as Line & Part;
	const { message, attachment } = line;
	if (message) {
		message.content = withoutPictures(
			message.content,
		) as typeof message.content;
	}
	if (attachment) attachment.prompt = withoutPictures(attachment.prompt);
	return line;
}

/** Claude Code names the folder after the Project, but the conversation's own name is enough to find it. */
export async function readLines(
	sessionId: string,
	/** Only lines with one of these in them. */
	having: string[] = [],
): Promise<Line[] | null> {
	const root = join(
		process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude"),
		"projects",
	);
	for (const folder of await readdir(root).catch(() => [])) {
		const lines: Line[] = [];
		const isThere = await eachLine(
			join(root, folder, `${sessionId}.jsonl`),
			(line) => {
				if (line.length === 0) return;
				if (having.length > 0 && !having.some((text) => line.includes(text))) {
					return;
				}
				try {
					lines.push(toLine(line.toString("utf8")));
				} catch {
					// Still being written.
				}
			},
		);
		if (isThere) return lines;
	}
	return null;
}

/** Where the goal of a conversation stands, by what Claude Code wrote down about it. */
export function goalIn(
	lines: Line[],
): { goal: Goal | null; reached?: { text: string; reason: string } } | null {
	let goal = null as Goal | null;
	let found: ReturnType<typeof goalIn> = null;
	for (const line of lines) {
		const { attachment } = line;
		if (attachment?.type !== "goal_status" || line.isSidechain) continue;
		const { met, sentinel, condition = "", reason, iterations } = attachment;
		if (met) {
			goal = null;
			found = {
				goal,
				...(!sentinel && {
					reached: { text: condition, reason: reason ?? "" },
				}),
			};
			continue;
		}
		const before = goal;
		goal = {
			text: condition,
			setAt:
				sentinel || !before || before.text !== condition
					? timeOf(line) || Date.now()
					: before.setAt,
			checks: sentinel
				? 0
				: Math.max((before?.checks ?? 0) + 1, iterations ?? 0),
			reason: reason ?? null,
		};
		found = { goal };
	}
	return found;
}

export const claudeGoal = async (sessionId: string) =>
	goalIn((await readLines(sessionId, ['"goal_status"'])) ?? []);

/** Tokens in the context after a reply. */
const contextAfter = (usage: NonNullable<Line["message"]>["usage"]) =>
	(usage?.input_tokens ?? 0) +
	(usage?.cache_read_input_tokens ?? 0) +
	(usage?.cache_creation_input_tokens ?? 0) +
	(usage?.output_tokens ?? 0);

/** The last message that stays, and how full the context was then. */
export function findCut(lines: Line[], cut: Cut) {
	const own = lines.filter(
		({ uuid, isSidechain, type }) =>
			uuid && !isSidechain && type !== "custom-title",
	);
	const named = own.findIndex(
		({ uuid, attachment }) =>
			uuid === cut.id || attachment?.source_uuid === cut.id,
	);
	const isMessage = ({ type, message, attachment }: Line) =>
		attachment
			? attachment.type === "queued_command"
			: type === "user" &&
				!(
					Array.isArray(message?.content) &&
					message.content.some((part) => part.type === "tool_result")
				);
	// Threads from before messages had the same id in both places, and copies, are cut by time.
	const index =
		named >= 0
			? named
			: own.findIndex((line) => isMessage(line) && timeOf(line) >= cut.at);
	const kept = (index < 0 ? own : own.slice(0, index)).filter(
		({ type }) => type === "user" || type === "assistant" || type === "system",
	);
	const last = kept.findLast(({ message }) => message?.usage);
	return {
		upTo: kept.at(-1)?.uuid ?? null,
		tokens: contextAfter(last?.message?.usage),
	};
}

export async function forkClaude(
	folder: string,
	sessionId: string,
	cut: Cut | null,
) {
	if (!cut) {
		const fork = await forkSession(sessionId, { dir: folder });
		return { sessionId: fork.sessionId };
	}
	const lines = await readLines(sessionId);
	if (!lines) throw new Error("Claude no longer has this conversation.");
	const { upTo, tokens } = findCut(lines, cut);
	if (!upTo) return { sessionId: null, tokens: 0 };
	const fork = await forkSession(sessionId, {
		dir: folder,
		upToMessageId: upTo,
	});
	return { sessionId: fork.sessionId, tokens };
}

const isTyped = ({ origin }: { origin?: { kind?: string } }) =>
	origin?.kind === "human";

/** Claude Code writes commands and what they print as messages. */
function toCommandNote(text: string): string | null {
	const name = text.match(/<command-name>([^<]*)<\/command-name>/)?.[1];
	if (name) return name.trim();
	const output = text.match(
		/<local-command-(?:stdout|stderr)>([\s\S]*?)<\/local-command/,
	)?.[1];
	return output === undefined ? null : output.trim();
}

export function toTurns(lines: Line[]): HistoryTurn[] {
	const turns: HistoryTurn[] = [];
	const calls = new Map<string, Extract<HistoryEntry, { type: "call" }>>();
	/** One reply is written in several lines, and each repeats how many tokens it took. */
	const counted = new Set<string>();
	const turnAt = (at: number, id: string) => {
		const last = turns.at(-1);
		if (last) return last;
		const first: HistoryTurn = { id, startedAt: at, endedAt: at, entries: [] };
		turns.push(first);
		return first;
	};
	for (const line of lines) {
		const at = timeOf(line);
		if (line.isSidechain || !line.uuid || Number.isNaN(at)) continue;
		const { uuid, message, attachment } = line;
		const add = (entry: HistoryEntry) => {
			const turn = turnAt(at, uuid);
			turn.entries.push(entry);
			turn.endedAt = Math.max(turn.endedAt, at);
		};
		if (line.type === "system" && line.subtype === "compact_boundary") {
			const { preTokens } = line.compactMetadata ?? {};
			add({
				type: "note",
				at,
				title: preTokens
					? `Older messages were summarized, at ${preTokens.toLocaleString("en")} tokens`
					: "Older messages were summarized",
			});
		} else if (attachment?.type === "queued_command") {
			add({
				type: "user",
				at,
				text: cap(textOf(attachment.prompt)),
				isFromApp: !isTyped(attachment),
			});
		} else if (line.type === "user" && message?.content !== undefined) {
			const { content } = message;
			const results = Array.isArray(content)
				? content.filter(({ type }) => type === "tool_result")
				: [];
			for (const result of results) {
				const call = calls.get(String(result.tool_use_id));
				if (!call) continue;
				call.endedAt = at;
				call.output = cap(textOf(result.content));
				call.isFailed = result.is_error === true;
				const turn = turns.at(-1);
				if (turn) turn.endedAt = Math.max(turn.endedAt, at);
			}
			if (results.length > 0) continue;
			const text = textOf(content);
			if (line.isCompactSummary) {
				add({ type: "note", at, title: "The summary", text: cap(text) });
				continue;
			}
			const note = toCommandNote(text);
			if (note !== null) {
				if (note) add({ type: "note", at, title: note });
				continue;
			}
			if (line.isMeta) {
				add({
					type: "note",
					at,
					title: "Added by Claude Code",
					text: cap(text),
				});
				continue;
			}
			turns.push({ id: uuid, startedAt: at, endedAt: at, entries: [] });
			add({ type: "user", at, text: cap(text), isFromApp: !isTyped(line) });
		} else if (line.type === "assistant" && Array.isArray(message?.content)) {
			const turn = turnAt(at, uuid);
			if (message.model && message.model !== "<synthetic>") {
				turn.model = message.model;
			}
			const { id = uuid, usage } = message;
			if (usage && !counted.has(id)) {
				counted.add(id);
				const before = turn.usage ?? {
					requests: 0,
					input: 0,
					read: 0,
					output: 0,
				};
				turn.usage = {
					requests: before.requests + 1,
					input:
						before.input +
						(usage.input_tokens ?? 0) +
						(usage.cache_creation_input_tokens ?? 0),
					read: before.read + (usage.cache_read_input_tokens ?? 0),
					output: before.output + (usage.output_tokens ?? 0),
				};
			}
			for (const block of message.content) {
				if (block.type === "text") {
					add({ type: "agent", at, text: String(block.text) });
				} else if (block.type === "thinking") {
					const seconds = (line.thinkingDurationMs ?? 0) / 1000;
					add({
						type: "thinking",
						at,
						text: String(block.thinking ?? ""),
						...(seconds > 0 && { seconds }),
					});
				} else if (block.type === "tool_use") {
					const [, server, tool] =
						String(block.name).match(/^mcp__(.+?)__(.+)$/) ?? [];
					const call: Extract<HistoryEntry, { type: "call" }> = {
						type: "call",
						at,
						id: String(block.id),
						name: tool ?? String(block.name),
						...(server && {
							server: server === APP_SERVER ? APP_NAME : server,
						}),
						input: cap(toJson(block.input)),
						isFailed: false,
					};
					calls.set(call.id, call);
					add(call);
				}
			}
		}
	}
	return turns.filter(({ entries }) => entries.length > 0);
}

/** The tools Claude had with its last message, by where they come from. */
export function toTools(lines: Line[]): ToolGroup[] {
	const snapshots = lines.flatMap(({ attachment }) =>
		attachment?.type === "prompt_snapshot" && attachment.tools
			? [attachment.tools]
			: [],
	);
	const loaded = new Map(
		snapshots.at(-1)?.map((tool) => [tool.name, tool]) ?? [],
	);
	const waiting = new Map<string, string | undefined>();
	for (const { attachment } of lines) {
		if (attachment?.type !== "deferred_tools_delta") continue;
		for (const name of attachment.removedNames ?? []) waiting.delete(name);
		attachment.addedNames?.forEach((name) => {
			const line = attachment.addedLines?.find((other) =>
				other.startsWith(`${name}:`),
			);
			waiting.set(name, line?.slice(name.length + 1).trim());
		});
	}
	const groups = new Map<string, ToolGroup>();
	const add = (
		name: string,
		tool: Omit<ToolGroup["tools"][number], "name">,
	) => {
		const [, server, short] = name.match(/^mcp__(.+?)__(.+)$/) ?? [];
		const from = !server
			? "Claude Code"
			: server === APP_SERVER
				? APP_NAME
				: server.replaceAll("_", " ");
		const group = groups.get(from) ?? { name: from, tools: [] };
		group.tools.push({ name: short ?? name, ...tool });
		groups.set(from, group);
	};
	for (const [name, { description, input_schema }] of loaded) {
		add(name, {
			about: description,
			input: input_schema ? toJson(input_schema) : undefined,
		});
	}
	for (const [name, about] of waiting) {
		if (!loaded.has(name)) add(name, { about, isOnDemand: true });
	}
	return [...groups.values()];
}

export async function claudeHistory(
	sessionId: string,
): Promise<History | null> {
	const lines = await readLines(sessionId);
	if (!lines) return null;
	const prompt = lines.findLast(
		({ attachment }) => attachment?.type === "prompt_snapshot",
	)?.attachment?.systemPrompt;
	const text = prompt?.filter(Boolean).join("\n\n");
	return {
		turns: toTurns(lines),
		instructions: text ? [{ name: "System prompt", text }] : [],
	};
}

export const claudeTools = async (sessionId: string) =>
	toTools(
		(await readLines(sessionId, [
			'"prompt_snapshot"',
			'"deferred_tools_delta"',
		])) ?? [],
	);

/** What Claude Code's /context says. Only the parts that are used here. */
export type ClaudeContext = {
	categories: { id?: string; name: string; tokens: number; kind: string }[];
	totalTokens: number;
	rawMaxTokens: number;
	autoCompactThreshold?: number;
	isAutoCompactEnabled: boolean;
	messageBreakdown?: {
		toolCallTokens: number;
		toolResultTokens: number;
		attachmentTokens: number;
		assistantMessageTokens: number;
		userMessageTokens: number;
	};
};

const names: Record<string, string> = {
	system_prompt: "Instructions",
	system_tools: "Claude Code’s tools",
	mcp_tools: "MCP tools",
	mcp_instructions: "MCP instructions",
	custom_agents: "Kinds of sub-agents",
	memory_files: "CLAUDE.md and memory",
	skills: "Skills",
	messages: "Messages",
};

export function toContextUsage(context: ClaudeContext): ContextUsage {
	const { categories, messageBreakdown: said } = context;
	const parts = categories
		.filter(({ kind }) => kind === "used")
		.map(({ id = "", name, tokens }) => ({
			name: names[id] ?? name,
			tokens,
			id,
		}));
	const messages = parts.find(({ id }) => id === "messages");
	const split = said
		? [
				{ name: "Your messages", tokens: said.userMessageTokens },
				{ name: "The agent’s messages", tokens: said.assistantMessageTokens },
				{ name: "Tool calls", tokens: said.toolCallTokens },
				{ name: "Tool results", tokens: said.toolResultTokens },
				{ name: "Reminders and files", tokens: said.attachmentTokens },
			]
		: [];
	const total = split.reduce((sum, { tokens }) => sum + tokens, 0);
	const list =
		messages && total > 0
			? [
					...parts.filter((part) => part !== messages),
					// The parts are counted another way than the whole, so they're made to fit.
					...split.map(({ name, tokens }) => ({
						name,
						tokens: Math.round((tokens / total) * messages.tokens),
					})),
				]
			: parts;
	return {
		used: context.totalTokens,
		limit: context.rawMaxTokens,
		parts: list
			.map(({ name, tokens }) => ({ name, tokens }))
			.filter(({ tokens }) => tokens > 0)
			.sort((a, b) => b.tokens - a.tokens),
		shortensAt: context.isAutoCompactEnabled
			? (context.autoCompactThreshold ?? null)
			: null,
		onDemand: categories
			.filter(({ kind }) => kind === "deferred")
			.reduce((sum, { tokens }) => sum + tokens, 0),
		isEstimate: false,
	};
}
