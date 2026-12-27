import {
	CODEX_IMAGES,
	type StepAction,
	type StepStatus,
} from "@kubyx-studio/api/contract";
import { shortPath, toRead } from "../files";
import { toAppAction, withAppResult } from "./app-tools";
import { MAX_OUTPUT, MAX_PATCH, toAction, toPatch } from "./claude-steps";

type CommandAction = {
	type: "read" | "listFiles" | "search" | "unknown";
	command: string;
	path?: string | null;
	query?: string | null;
};

type FileChange = {
	path: string;
	kind: { type: "add" | "delete" | "update" };
	diff: string;
};

/** The parts of Codex's items this app uses. */
export type CodexItem = { id: string } & (
	| {
			type: "agentMessage";
			text: string;
			/** It asks the user, and goes on meanwhile. */
			questions?: { title: string; options: string[] | null }[] | null;
	  }
	| {
			type: "commandExecution";
			command: string;
			commandActions: CommandAction[];
			aggregatedOutput: string | null;
			status: ItemStatus;
			exitCode: number | null;
	  }
	| { type: "fileChange"; changes: FileChange[]; status: ItemStatus }
	| {
			type: "mcpToolCall";
			server: string;
			tool: string;
			status: ItemStatus;
			arguments: unknown;
			result?: { content?: { text?: string }[] } | null;
			error: { message: string } | null;
	  }
	| {
			type: "dynamicToolCall";
			tool: string;
			status: ItemStatus;
			arguments: unknown;
			contentItems: { type: string; text?: string }[] | null;
	  }
	| {
			type: "webSearch";
			query: string;
			action?: { url?: string | null } | null;
	  }
	| { type: "imageView"; path: string }
	| {
			type: "imageGeneration";
			status: string;
			/** The picture itself, as Base64. */
			result?: string;
			revisedPrompt?: string | null;
			savedPath?: string;
			inputImages?: { path: string }[];
			failure?: { type: string; resetsAt: number | null } | null;
	  }
	| { type: "contextCompaction" }
	| {
			type: "subAgentActivity";
			kind: "started" | "interacted" | "interrupted" | "completed";
			agentThreadId: string;
			agentPath: string;
			model: string | null;
			reasoningEffort: string | null;
	  }
	| {
			type: "collabAgentToolCall";
			tool: string;
			status: ItemStatus;
			receiverThreadIds: string[];
			prompt: string | null;
			model: string | null;
			reasoningEffort: string | null;
	  }
	| { type: "reasoning" | "userMessage" | "plan" | "other" }
);

type ItemStatus = "inProgress" | "completed" | "failed" | "declined";

