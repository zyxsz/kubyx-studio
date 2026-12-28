import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Job } from "@kubyx-studio/api/contract";
import { Hono } from "hono";
import { toAction } from "./claude-steps";
import {
	DescribedShell,
	describe,
	JOBS_AT,
	limit,
	planShells,
	RELAY,
	relayCommand,
} from "./described-shell";
import { hostFromAfar, jobRoutes, openJobLink, useJobAddress } from "./jobs";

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

/** Lists fastsh's tools, and answers a call with what it got. "die" ends it, "hang" says nothing, "slow" takes a moment. */
const FAKE = `
const say = (m) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\\n");
const cancelled = new Set();
let rest = "";
process.stdin.on("data", (d) => {
	const lines = (rest + d).split("\\n"); rest = lines.pop();
	for (const line of lines) {
		const { id, method, params } = JSON.parse(line);
		if (method === "initialize") say({ id, result: { serverInfo: { name: "fake" } } });
		if (method === "notifications/cancelled") cancelled.add(params.requestId);
		if (method === "tools/list") say({ id, result: { tools: [
			{ name: "run", inputSchema: { properties: { cmd: {}, timeout_ms: {} }, required: ["cmd"] } },
			{ name: "session", inputSchema: { properties: { action: {}, cmd: {}, timeout_ms: {} }, required: ["action"] } },
		] } });
		if (method !== "tools/call") continue;
		const { cmd } = params.arguments;
		if (cmd === "die") process.exit(1);
		const text = JSON.stringify({ ...params.arguments, cancelled: [...cancelled] });
		const answer = () => cancelled.has(id) || say({ id, result: { content: [{ type: "text", text }], isError: cmd === "slow failure" } });
		if (cmd === "hang") continue;
		if (cmd?.startsWith("slow")) setTimeout(answer, 250); else answer();
	}
});`;

type Answer = {
	id?: string | number;
	result?: { content?: { text: string }[]; tools?: unknown[] };
	error?: { message: string };
};

async function open(times = { holds: 100, patience: 100 }) {
	const script = join(home, "fake.js");
	writeFileSync(script, FAKE);
	const lists: Job[][] = [];
	const reports: string[] = [];
	const shell = new DescribedShell(
		{ command: process.execPath, args: [script], env: {} },
		home,
		{
			changed: (jobs) => void lists.push(jobs),
			done: (text) => void reports.push(text),
		},
		times,
	);
	const waiting = new Map<number, (answer: Answer) => void>();
	const transport: Parameters<DescribedShell["connect"]>[0] = {
		start: async () => {},
		send: async (answer) => waiting.get(Number(answer.id))?.(answer as Answer),
	};
	await shell.connect(transport);
	let last = 0;
	const ask = (method: string, params?: Record<string, unknown>) =>
		new Promise<Answer>((resolve) => {
			last += 1;
			waiting.set(last, resolve);
			transport.onmessage?.({ jsonrpc: "2.0", id: last, method, params });
		});
	const call = async (input: Record<string, unknown>, name = "run") => {
		const { result, error } = await ask("tools/call", {
			name,
			arguments: input,
		});
		return error?.message ?? result?.content?.[0]?.text ?? "";
	};
	await ask("initialize", {});
	const tools = await ask("tools/list");
	return { shell, call, tools, lists, reports };
}
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("fastsh never sees what the app added, and starts again after it stopped", async () => {
	const { shell, call, tools, lists } = await open({
		holds: 5000,
		patience: 100,
	});
	expect(JSON.stringify(tools)).toContain("description");
	expect(JSON.stringify(tools)).toContain('"background"');
	expect(
		JSON.parse(
			await call({ cmd: "ls", description: "Look around", background: true }),
		),
	).toEqual({ cmd: "ls", timeout_ms: 43_200_000, cancelled: [] });
	expect(await call({ cmd: "die" })).toContain("stopped");
	expect(await call({ cmd: "pwd" })).toContain('"cmd":"pwd"');
	expect(lists).toEqual([]);
	shell.close();
});

test("nothing runs forever, and a shorter limit stays", () => {
	expect(limit({ cmd: "find ." }).timeout_ms).toBe(43_200_000);
	expect(limit({ cmd: "build", timeout_ms: 300_000 }).timeout_ms).toBe(300_000);
	expect(
		limit({ jobs: [{ cmd: "a", timeout_ms: 9e9 }, { cmd: "b" }] }),
	).toEqual({
		timeout_ms: 43_200_000,
		jobs: [{ cmd: "a", timeout_ms: 43_200_000 }, { cmd: "b" }],
	});
});

test("a command that takes long goes on in the background, and the agent hears how it ended", async () => {
	const { shell, call, lists, reports } = await open();
	const said = await call({ cmd: "slow", description: "Export the island" });
	expect(said).toContain("goes on in the background");
	// So the agent can stop it.
	expect(said).toContain(`Its id is ${lists.at(-1)?.[0]?.id}`);
	expect(lists.at(-1)).toMatchObject([
		{ title: "Export the island", command: "slow" },
	]);
	// Others aren't held up by it.
	expect(await call({ cmd: "pwd" })).toContain("pwd");
	await pause(300);
	expect(reports).toHaveLength(1);
	expect(reports[0]).toContain("“Export the island” is done");
	expect(reports[0]).toContain('"cmd":"slow"');
	expect(lists.at(-1)).toEqual([]);

	await call({ cmd: "slow failure", background: true });
	await pause(300);
	expect(reports[1]).toContain("didn’t work");
	shell.close();
});

