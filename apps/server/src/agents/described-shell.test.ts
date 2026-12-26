import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { toAction } from "./claude-steps";
import { DescribedShell, describe, limit, planShells } from "./described-shell";

const home = mkdtempSync(join(tmpdir(), "kubyx-shell-"));
// Windows can hold on to the folder for a moment after a shell has ended.
afterAll(() => rmSync(home, { recursive: true, force: true, maxRetries: 10 }));

test("finds the user's fastsh, and leaves one that a Project brings along to Claude", () => {
	const folder = join(home, "game");
	mkdirSync(folder);
	writeFileSync(
		join(home, ".claude.json"),
		JSON.stringify({
			mcpServers: {
				quick: { command: "C:\\Tools\\fastsh.exe", args: ["mcp"] },
				other: { command: "node", args: ["fastsh.js"] },
				filled: { command: "fastsh", env: { KEY: "${KEY}" } },
				web: { type: "http", url: "https://example.com/fastsh" },
			},
			projects: {
				[folder.replaceAll("\\", "/")]: {
					mcpServers: { mine: { command: "fastsh" } },
				},
			},
		}),
	);
	writeFileSync(
		join(folder, ".mcp.json"),
		JSON.stringify({ mcpServers: { theirs: { command: "fastsh" } } }),
	);
	const plan = (provider: "claude" | "codex", fastsh?: string | null) => {
		const { launches, off } = planShells(provider, folder, fastsh, home);
		return { on: [...launches.keys()], off };
	};
	// One with a placeholder is only Claude's to start.
	expect(plan("claude", "f.exe")).toEqual({ on: ["quick", "mine"], off: [] });
	expect(plan("claude", null)).toEqual({
		on: [],
		off: ["quick", "filled", "mine"],
	});
	expect(plan("claude")).toEqual({ on: [], off: [] });
	// Whoever has none gets it from the app.
	expect(plan("codex", "f.exe")).toEqual({ on: ["fastsh"], off: [] });
	mkdirSync(join(home, ".codex"));
	writeFileSync(
		join(home, ".codex", "config.toml"),
		'[mcp_servers.sh]\ncommand = \'fastsh\'\nargs = ["mcp", "--root", "x"]\n',
	);
	const { launches } = planShells("codex", folder, "f.exe", home);
	expect(launches.get("sh")?.args).toEqual(["mcp", "--root", "x"]);
});

test("only what runs a command asks for a description", () => {
	const run = describe({
		name: "run",
		inputSchema: { properties: { cmd: {} }, required: ["cmd"] },
	});
	expect(Object.keys(run.inputSchema.properties)).toEqual([
		"description",
		"cmd",
	]);
	expect(run.inputSchema.required).toEqual(["description", "cmd"]);
	const session = describe({
		name: "session",
		inputSchema: { properties: { action: {}, cmd: {} }, required: ["action"] },
	});
	expect(session.inputSchema.required).toEqual(["action"]);
	const read = { name: "read", inputSchema: { properties: { path: {} } } };
	expect(describe(read)).toBe(read);
});

/** Lists one tool, and answers a call with what it got. "die" ends it. */
const FAKE = `
const say = (m) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\\n");
let rest = "";
process.stdin.on("data", (d) => {
	const lines = (rest + d).split("\\n"); rest = lines.pop();
	for (const line of lines) {
		const { id, method, params } = JSON.parse(line);
		if (method === "initialize") say({ id, result: { serverInfo: { name: "fake" } } });
		if (method === "tools/list") say({ id, result: { tools: [{ name: "run", inputSchema: { properties: { cmd: {} }, required: ["cmd"] } }] } });
		if (method === "tools/call") { if (params.arguments.cmd === "die") process.exit(1); say({ id, result: params }); }
	}
});`;

