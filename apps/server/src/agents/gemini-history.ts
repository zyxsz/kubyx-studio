import { existsSync, readdirSync, readFileSync } from "node:fs";
import { readdir, readFile, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type {
	HistoryEntry,
	HistoryTurn,
	ToolGroup,
} from "@kubyx-studio/api/contract";
import { APP_NAME } from "./app-tools";
import type { GeminiServer, Opened } from "./gemini-server";
import { type GeminiCall, isAppServer, toMcp } from "./gemini-steps";
import { type Cut, cap, type History, toJson } from "./history";
import { serversOf } from "./studio-servers";

// Antigravity writes down every conversation, one step per line. Only reading it, never changing it.

const own = (home: string) => join(home, ".gemini", "antigravity-cli");

const logsOf = (id: string, home: string) =>
	join(own(home), "brain", id, ".system_generated", "logs");

/** One line of what it wrote down. */
export type GeminiStep = {
	step_index: number;
	source: string;
	type: string;
	status: string;
	created_at: string;
	content?: string;
	thinking?: string;
	model?: string;
	input_tokens?: number;
	cache_read_tokens?: number;
	output_tokens?: number;
	tool_calls?: { name: string; args?: Record<string, unknown> }[];
};

export const isConversation = (id: string) =>
	/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id);

export const toGeminiSteps = (file: string): GeminiStep[] =>
	file.split("\n").flatMap((line) => {
		if (!line.trim()) return [];
		try {
			return JSON.parse(line) as GeminiStep;
		} catch {
			// The last line may be half written.
			return [];
		}
	});

export async function readGeminiSteps(id: string, home = homedir()) {
	if (!isConversation(id)) return [];
	const folder = logsOf(id, home);
	const file = await readFile(
		join(folder, "transcript_full.jsonl"),
		"utf8",
	).catch(() => readFile(join(folder, "transcript.jsonl"), "utf8"));
	return toGeminiSteps(file);
}

/** Every value of a call is JSON of its own, such as "\"npm test\"". */
export const toArgs = (args: Record<string, unknown> = {}) =>
	Object.fromEntries(
		Object.entries(args).map(([name, value]) => {
			if (typeof value !== "string") return [name, value];
			try {
				return [name, JSON.parse(value) as unknown];
			} catch {
				return [name, value];
			}
		}),
	);

const startOf = ({ created_at }: GeminiStep) => Date.parse(created_at) || 0;
const isUsers = ({ type }: GeminiStep) => type === "USER_INPUT";

/** What the user wrote, without what Antigravity adds around it. */
export const saidByUser = ({ content = "" }: GeminiStep) =>
	(
		content.match(/^<USER_REQUEST>\n?([\s\S]*?)\n?<\/USER_REQUEST>/)?.[1] ??
		content
	).replace(EARLIER, "");

/** What a tool gave back, without the times in front. */
export const resultOf = ({ content = "" }: GeminiStep) =>
	content.replace(/^Created At: [^\n]*\n(?:Completed At: [^\n]*\n)?/, "");

/** Deletes conversations the app only made for itself, with their folders. */
export async function forgetGemini(ids: string[], home = homedir()) {
	const path = Bun.which("agy");
	// Its sub-agents have conversations of their own, such as the one that makes pictures.
	const all = ids
		.filter(isConversation)
		.flatMap((id) => [id, ...readChildren(id, home).map((child) => child.id)]);
	if (!path || all.length === 0) return;
	await Bun.spawn([path, "conversations", "clean", "--yes", ...all], {
		stdin: "ignore",
		stdout: "ignore",
		stderr: "ignore",
		windowsHide: true,
	}).exited;
	for (const id of all) {
		await rm(join(own(home), "brain", id), {
			recursive: true,
			force: true,
		}).catch(() => {});
	}
}

// Going back

/** A conversation that begins as a copy of another one, up to one of its steps. */
export const copyBefore = (id: string, step: number) => `${id}@${step}`;
export function readCopy(sessionId: string) {
	const [, id = "", step] = sessionId.match(/^([\da-f-]{36})@(\d+)$/i) ?? [];
	return step === undefined ? null : { id, step: Number(step) };
}

/** Antigravity only knows the second something was sent in. */
export const findStep = (steps: GeminiStep[], { at }: Cut) =>
	steps.find((step) => isUsers(step) && startOf(step) + 999 >= at);

const EARLIER = /^<earlier_conversation>[\s\S]*?<\/earlier_conversation>\s*/;
/** Plenty for a conversation, and still a small part of what Gemini holds. */
const MAX_EARLIER = 400_000;

