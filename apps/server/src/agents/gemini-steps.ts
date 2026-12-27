import {
	ANTIGRAVITY_IMAGES,
	type Approval,
	type Question,
	type StepAction,
	type StepStatus,
	type TrailState,
} from "@kubyx-studio/api/contract";
import { isInside, shortPath, toRead } from "../files";
import { MORE_SERVER, WAIT } from "./app-mcp";
import { APP_SERVER, withAppResult } from "./app-tools";
import { MAX_OUTPUT, MAX_PATCH, toAction, toPatch } from "./claude-steps";
import type { Json } from "./gemini-server";

type Diff = { type: "diff"; path: string; oldText?: string; newText?: string };

/** One of Gemini's tool calls, as far as it's known yet. */
export type GeminiCall = {
	toolCallId: string;
	name?: string;
	title?: string;
	kind?: string;
	status?: "pending" | "in_progress" | "completed" | "failed";
	rawInput?: Json;
	rawOutput?: unknown;
	content?: (Diff | { type: string; content?: { text?: string } })[];
};

const text = (value: unknown) => (typeof value === "string" ? value : "");
const list = (value: unknown) =>
	(Array.isArray(value) ? value : []) as unknown[];

/** Its own bookkeeping. Steps and questions are shown in another way. */
const quiet = new Set([
	"update_steps",
	"ask_question",
	"manage_task",
	"manage_subagents",
	"define_subagent",
	"send_message",
]);

/** "/C:/games/pets" is how it writes some paths. */
export const plainPath = (path: string) => path.replace(/^\/(?=[a-z]:)/i, "");

/** Which MCP server a call goes to, and what for. Gemini names some in the call itself, and some inside of it. */
export function toMcp(
	{ name = "", rawInput = {} }: GeminiCall,
	servers: string[],
): { server: string; tool: string; input: Json } | null {
	if (name === "call_mcp_tool") {
		return {
			server: text(rawInput.ServerName),
			tool: text(rawInput.ToolName),
			input: (rawInput.Arguments ?? {}) as Json,
		};
	}
	if (!name.startsWith("mcp_")) return null;
	const rest = name.slice("mcp_".length);
	// "a_b" could be the server "a" or "a_b", so the longest one that's there counts.
	const known = servers
		.filter((server) => rest.startsWith(`${server}_`))
		.sort((a, b) => b.length - a.length)[0];
	const server = known ?? rest.split("_")[0] ?? "";
	const { toolSummary: _, ...input } = rawInput;
	return { server, tool: rest.slice(server.length + 1), input };
}

export const isAppServer = (server: string) =>
	server === APP_SERVER || server === MORE_SERVER;

/** What its command line keeps for itself, such as descriptions of tools and long outputs. */
const isItsOwn = (path: string) =>
	/[\\/]\.gemini[\\/]antigravity-cli[\\/](mcp|brain)[\\/]/i.test(path);

/** What a tool call means to the user, or null when it isn't worth showing. */
export function toGeminiAction(
	call: GeminiCall,
	folder: string,
	servers: string[] = [],
): StepAction | null {
	const { name = "", title = "", rawInput: input = {} } = call;
	if (quiet.has(name)) return null;
	const mcp = toMcp(call, servers);
	if (mcp) {
		if (!isAppServer(mcp.server)) {
			return toAction(`mcp__${mcp.server}__${mcp.tool}`, mcp.input, folder);
		}
		return mcp.tool === WAIT
			? null
			: toAction(`mcp__${APP_SERVER}__${mcp.tool}`, mcp.input, folder);
	}
	const path = plainPath(text(input.Path));
	switch (name) {
		case "read_file":
		case "view_file":
			return isItsOwn(path) ? null : toRead([shortPath(folder, path)]);
		case "edit_file":
		case "write_file":
			return isItsOwn(path)
				? null
				: toEdit(
						{ type: "diff", path },
						// An edit changes a file that's there already.
						folder,
						false,
					);
		case "run_command":
			return {
				type: "command",
				command: text(input.CommandLine),
				...(text(input.toolSummary) && { about: text(input.toolSummary) }),
			};
		case "search_web":
			return { type: "web", query: text(input.query) };
		case "read_url_content":
			return { type: "web", query: text(input.Url) || text(input.url) };
		case "list_dir":
			return {
				type: "explore",
				files: [],
				searches: [path || text(input.DirectoryPath) || "."],
			};
		case "grep_search":
		case "find_by_name":
			return {
				type: "explore",
				files: [],
				searches: [text(input.Query) || text(input.Pattern)],
			};
		case "invoke_subagent":
			return { type: "delegate", about: text(input.Role) || "Subagent" };
		case "generate_image":
			return {
				type: "picture",
				tool: "generate",
				about: "",
				model: ANTIGRAVITY_IMAGES,
				...(text(input.Prompt) && { prompt: text(input.Prompt) }),
			};
	}
	return { type: "tool", name: name || title || "tool" };
}