test("fastsh never sees the description, and starts again after it stopped", async () => {
	const script = join(home, "fake.js");
	writeFileSync(script, FAKE);
	const shell = new DescribedShell(
		{ command: process.execPath, args: [script], env: {} },
		home,
	);
	type Answer = {
		id?: string | number;
		result?: Record<string, unknown>;
		error?: { message: string };
	};
	const waiting = new Map<number, (answer: Answer) => void>();
	const transport: Parameters<DescribedShell["connect"]>[0] = {
		start: async () => {},
		send: async (answer) => waiting.get(Number(answer.id))?.(answer),
	};
	await shell.connect(transport);
	let last = 0;
	const ask = (method: string, params?: Record<string, unknown>) =>
		new Promise<Answer>((resolve) => {
			last += 1;
			waiting.set(last, resolve);
			transport.onmessage?.({ jsonrpc: "2.0", id: last, method, params });
		});
	const call = (input: Record<string, unknown>) =>
		ask("tools/call", { name: "run", arguments: input });

	await ask("initialize", {});
	expect(JSON.stringify(await ask("tools/list"))).toContain("description");
	const done = await call({ cmd: "ls", description: "Look around" });
	expect(done.result?.arguments).toEqual({ cmd: "ls" });
	expect((await call({ cmd: "die" })).error?.message).toContain("stopped");
	const again = await call({ cmd: "pwd", description: "See where it is" });
	expect(again.result?.arguments).toEqual({ cmd: "pwd" });
	shell.close();
});

test("every command gets a time limit, and none is longer than ten minutes", () => {
	expect(limit({ cmd: "find ." })).toEqual({
		input: { cmd: "find .", timeout_ms: 120_000 },
		wait: 120_000,
	});
	expect(limit({ cmd: "build", timeout_ms: 300_000 }).wait).toBe(300_000);
	expect(limit({ cmd: "build", timeout_ms: 0 }).input.timeout_ms).toBe(120_000);
	expect(limit({ cmd: "build", timeout_ms: 9e9 }).wait).toBe(600_000);
	expect(limit({ cmds: ["a", "b", "c"] }).wait).toBe(360_000);
	expect(
		limit({ jobs: [{ cmd: "a", timeout_ms: 9e9 }, { cmd: "b" }] }),
	).toMatchObject({
		input: {
			timeout_ms: 120_000,
			jobs: [{ timeout_ms: 600_000 }, { cmd: "b" }],
		},
		wait: 1_200_000,
	});
	// Waiting for a session has a limit of its own already.
	const read = { action: "read", id: "s1", timeout_ms: 170_000 };
	expect(limit(read)).toEqual({ input: read, wait: 170_000 });
});

test("an agent goes on when fastsh itself hangs", async () => {
	const script = join(home, "hangs.js");
	writeFileSync(
		script,
		FAKE.replace("{ cmd: {} }", "{ cmd: {}, timeout_ms: {} }").replace(
			"say({ id, result: params });",
			'if (params.arguments.cmd !== "hang") say({ id, result: params });',
		),
	);
	const shell = new DescribedShell(
		{ command: process.execPath, args: [script], env: {} },
		home,
		100,
	);
	const waiting = new Map<number, (answer: unknown) => void>();
	const transport: Parameters<DescribedShell["connect"]>[0] = {
		start: async () => {},
		send: async (answer) => waiting.get(Number(answer.id))?.(answer),
	};
	await shell.connect(transport);
	let last = 0;
	const ask = (method: string, params?: Record<string, unknown>) =>
		new Promise<unknown>((resolve) => {
			last += 1;
			waiting.set(last, resolve);
			transport.onmessage?.({ jsonrpc: "2.0", id: last, method, params });
		});
	const call = (cmd: string) =>
		ask("tools/call", { name: "run", arguments: { cmd, timeout_ms: 100 } });
	await ask("initialize", {});
	await ask("tools/list");
	expect(JSON.stringify(await call("hang"))).toContain("another way");
	expect(JSON.stringify(await call("pwd"))).toContain('"cmd":"pwd"');
	shell.close();
});

test("the description is what the step says", () => {
	expect(
		toAction(
			"mcp__fastsh__run",
			{ cmd: "bun run build", description: "Rebuild the page" },
			".",
		),
	).toEqual({
		type: "command",
		command: "bun run build",
		about: "Rebuild the page",
	});
	expect(
		toAction(
			"mcp__fastsh__run_batch",
			{ cmds: ["ls", "pwd"], description: "Look around" },
			".",
		),
	).toMatchObject({ commands: ["ls", "pwd"], about: "Look around" });
});
