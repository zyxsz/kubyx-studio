import type { StepAction } from "@kubyx-studio/api/contract";
import { shortPath, toRead } from "../files";
import { APP_SERVER, toAppAction } from "./app-tools";

type Input = Record<string, unknown>;

const text = (value: unknown) => (typeof value === "string" ? value : "");
export const MAX_PATCH = 200_000;
export const MAX_OUTPUT = 20_000;
const LIVE_LINES = 60;

/** Claude's own bookkeeping. It isn't something the user needs to follow. */
const quiet = new Set([
	"TodoWrite",
	"TaskCreate",
	"TaskUpdate",
	"TaskGet",
	"TaskList",
	"TaskOutput",
	"ToolSearch",
]);

/** What a tool call means to the user, or null when it isn't worth showing. */
export function toAction(
	name: string,
	input: Input,
	folder: string,
): StepAction | null {
	if (quiet.has(name)) return null;
	const app = `mcp__${APP_SERVER}__`;
	if (name.startsWith(app)) return toAppAction(name.slice(app.length), input);
	switch (name) {
		case "Read":
			return toRead([shortPath(folder, text(input.file_path))]);
		case "Glob":
		case "Grep":
			return { type: "explore", files: [], searches: [text(input.pattern)] };
		case "Edit":
		case "Write":
		case "NotebookEdit":
			return {
				type: "edit",
				path: shortPath(
					folder,
					text(input.file_path) || text(input.notebook_path),
				),
				isNew: false,
				added: 0,
				removed: 0,
			};
		case "Bash":
		case "PowerShell":
			return {
				type: "command",
				command: text(input.command),
				about: text(input.description) || undefined,
			};
		case "WebFetch":
			return { type: "web", query: text(input.url) };
		case "WebSearch":
			return { type: "web", query: text(input.query) };
		case "Agent":
		case "Task":
			return { type: "delegate", about: text(input.description) };
		case "Skill":
			return { type: "skill", name: text(input.skill) };
	}
	const jobs = Array.isArray(input.jobs)
		? input.jobs.map((job) => (typeof job === "string" ? job : text(job?.cmd)))
		: [];
	const commands = [
		input.command ?? input.cmd ?? input.cmds ?? jobs.filter(Boolean),
	]
		.flat()
		.filter((one) => typeof one === "string");
	if (commands.length > 0) {
		return {
			type: "command",
			command: commands.join("\n"),
			...(commands.length > 1 && { commands }),
			...(text(input.description) && { about: text(input.description) }),
		};
	}
	const [, server, tool] = name.match(/^mcp__(.+?)__(.+)$/) ?? [];
	return server && tool
		? { type: "tool", name: tool, server }
		: { type: "tool", name };
}

type Hunk = {
	oldStart: number;
	oldLines: number;
	newStart: number;
	newLines: number;
	lines: string[];
};

export function toPatch(path: string, hunks: Hunk[]) {
	const body = hunks
		.map(
			(hunk) =>
				`@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@\n${hunk.lines.join("\n")}`,
		)
		.join("\n");
	return `--- a/${path}\n+++ b/${path}\n${body}\n`;
}

/** A finished tool call, with what came out of it. */
export function withResult(
	action: StepAction,
	output: unknown,
	message: string,
): StepAction {
	if (action.type === "command") {
		return { ...action, output: message.slice(-MAX_OUTPUT) || undefined };
	}
	if (action.type !== "edit") return action;
	const result = (output ?? {}) as {
		type?: string;
		content?: string;
		structuredPatch?: Hunk[];
	};
	const { live: _, ...rest } = action;
	let hunks = result.structuredPatch ?? [];
	const isNew = result.type === "create";
	if (isNew && hunks.length === 0 && result.content) {
		const lines = result.content.replace(/\n$/, "").split("\n");
		hunks = [
			{
				oldStart: 0,
				oldLines: 0,
				newStart: 1,
				newLines: lines.length,
				lines: lines.map((line) => `+${line}`),
			},
		];
	}
	const lines = hunks.flatMap((hunk) => hunk.lines);
	const patch = hunks.length > 0 ? toPatch(action.path, hunks) : undefined;
	return {
		...rest,
		isNew,
		added: lines.filter((line) => line.startsWith("+")).length,
		removed: lines.filter((line) => line.startsWith("-")).length,
		patch: patch && patch.length <= MAX_PATCH ? patch : undefined,
	};
}

/** What an edit is about to do, from its input alone. Line numbers aren't known yet. */
export function toProposal(path: string, input: Input): string | undefined {
	const split = (value: unknown) =>
		text(value) ? text(value).replace(/\n$/, "").split("\n") : [];
	const before = split(input.old_string);
	const after = split(input.content ?? input.new_string);
	if (before.length + after.length === 0) return undefined;
	const patch = toPatch(path, [
		{
			oldStart: before.length > 0 ? 1 : 0,
			oldLines: before.length,
			newStart: after.length > 0 ? 1 : 0,
			newLines: after.length,
			lines: [
				...before.map((line) => `-${line}`),
				...after.map((line) => `+${line}`),
			],
		},
	]);
	return patch.length <= MAX_PATCH ? patch : undefined;
}

/** One string field out of JSON that's still arriving. */
export function readPartial(json: string, field: string): string | undefined {
	const start = json.match(new RegExp(`"${field}"\\s*:\\s*"`));
	if (start?.index === undefined) return undefined;
	const from = start.index + start[0].length;
	let to = from;
	while (to < json.length && json[to] !== '"') {
		// An escape that's cut off isn't readable yet.
		const length = json[to] !== "\\" ? 1 : json[to + 1] === "u" ? 6 : 2;
		if (to + length > json.length) break;
		to += length;
	}
	try {
		return JSON.parse(`"${json.slice(from, to)}"`);
	} catch {
		return undefined;
	}
}

/** A file that's being written: its path, and the newest lines. */
export function toLiveEdit(
	json: string,
	folder: string,
): Extract<StepAction, { type: "edit" }> | null {
	const path = readPartial(json, "file_path");
	const code =
		readPartial(json, "content") ?? readPartial(json, "new_string") ?? "";
	// Until the next field starts, the path may still be half there.
	if (!path || !code) return null;
	const lines = code.split("\n");
	const from = Math.max(0, lines.length - LIVE_LINES);
	return {
		type: "edit",
		path: shortPath(folder, path),
		isNew: false,
		added: code.endsWith("\n") ? lines.length - 1 : lines.length,
		removed: 0,
		live: { code: lines.slice(from).join("\n"), firstLine: from + 1 },
	};
}