/** The beginning of a conversation, for an agent that wasn't there. */
export function tellEarlier(steps: GeminiStep[]) {
	const short = (text: string, most: number) =>
		text.length > most ? `${text.slice(0, most)} […]` : text;
	const said = steps.flatMap((step) => {
		if (isUsers(step)) return `## The user\n${saidByUser(step)}`;
		if (step.type === "CHECKPOINT") {
			return `## Summary of what was before\n${step.content ?? ""}`;
		}
		if (step.type === "PLANNER_RESPONSE") {
			const calls = (step.tool_calls ?? []).map(
				({ name, args }) =>
					`(You called ${name}: ${short(toJson(toArgs(args)), 1500)})`,
			);
			const all = [step.content?.trim(), ...calls].filter(Boolean);
			return all.length > 0 ? `## You\n${all.join("\n")}` : [];
		}
		return step.source === "MODEL" && step.content
			? `## Result\n${short(resultOf(step), 3000)}`
			: [];
	});
	// The newest counts most.
	const all = said.join("\n\n");
	const kept =
		all.length > MAX_EARLIER ? `[…]\n${all.slice(-MAX_EARLIER)}` : all;
	return `<earlier_conversation>
This conversation goes on from an earlier one between you and the user, which is copied here from its beginning. All of it really happened, and you did what it says you did. Files may have changed since then, so look at them again before you change them. Don't mention this copy. What the user says now comes after it.

${kept.replaceAll("</earlier_conversation>", "")}
</earlier_conversation>`;
}

/** What a copy begins with, or nothing when the original is gone. */
export async function readEarlier(sessionId: string, home = homedir()) {
	const copy = readCopy(sessionId);
	if (!copy) return undefined;
	const steps = await readGeminiSteps(copy.id, home).catch(() => []);
	const before = steps.filter(({ step_index }) => step_index < copy.step);
	return before.length > 0 ? tellEarlier(before) : undefined;
}

export async function forkGemini(
	server: () => Promise<GeminiServer>,
	folder: string,
	sessionId: string,
	cut: Cut | null,
	home = homedir(),
): Promise<{ sessionId: string | null; tokens?: number }> {
	const copy = readCopy(sessionId);
	if (cut) {
		// Antigravity can only copy all of it. So the copy is a new one, which gets to read what was before.
		const id = copy?.id ?? sessionId;
		const steps = await readGeminiSteps(id, home);
		const at = findStep(steps, cut);
		if (at && !steps.slice(0, steps.indexOf(at)).some(isUsers)) {
			return { sessionId: null, tokens: 0 };
		}
		if (at) return { sessionId: copyBefore(id, at.step_index) };
	}
	// Nothing was said in it yet, so the same beginning can be copied again.
	if (copy) return { sessionId };
	const { sessionId: id } = await (await server()).request<Opened>(
		"session/fork",
		{ sessionId, cwd: folder, mcpServers: [] },
	);
	return { sessionId: id };
}

// History

export function toGeminiTurns(
	steps: GeminiStep[],
	servers: string[] = [],
): HistoryTurn[] {
	const turns: HistoryTurn[] = [];
	/** Calls whose result comes in a later step, in the same order. */
	const open: Extract<HistoryEntry, { type: "call" }>[] = [];
	for (const step of steps) {
		const at = startOf(step);
		if (isUsers(step) || turns.length === 0) {
			turns.push({
				id: String(step.step_index),
				startedAt: at,
				endedAt: at,
				entries: [],
			});
			open.length = 0;
		}
		const turn = turns.at(-1);
		if (!turn) continue;
		turn.endedAt = Math.max(turn.endedAt, at);
		if (isUsers(step)) {
			const text = saidByUser(step);
			turn.entries.push({
				type: "user",
				at,
				text: cap(text),
				isFromApp: text.startsWith("[From Kubyx Studio"),
			});
		} else if (step.type === "PLANNER_RESPONSE") {
			if (step.model) turn.model = step.model;
			const usage = turn.usage ?? { requests: 0, input: 0, read: 0, output: 0 };
			turn.usage = {
				requests: usage.requests + 1,
				input: usage.input + (step.input_tokens ?? 0),
				read: usage.read + (step.cache_read_tokens ?? 0),
				output: usage.output + (step.output_tokens ?? 0),
			};
			if (step.thinking?.trim()) {
				turn.entries.push({ type: "thinking", at, text: step.thinking.trim() });
			}
			if (step.content?.trim()) {
				turn.entries.push({ type: "agent", at, text: step.content });
			}
			for (const [index, { name, args }] of (step.tool_calls ?? []).entries()) {
				const rawInput = toArgs(args);
				const mcp = toMcp({ toolCallId: "", name, rawInput }, servers);
				const call: (typeof open)[number] = {
					type: "call",
					at,
					id: `${step.step_index}-${index}`,
					name: mcp?.tool ?? name,
					...(mcp && {
						server: isAppServer(mcp.server) ? APP_NAME : mcp.server,
					}),
					input: cap(toJson(mcp?.input ?? rawInput)),
					isFailed: false,
				};
				turn.entries.push(call);
				open.push(call);
			}
		} else if (step.type === "CHECKPOINT") {
			turn.entries.push({
				type: "note",
				at,
				title: "Older messages were summarized",
				text: step.content,
			});
		} else if (step.source === "SYSTEM") {
			turn.entries.push({
				type: "note",
				at,
				title: "From Antigravity",
				text: step.content,
			});
		} else {
			const call = open.shift();
			if (!call) continue;
			call.output = cap(resultOf(step));
			call.endedAt = at;
			call.isFailed = /ERROR|FAIL|CANCEL/.test(step.status);
		}
	}
	return turns;
}

