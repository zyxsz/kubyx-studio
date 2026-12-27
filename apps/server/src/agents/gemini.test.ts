import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { defineTool } from "./agent";
import { openToolHost, toolRoutes } from "./app-mcp";
import { findFastsh } from "./described-shell";
import { toModels, withPlainLinks } from "./gemini";
import {
	forkGemini,
	type GeminiStep,
	geminiHistory,
	readEarlier,
} from "./gemini-history";
import {
	readForm,
	sameKind,
	toEdit,
	toGeminiAction,
	toGeminiRequest,
	toGeminiResult,
	toMcp,
	toTrail,
} from "./gemini-steps";
import { studioServers } from "./studio-servers";

const PROJECT = "C:\\games\\pets";
const call = (name: string, rawInput: Record<string, unknown> = {}) => ({
	toolCallId: "call_1",
	name,
	rawInput,
});

let home: string;
beforeEach(() => {
	home = mkdtempSync(join(tmpdir(), "kubyx-gemini-"));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

// Models

test("lists each model once, with the efforts it has", () => {
	const models = toModels({
		sessionId: "1",
		models: {
			availableModels: [
				{ modelId: "gemini-helium-high", name: "Gemini Helium (High)" },
				{ modelId: "gemini-helium-low", name: "Gemini Helium (Low)" },
				{ modelId: "claude-opus-5-5-low", name: "Claude Opus 5.5 (Low)" },
			],
		},
		configOptions: [
			{
				id: "model",
				category: "model",
				options: [
					{ value: "gemini-helium", name: "Gemini Helium" },
					{ value: "claude-opus-5-5", name: "Claude Opus 5.5" },
				],
			},
		],
	});
	expect(models.map(({ id, efforts }) => [id, efforts])).toEqual([
		["gemini-helium", ["low", "high"]],
		// Claude itself has one with this name too.
		["antigravity/claude-opus-5-5", ["low"]],
	]);
});

// Steps

test("knows which server a tool belongs to", () => {
	const servers = ["kubyx", "kubyx-more", "my", "my_shop", "fastsh"];
	expect(
		toMcp(call("mcp_my_shop_buy", { a: 1, toolSummary: "Buy" }), servers),
	).toEqual({ server: "my_shop", tool: "buy", input: { a: 1 } });
	expect(
		toMcp(
			call("call_mcp_tool", {
				ServerName: "kubyx-more",
				ToolName: "goal",
				Arguments: { do: "read" },
			}),
			servers,
		),
	).toEqual({ server: "kubyx-more", tool: "goal", input: { do: "read" } });
	expect(toMcp(call("run_command"), servers)).toBeNull();
});

test("shows its tools the way those of other agents look", () => {
	const show = (name: string, input: Record<string, unknown>) =>
		toGeminiAction(call(name, input), PROJECT, ["kubyx", "fastsh"]);
	expect(show("read_file", { Path: "C:\\games\\pets\\src\\a.luau" })).toEqual({
		type: "explore",
		files: ["src/a.luau"],
		searches: [],
	});
	expect(
		show("run_command", { CommandLine: "rojo build", toolSummary: "Build it" }),
	).toEqual({ type: "command", command: "rojo build", about: "Build it" });
	expect(
		show("mcp_fastsh_run", { cmd: "rg egg", description: "Find eggs" }),
	).toEqual({ type: "command", command: "rg egg", about: "Find eggs" });
	expect(show("mcp_kubyx_usage_limits", {})).toEqual({ type: "limits" });
	// How it looks up a tool isn't worth a step.
	expect(
		show("read_file", {
			Path: "C:\\Users\\me\\.gemini\\antigravity-cli\\mcp\\kubyx-more\\goal.json",
		}),
	).toBeNull();
	expect(show("mcp_kubyx_tool_wait", { call: "a" })).toBeNull();
});

test("makes a patch out of the whole file before and after", () => {
	const lines = Array.from({ length: 30 }, (_, index) => `line ${index + 1}`);
	const changed = lines.with(9, "ten").toSpliced(24, 1);
	const edit = toEdit(
		{
			type: "diff",
			path: "/C:/games/pets/src/a.luau",
			oldText: `${lines.join("\n")}\n`,
			newText: `${changed.join("\n")}\n`,
		},
		PROJECT,
	);
	expect(edit).toMatchObject({ path: "src/a.luau", added: 1, removed: 2 });
	expect(edit.patch?.match(/^@@.*$/gm)).toEqual([
		"@@ -7,7 +7,7 @@",
		"@@ -22,7 +22,6 @@",
	]);
	const made = toEdit({ type: "diff", path: "a.md", newText: "hi\n" }, PROJECT);
	expect(made).toMatchObject({ isNew: true, added: 1, removed: 0 });
	expect(made.patch).toContain("@@ -0,0 +1,1 @@\n+hi");
});

test("a command that ends with an error failed, whatever Gemini calls it", () => {
	const result = toGeminiResult(
		{
			...call("run_command", { CommandLine: "rojo build" }),
			status: "completed",
			rawOutput: {
				output:
					"Command exited with code 2.\n\nCommand output:\nNo project\r\n",
				exit_code: 2,
			},
		},
		{ type: "command", command: "rojo build" },
		PROJECT,
	);
	expect(result).toMatchObject({
		status: "failed",
		exitCode: 2,
		action: { output: "No project\n" },
	});
});

test("asks about an edit with what it changes", () => {
	const request = toGeminiRequest(
		{
			...call("edit_file", { Path: "C:\\other\\a.luau" }),
			content: [
				{
					type: "diff",
					path: "C:\\other\\a.luau",
					oldText: "a",
					newText: "b",
				},
			],
		},
		PROJECT,
		[],
	);
	expect(request).toMatchObject({ type: "edit", isOutside: true });
	// A yes for the Project is none for the rest of the PC.
	expect(sameKind(request)).not.toBe(
		sameKind({ type: "edit", path: "src/a.luau", isOutside: false }),
	);
});

test("fills in its questions", () => {
	const { questions, fill } = readForm({
		type: "object",
		properties: {
			q1: {
				type: "string",
				title: "Red or blue?",
				oneOf: [
					{ const: "1", title: "Red" },
					{ const: "2", title: "Blue" },
				],
			},
			q1_other: { type: "string", title: "Other" },
			q2: {
				type: "array",
				title: "Which pets?",
				items: {
					anyOf: [
						{ const: "1", title: "Dog" },
						{ const: "2", title: "Cat, grey" },
					],
				},
			},
			q2_other: { type: "string", title: "Other" },
		},
	});
	expect(questions).toEqual([
		{
			question: "Red or blue?",
			options: [{ label: "Red" }, { label: "Blue" }],
		},
		{
			question: "Which pets?",
			options: [{ label: "Dog" }, { label: "Cat, grey" }],
			isMulti: true,
		},
	]);
	expect(fill(["Blue", "Dog, Cat, grey"])).toEqual({ q1: "2", q2: ["2", "1"] });
	expect(fill(["Green", "Dog, and a bird"])).toEqual({
		q1_other: "Green",
		q2: ["1"],
		q2_other: "and a bird",
	});
});

test("reads its own steps", () => {
	expect(
		toTrail(
			call("update_steps", {
				steps: [
					{ title: "Look", status: "done" },
					{ title: "Build", status: "in_progress" },
					{ title: "Check", status: "pending" },
				],
			}),
		).map(({ state }) => state),
	).toEqual(["done", "working", "todo"]);
});

test("links files the way the app opens them", () => {
	expect(
		withPlainLinks(
			"See [a](file:///C:/games/pets/src/a.luau#L10-L12) and [b](https://b.com).",
			PROJECT,
		),
	).toBe("See [a](src/a.luau:10) and [b](https://b.com).");
});

// The app's tools

const ask = async (url: string, method: string, params?: object) => {
	const { pathname } = new URL(url, "http://localhost");
	const answer = await toolRoutes.request(pathname.replace(/^\/tools/, ""), {
		method: "POST",
		body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
	});
	return (await answer.json()) as {
		result: {
			tools: { name: string }[];
			content: { type: string; text: string }[];
			isError?: boolean;
		};
	};
};

test("offers the app's tools, and the rare ones apart", async () => {
	const misused: string[] = [];
	const host = openToolHost({
		tools: [
			defineTool({
				name: "add",
				description: "Adds",
				input: { a: z.number(), b: z.number().default(1) },
				run: async ({ a, b }) => String(a + b),
			}),
			defineTool({
				name: "rare",
				rare: "rarely",
				description: "Rare",
				input: {},
				run: async () => {
					throw new Error("Not today.");
				},
			}),
		],
		onMisuse: (tool) => misused.push(tool),
		remind: () => "Remember the milk.",
	});
	const [main, more] = host.servers.map(({ url }) => url);
	if (!main || !more) throw new Error("Both servers should be there.");
	const listed = await ask(main, "tools/list");
	expect(listed.result.tools.map(({ name }) => name)).toEqual([
		"add",
		"tool_wait",
	]);
	const run = (name: string, input: object, url = main) =>
		ask(url, "tools/call", { name, arguments: input });
	const good = await run("add", { a: 2 });
	expect(good.result.content.map(({ text }) => text)).toEqual([
		"3",
		"Remember the milk.",
	]);
	expect((await run("add", { a: "2" })).result.isError).toBe(true);
	expect(misused).toEqual(["add"]);
	const bad = await run("rare", {}, more);
	expect(bad.result).toMatchObject({
		isError: true,
		content: [{ text: "Not today." }],
	});
	host.close();
	const { pathname } = new URL(main, "http://localhost");
	const gone = await toolRoutes.request(pathname.replace(/^\/tools/, ""), {
		method: "POST",
		body: "{}",
	});
	expect(gone.status).toBe(404);
});

test("a website can't use them", async () => {
	const host = openToolHost({
		tools: [
			defineTool({
				name: "a",
				description: "",
				input: {},
				run: async () => "",
			}),
		],
	});
	const { pathname } = new URL(host.servers[0]?.url ?? "", "http://localhost");
	const answer = await toolRoutes.request(pathname.replace(/^\/tools/, ""), {
		method: "POST",
		headers: { origin: "https://evil.com" },
		body: JSON.stringify({ id: 1, method: "tools/list" }),
	});
	expect(answer.status).toBe(404);
	host.close();
});

test("goes on waiting for a tool that takes longer than Gemini does", async () => {
	let runs = 0;
	const host = openToolHost(
		{
			tools: [
				defineTool({
					name: "slow",
					description: "",
					input: {},
					run: async () => {
						runs += 1;
						await Bun.sleep(70);
						return "77";
					},
				}),
			],
		},
		40,
	);
	const url = host.servers[0]?.url ?? "";
	const first = await ask(url, "tools/call", { name: "slow", arguments: {} });
	const said = first.result.content[0]?.text ?? "";
	const id = said.match(/as call ([\w-]+)\./)?.[1];
	expect(id).toBeDefined();
	const second = await ask(url, "tools/call", {
		name: "tool_wait",
		arguments: { call: id },
	});
	expect(second.result.content[0]?.text).toBe("77");
	expect(runs).toBe(1);
	host.close();
});

// Conversations

const ID = "dd0bad2c-74b2-4be5-b3bb-e1e992eb2100";
const step = (
	step_index: number,
	type: string,
	more: Partial<GeminiStep>,
): GeminiStep => ({
	step_index,
	type,
	source: "MODEL",
	status: "DONE",
	created_at: `2026-12-27T10:00:${String(step_index * 2).padStart(2, "0")}Z`,
	...more,
});
const user = (index: number, text: string) =>
	step(index, "USER_INPUT", {
		source: "USER_EXPLICIT",
		content: `<USER_REQUEST>\n${text}\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nThe time.\n</ADDITIONAL_METADATA>`,
	});

function keep(steps: GeminiStep[]) {
	const logs = join(
		home,
		".gemini/antigravity-cli/brain",
		ID,
		".system_generated/logs",
	);
	mkdirSync(logs, { recursive: true });
	writeFileSync(
		join(logs, "transcript_full.jsonl"),
		`${steps.map((one) => JSON.stringify(one)).join("\n")}\n{"step_in`,
	);
}
const talk = [
	user(0, "Make the dog faster"),
	step(1, "PLANNER_RESPONSE", {
		tool_calls: [{ name: "read_file", args: { Path: '"C:\\\\a.luau"' } }],
	}),
	step(2, "GENERIC", {
		content: "Created At: now\nCompleted At: now\nlocal speed = 16",
	}),
	step(3, "PLANNER_RESPONSE", { content: "Done, it's 20 now." }),
	user(4, "And the cat"),
	step(5, "PLANNER_RESPONSE", { content: "Done too." }),
];
const noServer = () => Promise.reject(new Error("not needed"));

test("reads what Antigravity wrote down", async () => {
	keep(talk);
	const history = await geminiHistory(ID, home);
	expect(history?.turns).toHaveLength(2);
	expect(history?.turns[0]?.entries).toMatchObject([
		{ type: "user", text: "Make the dog faster" },
		{
			type: "call",
			name: "read_file",
			input: '{\n  "Path": "C:\\\\a.luau"\n}',
			output: "local speed = 16",
		},
		{ type: "agent", text: "Done, it's 20 now." },
	]);
	expect(await geminiHistory("gone", home)).toBeNull();
});

test("a copy up to a message knows what was before, and nothing after", async () => {
	keep(talk);
	const at = Date.parse("2026-12-27T10:00:08Z") - 300;
	const { sessionId } = await forkGemini(
		noServer,
		PROJECT,
		ID,
		{ id: "x", at },
		home,
	);
	expect(sessionId).toBe(`${ID}@4`);
	const earlier = await readEarlier(sessionId ?? "", home);
	expect(earlier).toContain("Make the dog faster");
	expect(earlier).toContain("Done, it's 20 now.");
	expect(earlier).not.toContain("And the cat");
	expect((await geminiHistory(sessionId ?? "", home))?.turns).toHaveLength(1);
	// The beginning itself leaves nothing.
	const start = Date.parse("2026-12-27T10:00:00Z");
	expect(
		await forkGemini(noServer, PROJECT, ID, { id: "x", at: start }, home),
	).toEqual({ sessionId: null, tokens: 0 });
});

// Servers of the user

test("finds servers in Antigravity's own settings", () => {
	mkdirSync(join(home, ".gemini/config"), { recursive: true });
	const path = join(home, ".gemini/config/mcp_config.json");
	// It makes an empty one before there's any server.
	writeFileSync(path, "");
	expect(studioServers("gemini", PROJECT, true, home)).toEqual([]);
	writeFileSync(
		path,
		JSON.stringify({
			mcpServers: {
				shell: { command: "C:\\Tools\\fastsh.exe", args: ["mcp"] },
				studio: { command: "cmd", args: ["/c", "C:\\Roblox\\mcp.bat"] },
			},
		}),
	);
	expect(studioServers("gemini", PROJECT, true, home)).toEqual(["studio"]);
	expect([...findFastsh("gemini", PROJECT, home).keys()]).toEqual(["shell"]);
});