// Edits

const linesOf = (whole: string) => {
	const plain = whole.replaceAll("\r\n", "\n");
	return plain === "" ? [] : plain.replace(/\n$/, "").split("\n");
};

/** Beyond this, comparing every line with every other takes too long. */
const MOST = 4_000_000;
const AROUND = 3;

/** Every line of both, marked with what happened to it. */
function compare(before: string[], after: string[]): string[] {
	let start = 0;
	const shortest = Math.min(before.length, after.length);
	while (start < shortest && before[start] === after[start]) start += 1;
	let end = 0;
	while (
		end < shortest - start &&
		before[before.length - 1 - end] === after[after.length - 1 - end]
	) {
		end += 1;
	}
	const old = before.slice(start, before.length - end);
	const now = after.slice(start, after.length - end);
	const middle: string[] = [];
	if (old.length * now.length > MOST) {
		middle.push(
			...old.map((line) => `-${line}`),
			...now.map((line) => `+${line}`),
		);
	} else {
		// How many lines the rests from here on have in common.
		const width = now.length + 1;
		const common = new Uint32Array((old.length + 1) * width);
		for (let i = old.length - 1; i >= 0; i -= 1) {
			for (let j = now.length - 1; j >= 0; j -= 1) {
				common[i * width + j] =
					old[i] === now[j]
						? (common[(i + 1) * width + j + 1] ?? 0) + 1
						: Math.max(
								common[(i + 1) * width + j] ?? 0,
								common[i * width + j + 1] ?? 0,
							);
			}
		}
		let [i, j] = [0, 0];
		while (i < old.length || j < now.length) {
			if (i < old.length && j < now.length && old[i] === now[j]) {
				middle.push(` ${old[i]}`);
				i += 1;
				j += 1;
			} else if (
				i < old.length &&
				(j >= now.length ||
					(common[(i + 1) * width + j] ?? 0) >=
						(common[i * width + j + 1] ?? 0))
			) {
				middle.push(`-${old[i]}`);
				i += 1;
			} else {
				middle.push(`+${now[j]}`);
				j += 1;
			}
		}
	}
	return [
		...before.slice(0, start).map((line) => ` ${line}`),
		...middle,
		...before.slice(before.length - end).map((line) => ` ${line}`),
	];
}

/** Only the parts that changed, with a few lines around them. */
export function toHunks(before: string, after: string) {
	const all = compare(linesOf(before), linesOf(after));
	const near = new Set<number>();
	all.forEach((line, index) => {
		if (line.startsWith(" ")) return;
		for (let at = index - AROUND; at <= index + AROUND; at += 1) near.add(at);
	});
	const hunks: Parameters<typeof toPatch>[1] = [];
	let [oldLine, newLine] = [1, 1];
	let isOpen = false;
	all.forEach((line, index) => {
		const isOld = !line.startsWith("+");
		const isNew = !line.startsWith("-");
		if (near.has(index)) {
			if (!isOpen) {
				hunks.push({
					oldStart: oldLine,
					oldLines: 0,
					newStart: newLine,
					newLines: 0,
					lines: [],
				});
			}
			const hunk = hunks.at(-1);
			if (hunk) {
				hunk.lines.push(line);
				if (isOld) hunk.oldLines += 1;
				if (isNew) hunk.newLines += 1;
			}
		}
		isOpen = near.has(index);
		if (isOld) oldLine += 1;
		if (isNew) newLine += 1;
	});
	for (const hunk of hunks) {
		// A side without lines begins before the first one.
		if (hunk.oldLines === 0) hunk.oldStart -= 1;
		if (hunk.newLines === 0) hunk.newStart -= 1;
	}
	return hunks;
}