export async function geminiHistory(
	sessionId: string,
	home = homedir(),
): Promise<History | null> {
	const copy = readCopy(sessionId);
	const steps = await readGeminiSteps(copy?.id ?? sessionId, home).catch(
		() => [],
	);
	const kept = copy
		? steps.filter(({ step_index }) => step_index < copy.step)
		: steps;
	if (kept.length === 0) return null;
	return {
		turns: toGeminiTurns(kept, Object.keys(serversOf("gemini", "", home))),
		instructions: [],
	};
}

// Tools

const ownTools = [
	["run_command", "Runs commands."],
	["read_file", "Reads files, pictures, sounds and videos."],
	["edit_file", "Changes files."],
	["write_file", "Writes files."],
	["search_web", "Searches the web."],
	["schedule", "Wakes it up later."],
	["invoke_subagent", "Starts a sub-agent."],
	["run_workflow", "Runs several sub-agents after a script."],
].map(([name = "", about]) => ({ name, about }));

/** Antigravity keeps what each server offers in a file per tool. */
export async function geminiTools(
	folder: string,
	home = homedir(),
): Promise<ToolGroup[]> {
	const groups = await Promise.all(
		Object.keys(serversOf("gemini", folder, home)).map(async (name) => {
			const at = join(own(home), "mcp", name);
			const files = await readdir(at).catch(() => []);
			const tools = await Promise.all(
				files
					.filter((file) => file.endsWith(".json"))
					.map(async (file) => {
						const about = JSON.parse(
							await readFile(join(at, file), "utf8"),
						) as { name?: string; description?: string; parameters?: unknown };
						return {
							name: about.name ?? file.replace(/\.json$/, ""),
							about: about.description,
							...(about.parameters !== undefined && {
								input: toJson(about.parameters),
							}),
							isOnDemand: true,
						};
					}),
			).catch(() => []);
			return {
				name,
				...(tools.length === 0 && { problem: "It didn’t start yet" }),
				tools,
			};
		}),
	);
	return [{ name: "Gemini", tools: ownTools }, ...groups];
}

// Sub-agents

export type GeminiChild = { id: string; role: string; step: number };

/** The sub-agents a conversation started. */
export function readChildren(id: string, home = homedir()): GeminiChild[] {
	const folder = join(own(home), "brain", id, ".system_generated", "subagents");
	if (!isConversation(id) || !existsSync(folder)) return [];
	return readdirSync(folder)
		.filter((name) => name.endsWith(".json"))
		.flatMap((name) => {
			try {
				const about = JSON.parse(readFileSync(join(folder, name), "utf8")) as {
					conversationId?: string;
					subagentDescriptor?: { role?: string };
					spawnStepIndex?: number;
				};
				const child = about.conversationId;
				if (!child) return [];
				return {
					id: child,
					role: about.subagentDescriptor?.role || "Subagent",
					step: about.spawnStepIndex ?? 0,
				};
			} catch {
				return [];
			}
		})
		.sort((a, b) => a.step - b.step);
}

/** A call of a sub-agent, the way the app gets those of the main agent. */
export const toChildCall = (
	step: GeminiStep,
	index: number,
): GeminiCall | null => {
	const call = step.tool_calls?.[index];
	return call
		? {
				toolCallId: `${step.step_index}-${index}`,
				name: call.name,
				rawInput: toArgs(call.args),
			}
		: null;
};