/** PowerShell's way to print a file, which Codex doesn't recognize as reading. */
const printsFile =
	/^(?:Get-Content|gc|cat|type)(?:\s+-(?:LiteralPath|Path|Raw))*\s+(['"]?)([^'"|;&<>$]+?)\1(?:\s+-(?:Raw|(?:TotalCount|Tail|Head|First|Encoding)\s+\w+))*$/i;

function toCommand(
	command: string,
	actions: CommandAction[],
	folder: string,
): StepAction {
	const looks = actions.map((action) => {
		if (action.type === "read" && action.path) {
			return { files: [shortPath(folder, action.path)], searches: [] };
		}
		if (action.type === "search") {
			return { files: [], searches: [action.query ?? action.command] };
		}
		if (action.type === "listFiles") {
			return { files: [], searches: [action.path ?? "the Project’s files"] };
		}
		const file = action.command.trim().match(printsFile)?.[2];
		return file
			? { files: [shortPath(folder, file.trim())], searches: [] }
			: null;
	});
	const known = looks.filter((look) => look !== null);
	if (known.length > 0 && known.length === looks.length) {
		const files = known.flatMap(({ files }) => files);
		const searches = known.flatMap(({ searches }) => searches);
		return searches.length > 0
			? { type: "explore", files, searches }
			: toRead(files);
	}
	// Without the shell that runs it.
	const [only] = actions;
	return {
		type: "command",
		command: actions.length === 1 && only ? only.command : command,
	};
}

const linesOf = (text: string) => text.replaceAll("\r\n", "\n");

export function toEdit(
	{ path, kind, diff }: FileChange,
	folder: string,
): Extract<StepAction, { type: "edit" }> {
	const name = shortPath(folder, path);
	const text = linesOf(diff);
	let patch: string;
	if (kind.type === "update") {
		// It only has the parts that changed, without the file names in front.
		const body = text.slice(Math.max(0, text.search(/^@@/m)));
		patch = `--- a/${name}\n+++ b/${name}\n${body.replace(/\n?$/, "\n")}`;
	} else {
		const lines = text.replace(/\n$/, "").split("\n");
		const isNew = kind.type === "add";
		patch = toPatch(name, [
			{
				oldStart: isNew ? 0 : 1,
				oldLines: isNew ? 0 : lines.length,
				newStart: isNew ? 1 : 0,
				newLines: isNew ? lines.length : 0,
				lines: lines.map((line) => `${isNew ? "+" : "-"}${line}`),
			},
		]);
	}
	const changed = patch.split("\n").slice(2);
	return {
		type: "edit",
		path: name,
		isNew: kind.type === "add",
		...(kind.type === "delete" && { isDeleted: true }),
		added: changed.filter((line) => line.startsWith("+")).length,
		removed: changed.filter((line) => line.startsWith("-")).length,
		patch: patch.length <= MAX_PATCH ? patch : undefined,
	};
}

type Step = { id: string; action: StepAction };

/** What an item means to the user. One item can change several files, and each file is a step. */
export function toSteps(item: CodexItem, folder: string): Step[] {
	const step = (action: StepAction | null): Step[] =>
		action ? [{ id: item.id, action }] : [];
	switch (item.type) {
		case "commandExecution": {
			const action = toCommand(item.command, item.commandActions, folder);
			const output = linesOf(item.aggregatedOutput ?? "").slice(-MAX_OUTPUT);
			return step(
				action.type === "command" && output ? { ...action, output } : action,
			);
		}
		case "fileChange":
			return item.changes.map((change) => ({
				id: `${item.id}:${change.path}`,
				action: toEdit(change, folder),
			}));
		case "mcpToolCall": {
			const action = toAction(
				`mcp__${item.server}__${item.tool}`,
				(item.arguments ?? {}) as Record<string, unknown>,
				folder,
			);
			if (action?.type !== "command") {
				return step({ type: "tool", name: item.tool, server: item.server });
			}
			const output = (item.result?.content ?? [])
				.flatMap(({ text }) => text ?? [])
				.join("\n")
				.slice(-MAX_OUTPUT);
			return step(output ? { ...action, output } : action);
		}
		case "dynamicToolCall": {
			const action = toAppAction(
				item.tool,
				(item.arguments ?? {}) as Record<string, unknown>,
			);
			const output = item.contentItems
				?.flatMap(({ text }) => text ?? [])
				.join("\n");
			return step(action && (output ? withAppResult(action, output) : action));
		}
		case "webSearch":
			return step({ type: "web", query: item.action?.url ?? item.query });
		case "imageView":
			return step(toRead([shortPath(folder, item.path)]));
		case "imageGeneration":
			return step({
				type: "picture",
				tool: "generate",
				about: "",
				model: CODEX_IMAGES,
				...(item.revisedPrompt && { prompt: item.revisedPrompt }),
				...(item.savedPath && { files: [item.savedPath] }),
				...(item.inputImages?.length && {
					from: item.inputImages.map(({ path }) => path),
				}),
			});
		default:
			return [];
	}
}

export const pictureProblem = ({
	failure,
}: Extract<CodexItem, { type: "imageGeneration" }>) =>
	failure?.type === "usageLimitExceeded"
		? `Codex’ limit for pictures is used up.${failure.resetsAt ? ` It starts again ${new Date(failure.resetsAt * 1000).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" })}.` : ""}`
		: "Codex couldn’t make this picture.";

/** How an item that's over went, and what to say when it went wrong. */
export function toResult(item: CodexItem): {
	status: StepStatus;
	error?: string;
} {
	if (!("status" in item)) return { status: "done" };
	if (item.type === "imageGeneration") {
		return item.failure || item.status === "failed"
			? { status: "failed", error: pictureProblem(item) }
			: { status: "done" };
	}
	if (item.status === "declined") return { status: "skipped" };
	if (item.status !== "failed") return { status: "done" };
	const error =
		item.type === "mcpToolCall"
			? item.error?.message
			: item.type === "dynamicToolCall"
				? item.contentItems?.map(({ text }) => text).join("\n")
				: undefined;
	return { status: "failed", error };
}

/** "/root/read_first_line" as "Read first line". */
export function toAgentTitle(path: string) {
	const words = (path.split("/").at(-1) ?? "").replaceAll(/[_-]+/g, " ").trim();
	return words ? `${words[0]?.toUpperCase()}${words.slice(1)}` : "Subagent";
}