export function toEdit(
	{ path, oldText, newText }: Diff,
	folder: string,
	isNew = oldText === undefined,
): Extract<StepAction, { type: "edit" }> {
	const name = shortPath(folder, plainPath(path));
	const hunks =
		oldText === undefined && newText === undefined
			? []
			: toHunks(oldText ?? "", newText ?? "");
	const lines = hunks.flatMap((hunk) => hunk.lines);
	const patch = hunks.length > 0 ? toPatch(name, hunks) : undefined;
	return {
		type: "edit",
		path: name,
		isNew,
		added: lines.filter((line) => line.startsWith("+")).length,
		removed: lines.filter((line) => line.startsWith("-")).length,
		...(patch && patch.length <= MAX_PATCH && { patch }),
	};
}

const diffOf = ({ content }: GeminiCall) =>
	content?.find((part): part is Diff => part.type === "diff");

// Results

/** What a tool gave back, as text. */
export function outputOf({ rawOutput, content }: GeminiCall): string {
	if (typeof rawOutput === "string") return rawOutput;
	const { output } = (rawOutput ?? {}) as { output?: unknown };
	if (typeof output === "string") return output;
	return (content ?? [])
		.flatMap((part) =>
			"content" in part && part.content?.text ? part.content.text : [],
		)
		.join("\n");
}

/** Without what its command line says around it. */
export const plainOutput = (output: string) =>
	output
		.replace(
			/^(?:Duration: [^\n]*\n)?Command exited with code -?\d+\.\s*(?:Command output:\n)?/,
			"",
		)
		.replace(/\n*\[Resource offloaded to file:[^\]]*\]\s*$/, "")
		.replaceAll("\r\n", "\n");

/** A call that's over, with what came out of it. */
export function toGeminiResult(
	call: GeminiCall,
	action: StepAction,
	folder: string,
): {
	status: StepStatus;
	action: StepAction;
	error?: string;
	exitCode?: number;
} {
	const output = plainOutput(outputOf(call));
	const isFailed = call.status === "failed";
	const { exit_code: exitCode } = (call.rawOutput ?? {}) as {
		exit_code?: number;
	};
	if (action.type === "command") {
		const wentWrong = typeof exitCode === "number" && exitCode !== 0;
		return {
			status: isFailed || wentWrong ? "failed" : "done",
			action: output
				? { ...action, output: output.slice(-MAX_OUTPUT) }
				: action,
			exitCode,
		};
	}
	const diff = diffOf(call);
	const result =
		action.type === "edit"
			? diff
				? toEdit(diff, folder)
				: action
			: withAppResult(action, output);
	return {
		status: isFailed ? "failed" : "done",
		action: result,
		...(isFailed && { error: output }),
	};
}

// Asking

/** What the user is asked before a call may run. */
export function toGeminiRequest(
	call: GeminiCall,
	folder: string,
	servers: string[],
): Approval["request"] {
	const { name = "", title = "", rawInput: input = {} } = call;
	const mcp = toMcp(call, servers);
	const given = (value: unknown) =>
		(JSON.stringify(value ?? {}, null, 2) ?? "").slice(0, 4000);
	if (mcp) {
		const action = toAction(
			`mcp__${mcp.server}__${mcp.tool}`,
			mcp.input,
			folder,
		);
		return action?.type === "command"
			? { type: "command", command: action.command }
			: {
					type: "tool",
					name: mcp.tool,
					server: mcp.server,
					input: given(mcp.input),
				};
	}
	if (name === "run_command") {
		return { type: "command", command: text(input.CommandLine) };
	}
	const diff = diffOf(call);
	if (diff || name === "edit_file" || name === "write_file") {
		const path = plainPath(diff?.path ?? text(input.Path));
		const { patch } = diff ? toEdit(diff, folder) : { patch: undefined };
		return {
			type: "edit",
			path: shortPath(folder, path),
			isOutside: !isInside(folder, path),
			patch,
		};
	}
	if (name === "read_url_content") {
		return { type: "web", url: text(input.Url) || text(input.url) };
	}
	return { type: "tool", name: name || title, input: given(input) };
}