test("the user can stop one, and it really ends", async () => {
	const { shell, call, lists, reports } = await open();
	await call({ cmd: "slow", description: "Bake the fur" });
	shell.stopJob(lists.at(-1)?.[0]?.id ?? "");
	expect(reports[0]).toContain("was stopped, by the user or by you");
	expect(lists.at(-1)).toEqual([]);
	expect(await call({ cmd: "pwd" })).toMatch(/"cancelled":\[\d+\]/);
	await pause(300);
	expect(reports).toHaveLength(1);
	// With the whole agent, nobody is told.
	await call({ cmd: "slow" });
	shell.stopJobs();
	expect(lists.at(-1)).toEqual([]);
	expect(reports).toHaveLength(1);
	shell.close();
});

test("when fastsh ends, the agent hears that its commands ended too", async () => {
	const { shell, call, lists, reports } = await open();
	await call({ cmd: "hang", description: "Render" });
	await call({ cmd: "die" });
	expect(reports[0]).toContain("“Render” didn’t work");
	expect(lists.at(-1)).toEqual([]);
	shell.close();
});

test("an agent goes on when a session hangs, without losing what runs in the background", async () => {
	// Long enough for it to start again.
	const { shell, call, lists } = await open({ holds: 800, patience: 100 });
	const hang = { action: "read", cmd: "hang", timeout_ms: 50 };
	expect(await call(hang, "session")).toContain("started again");
	expect(await call({ cmd: "pwd" })).toContain('"cmd":"pwd"');
	await call({ cmd: "hang", description: "Render" });
	expect(await call(hang, "session")).not.toContain("started again");
	expect(lists.at(-1)).toHaveLength(1);
	shell.close();
});

test("Codex's commands reach the app through the program in between", async () => {
	const lists: Job[][] = [];
	const reports: string[] = [];
	const server = Bun.serve({
		port: 0,
		hostname: "127.0.0.1",
		idleTimeout: 0,
		fetch: new Hono().route("/jobs", jobRoutes).fetch,
	});
	useJobAddress(`http://127.0.0.1:${server.port}`);
	const link = openJobLink({
		changed: (jobs) => void lists.push(jobs),
		done: (text) => void reports.push(text),
	});
	const script = join(home, "fake.js");
	writeFileSync(script, FAKE);
	const { command, args } = relayCommand({
		command: process.execPath,
		args: [script],
		env: {},
	});
	const relay = Bun.spawn(
		[
			command,
			join(import.meta.dir, "..", "main.ts"),
			...args.slice(args.indexOf(RELAY)),
		],
		{
			stdin: "pipe",
			stdout: "pipe",
			stderr: "inherit",
			cwd: home,
			env: { ...process.env, [JOBS_AT]: link.url },
		},
	);
	const say = (message: object) => {
		relay.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
		relay.stdin.flush();
	};
	say({ id: 1, method: "initialize", params: {} });
	say({ id: 2, method: "tools/list" });
	const until = async (is: () => boolean) => {
		for (let tries = 0; tries < 300 && !is(); tries++) await pause(20);
		expect(is()).toBe(true);
	};
	await pause(1500);
	const run = (id: number, cmd: string) =>
		say({
			id,
			method: "tools/call",
			params: {
				name: "run",
				arguments: { cmd, description: cmd, background: true },
			},
		});
	run(3, "hang");
	await until(() => lists.at(-1)?.length === 1);
	link.stop(lists.at(-1)?.[0]?.id ?? "");
	await until(() => reports.length === 1 && lists.at(-1)?.length === 0);
	expect(reports[0]).toContain("“hang” was stopped");
	// The program ends, and what it ran with it.
	run(4, "hang");
	await until(() => lists.at(-1)?.length === 1);
	relay.kill();
	await until(() => lists.at(-1)?.length === 0);
	link.close();
	expect((await fetch(link.url, { method: "POST", body: "{}" })).status).toBe(
		404,
	);
	server.stop(true);
}, 20_000);

test("a command can still be stopped after the line to the app was cut", async () => {
	const lists: Job[][] = [];
	const stopped: string[] = [];
	const serve = (port = 0) =>
		Bun.serve({
			port,
			hostname: "127.0.0.1",
			idleTimeout: 0,
			fetch: new Hono().route("/jobs", jobRoutes).fetch,
		});
	const first = serve();
	const port = first.port;
	useJobAddress(`http://127.0.0.1:${port}`);
	const link = openJobLink({
		changed: (jobs) => void lists.push(jobs),
		done: () => {},
	});
	const host = hostFromAfar(link.url, () => ({
		stopJob: (id) => void stopped.push(id),
		stopJobs: () => {},
	}));
	const until = async (is: () => boolean) => {
		for (let tries = 0; tries < 300 && !is(); tries++) await pause(20);
		expect(is()).toBe(true);
	};
	await pause(200);
	host.changed([{ id: "one", title: "Render", command: "", startedAt: 0 }]);
	await until(() => lists.at(-1)?.length === 1);
	await first.stop(true);
	await until(() => lists.at(-1)?.length === 0);
	const second = serve(port);
	// The app knows about it again, and can stop it.
	await until(() => lists.at(-1)?.length === 1);
	link.stop("one");
	await until(() => stopped.length === 1);
	link.close();
	second.stop(true);
}, 20_000);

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
