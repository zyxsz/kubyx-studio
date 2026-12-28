import type {
	ContextUsage,
	HistoryEntry,
	HistoryTurn,
	Item,
	StepAction,
} from "@kubyx-studio/api/contract";
import { FEEDBACK } from "../feedback/tools";
import { toPlainText } from "./message";

/** What a Provider kept about a conversation. */
export type History = {
	turns: HistoryTurn[];
	instructions: { name: string; text: string }[];
};

/** Everything from this message on is left out of a fork. */
export type Cut = { id: string; at: number };

const MAX_TEXT = 100_000;

/** Whole, unless it's so long that nobody could read it anyway. */
export const cap = (text: string) =>
	text.length <= MAX_TEXT
		? text
		: `${text.slice(0, MAX_TEXT)}\n… and ${(text.length - MAX_TEXT).toLocaleString("en")} more characters`;

export const toJson = (value: unknown) =>
	typeof value === "string" ? value : (JSON.stringify(value, null, 2) ?? "");

/** Text and pictures of a message or a result, as text. */
export function textOf(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return content ? toJson(content) : "";
	return content
		.map((part: Record<string, unknown>) =>
			typeof part.text === "string"
				? part.text
				: /image/i.test(String(part.type))
					? "[Picture]"
					: toJson(part),
		)
		.join("\n");
}

/** Code and JSON have fewer characters in a token than prose, so this is only close. */
const tokensOf = (text = "") => Math.round(text.length / 3.6);

/** What fills the context, guessed from what was said since older messages were last summarized. */
export function estimateContext(
	turns: HistoryTurn[],
	used: number,
	limit: number,
): ContextUsage {
	const all = turns.flatMap(({ entries }) => entries);
	const from = all.findLastIndex(({ type }) => type === "note");
	const counts = { user: 0, agent: 0, calls: 0, results: 0 };
	for (const entry of all.slice(from + 1)) {
		if (entry.type === "user") counts.user += tokensOf(entry.text);
		if (entry.type === "agent") counts.agent += tokensOf(entry.text);
		if (entry.type !== "call") continue;
		counts.calls += tokensOf(entry.input);
		counts.results += tokensOf(entry.output);
	}
	const said = Object.values(counts).reduce((sum, count) => sum + count, 0);
	// Guesses never add up to more than what's really there.
	const scale = said > used * 0.95 ? (used * 0.95) / said : 1;
	const parts = [
		{ name: "Your messages", tokens: counts.user },
		{ name: "The agent’s messages", tokens: counts.agent },
		{ name: "Tool calls", tokens: counts.calls },
		{ name: "Tool results", tokens: counts.results },
	].map(({ name, tokens }) => ({ name, tokens: Math.round(tokens * scale) }));
	const rest = used - parts.reduce((sum, { tokens }) => sum + tokens, 0);
	return {
		used,
		limit,
		parts: [
			...parts,
			{ name: "Instructions, tools and thinking", tokens: rest },
		]
			.filter(({ tokens }) => tokens > 0)
			.sort((a, b) => b.tokens - a.tokens),
		shortensAt: null,
		onDemand: 0,
		isEstimate: true,
	};
}

function toCall(action: StepAction): {
	name: string;
	server?: string;
	input: string;
	output?: string;
} {
	switch (action.type) {
		case "explore":
			return {
				name: "Look around",
				input: [...action.files, ...action.searches].join("\n"),
			};
		case "images":
			return { name: "Look at pictures", input: action.files.join("\n") };
		case "workflow":
			return {
				name: `workflow_${action.tool}`,
				input: action.about,
				output: action.text,
			};
		case "edit":
			return { name: "Edit", input: action.path, output: action.patch };
		case "command":
			return { name: "Command", input: action.command, output: action.output };
		case "web":
			return { name: "Web", input: action.query };
		case "delegate":
			return { name: "Sub-agent", input: action.about };
		case "thread":
			return {
				name: `thread_${action.tool}`,
				input: action.about,
				output: action.text,
			};
		case "schedule":
			return {
				name: `schedule_${action.tool}`,
				input: action.about,
				output: action.text,
			};
		case "limits":
			return { name: "usage_limits", input: "", output: action.text };
		case "skill":
			return { name: "Skill", input: action.name };
		case "studio":
			return {
				name: `studio_${action.tool}`,
				input: action.input ?? action.about,
				output: action.output,
			};
		case "memory":
			return {
				name: `memory_${action.tool}`,
				input: action.about,
				output: action.text,
			};
		case "design":
			return {
				name: `design_${action.tool}`,
				input: action.about,
				output: action.text,
			};
		case "model":
			return {
				name: `model_${action.tool}`,
				input: action.about,
				output: action.text,
			};
		case "picture":
			return {
				name: `image_${action.tool}`,
				input: action.prompt ?? action.about,
				output: action.files?.join("\n") ?? action.text,
			};
		case "issue":
			return {
				name: `issue_${action.tool}`,
				input: action.about,
				output: action.text,
			};
		case "sound":
			return {
				name: `sound_${action.tool}`,
				input: action.about,
				output: action.text,
			};
		case "feedback":
			return { name: FEEDBACK, input: `${action.title}\n${action.text}` };
		case "page":
		case "browser":
			return {
				name: `${action.type}_${action.tool}`,
				input: action.about,
				output: action.text,
			};
		case "notify":
			return {
				name: "notify_user",
				input: `${action.title}\n${action.text}`,
			};
		case "alone":
			return { name: "work_alone", input: action.on ? "on" : "off" };
		case "ask":
			return {
				name: "ask_user",
				input: action.questions.map(({ question }) => question).join("\n"),
				output: action.answers?.join("\n"),
			};
		case "tool":
			return { name: action.name, server: action.server, input: "" };
	}
}

/** The same, from what the app itself kept. For Threads whose Provider has nothing, such as subagents. */
export function fromItems(items: Item[]): HistoryTurn[] {
	const turns: HistoryTurn[] = [];
	for (const item of items) {
		const isStart = item.kind === "user" && !item.steered;
		if (isStart || turns.length === 0) {
			turns.push({
				id: item.id,
				startedAt: item.at,
				endedAt: item.at,
				entries: [],
			});
		}
		const turn = turns.at(-1);
		if (!turn) continue;
		turn.endedAt = Math.max(
			turn.endedAt,
			(item.kind === "step" && item.endedAt) || item.at,
		);
		const entry = toEntry(item);
		if (entry) turn.entries.push(entry);
	}
	return turns;
}

function toEntry(item: Item): HistoryEntry | null {
	const { id, at } = item;
	switch (item.kind) {
		case "user":
			return {
				type: "user",
				at,
				text: toPlainText(item.text),
				isFromApp: item.fromAgent ?? false,
			};
		case "agent":
			return { type: "agent", at, text: item.text };
		case "step":
			return {
				type: "call",
				id,
				at,
				endedAt: item.endedAt,
				isFailed: item.status === "failed",
				...toCall(item.action),
				...(item.error && { output: item.error }),
			};
		case "report":
			return {
				type: "note",
				at,
				title: `${item.title} answered`,
				text: item.text,
			};
		case "notice":
			return { type: "note", at, title: item.notice, text: item.detail };
		case "outcome":
			return null;
	}
}