/** What makes two calls the same, for someone who said yes to all of them. */
export function sameKind(request: Approval["request"]) {
	switch (request.type) {
		case "command":
			return `command:${request.command}`;
		case "edit":
			return request.isOutside ? `edit:${request.path}` : "edit";
		case "web":
			return `web:${URL.parse(request.url)?.host ?? request.url}`;
		case "tool":
			return `tool:${request.server ?? ""}:${request.name}`;
		default:
			return "";
	}
}

type Field = {
	type?: string;
	title?: string;
	description?: string;
	oneOf?: { const: string; title?: string }[];
	items?: { anyOf?: { const: string; title?: string }[] };
};

/** A form it wants filled in, as questions, and how the answers go back into it. */
export function readForm(schema: unknown): {
	questions: Question[];
	fill(answers: string[]): Json;
} {
	const fields = Object.entries(
		((schema ?? {}) as { properties?: Record<string, Field> }).properties ?? {},
	);
	const names = new Set(fields.map(([name]) => name));
	// Each question has a second field, for an answer in the user's own words.
	const asked = fields.filter(
		([name]) =>
			!(name.endsWith("_other") && names.has(name.replace(/_other$/, ""))),
	);
	const choices = ({ oneOf, items }: Field) => oneOf ?? items?.anyOf ?? [];
	return {
		questions: asked.map(([name, field]) => ({
			question: field.title || field.description || name,
			options: choices(field).map((option) => ({
				label: option.title ?? option.const,
			})),
			...(field.type === "array" && { isMulti: true }),
		})),
		fill: (answers) =>
			Object.fromEntries(
				asked.flatMap(([name, field], index): [string, unknown][] => {
					const answer = answers[index]?.trim();
					if (!answer) return [];
					const options = choices(field);
					const constOf = (label: string) =>
						options.find((option) => (option.title ?? option.const) === label)
							?.const;
					const exact = constOf(answer);
					const own = `${name}_other`;
					if (field.type === "array") {
						if (exact) return [[name, [exact]]];
						// Several answers come as one text, and labels may have commas too.
						let rest = answer;
						const chosen = options
							.toSorted(
								(a, b) => (b.title ?? "").length - (a.title ?? "").length,
							)
							.filter((option) => {
								const label = option.title ?? option.const;
								if (!rest.includes(label)) return false;
								rest = rest.replace(label, "");
								return true;
							})
							.map((option) => option.const);
						const more = rest.replace(/^[\s,;]+|[\s,;]+$/g, "");
						return [
							...(chosen.length > 0
								? ([[name, chosen]] as [string, unknown][])
								: []),
							...(more && names.has(own)
								? ([[own, more]] as [string, unknown][])
								: []),
						];
					}
					if (exact) return [[name, exact]];
					return names.has(own) ? [[own, answer]] : [[name, answer]];
				}),
			),
	};
}

/** Its own list of steps. */
export const toTrail = ({
	rawInput,
}: GeminiCall): { title: string; state: TrailState }[] =>
	list(rawInput?.steps).flatMap((step) => {
		const { title, status } = (step ?? {}) as Json;
		if (!text(title)) return [];
		const state: TrailState = /^(done|completed)$/.test(text(status))
			? "done"
			: /progress|active|working/.test(text(status))
				? "working"
				: "todo";
		return [{ title: text(title), state }];
	});
