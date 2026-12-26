import { type ChildProcess, execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, readFileSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { processesNamed } from "../roblox/windows";

// ai-memory keeps the memories: plain Markdown files with their history in git, and a search over them. The app runs its
// own private copy. It never installs anything into the user's Claude or Codex. https://github.com/akitaonrails/ai-memory

/** One exact version, so nothing changes by surprise. The checksum is the one GitHub shows for this file. */
const RELEASE = {
	version: "3.8.1",
	url: "https://github.com/akitaonrails/ai-memory/releases/download/v3.8.1/ai-memory-windows-x86_64.zip",
	sha256: "82b33d84876eadc1402051473328e0912909d7543904387333561818f0bdf32b",
	size: 33_058_387,
};
const PROGRAM = "ai-memory.exe";
const STARTING = 20_000;
const ANSWERING = 60_000;

const freePort = () =>
	new Promise<number>((resolve, reject) => {
		const server = createServer();
		server.on("error", reject);
		server.listen(0, "127.0.0.1", () => {
			const address = server.address();
			const port = typeof address === "object" && address ? address.port : 0;
			server.close(() => resolve(port));
		});
	});

const run = (program: string, args: string[], options = {}) =>
	new Promise<void>((resolve, reject) => {
		execFile(program, args, { windowsHide: true, ...options }, (error) =>
			error ? reject(error) : resolve(),
		);
	});

type Reply = {
	result?: { content?: { text?: string }[]; isError?: boolean };
	error?: { message?: string };
};

export type PageInfo = {
	path: string;
	title: string;
	updated_at: string;
};

/** What the memory needs from the engine. Tests have their own. */
export type MemoryEngine = {
	isInstalled(): boolean;
	install(onProgress: (part: number) => void): Promise<void>;
	call<Result>(tool: string, input: Record<string, unknown>): Promise<Result>;
	pages(project: string): Promise<PageInfo[]>;
	close(): void;
};

export const WORKSPACE = "kubyx";

/** One that was left behind when the app crashed. Two on the same data would damage it. */
async function endOldEngine(folder: string) {
	const file = join(folder, "engine.pid");
	if (!existsSync(file)) return;
	const pid = Number(readFileSync(file, "utf8"));
	if (processesNamed(PROGRAM).includes(pid)) {
		try {
			process.kill(pid);
		} catch {
			// It ended by itself.
		}
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	await rm(file, { force: true });
}

export class AiMemory implements MemoryEngine {
	readonly #program: string;
	readonly #data: string;
	#running: Promise<{ url: string; token: string }> | undefined;
	#process: ChildProcess | undefined;

	constructor(private readonly folder: string) {
		this.#program = join(folder, `engine-${RELEASE.version}`, PROGRAM);
		this.#data = join(folder, "data");
	}

	isInstalled() {
		return existsSync(this.#program);
	}

	async install(onProgress: (part: number) => void) {
		if (this.isInstalled()) return;
		const target = join(this.folder, `engine-${RELEASE.version}`);
		const fresh = `${target}.new`;
		await rm(fresh, { recursive: true, force: true });
		await mkdir(fresh, { recursive: true });
		const zip = join(fresh, "engine.zip");
		const response = await fetch(RELEASE.url).catch(() => null);
		if (!response?.ok || !response.body) {
			throw new Error(
				"The memory engine couldn’t be downloaded. Check your internet connection.",
			);
		}
		const sum = createHash("sha256");
		const file = createWriteStream(zip);
		let size = 0;
		for await (const chunk of response.body) {
			sum.update(chunk);
			size += chunk.length;
			onProgress(Math.min(1, size / RELEASE.size));
			if (!file.write(chunk)) {
				await new Promise((resolve) => file.once("drain", resolve));
			}
		}
		await new Promise<void>((resolve) => file.end(resolve));
		if (sum.digest("hex") !== RELEASE.sha256) {
			await rm(fresh, { recursive: true, force: true });
			throw new Error(
				"The downloaded memory engine isn’t the expected file, so it wasn’t used.",
			);
		}
		// Windows has its own tar, and it opens zip files.
		const tar = join(
			process.env.SystemRoot ?? "C:\\Windows",
			"System32",
			"tar.exe",
		);
		await run(tar, ["-xf", zip, "-C", fresh, PROGRAM]);
		await rm(zip, { force: true });
		await rm(target, { recursive: true, force: true });
		await rename(fresh, target);
	}

	#start() {
		this.#running ??= this.#open().catch((error) => {
			this.#running = undefined;
			throw error;
		});
		return this.#running;
	}

	async #open() {
		if (!this.isInstalled()) throw new Error("Memory isn’t set up yet.");
		await mkdir(this.#data, { recursive: true });
		await endOldEngine(this.folder);
		const port = await freePort();
		const url = `http://127.0.0.1:${port}`;
		const env = {
			// Nothing the user set up for an ai-memory of their own reaches this one.
			...Object.fromEntries(
				Object.entries(process.env).filter(
					([name]) => !name.startsWith("AI_MEMORY_"),
				),
			),
			AI_MEMORY_DATA_DIR: this.#data,
			AI_MEMORY_BIND: `127.0.0.1:${port}`,
			AI_MEMORY_BACKFILL_ON_START: "false",
			AI_MEMORY_RUN_AUTOWIRE: "false",
		};
		const token = join(this.#data, "auth-tokens", "default");
		if (!existsSync(token)) await run(this.#program, ["init"], { env });
		const child = spawn(
			this.#program,
			["serve", "--transport", "http", "--enable-api"],
			{ env, cwd: this.#data, windowsHide: true, stdio: "ignore" },
		);
		this.#process = child;
		let isOver = false;
		const end = () => {
			isOver = true;
			// The next call starts it again.
			if (this.#process === child) {
				this.#process = undefined;
				this.#running = undefined;
			}
		};
		child.on("error", end);
		child.on("exit", end);
		if (child.pid) {
			await writeFile(join(this.folder, "engine.pid"), String(child.pid));
		}
		const giveUp = Date.now() + STARTING;
		while (!isOver && Date.now() < giveUp) {
			const isUp = await fetch(`${url}/healthz`).then(
				({ ok }) => ok,
				() => false,
			);
			if (isUp) return { url, token: readFileSync(token, "utf8").trim() };
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		child.kill();
		throw new Error(
			"The memory engine didn’t start. Windows may have blocked it.",
		);
	}

	async #ask(path: string, init: RequestInit = {}) {
		const { url, token } = await this.#start();
		return fetch(url + path, {
			...init,
			signal: AbortSignal.timeout(ANSWERING),
			headers: {
				Accept: "application/json, text/event-stream",
				"Content-Type": "application/json",
				Authorization: `Bearer ${token}`,
			},
		});
	}

	async call<Result>(
		tool: string,
		input: Record<string, unknown>,
	): Promise<Result> {
		const response = await this.#ask("/mcp", {
			method: "POST",
			body: JSON.stringify({
				jsonrpc: "2.0",
				id: 1,
				method: "tools/call",
				params: { name: tool, arguments: { workspace: WORKSPACE, ...input } },
			}),
		});
		const { result, error } = (await response.json()) as Reply;
		const text = result?.content?.[0]?.text ?? "";
		if (error || result?.isError) {
			throw new Error(error?.message ?? text);
		}
		return JSON.parse(text) as Result;
	}

	async pages(project: string): Promise<PageInfo[]> {
		const response = await this.#ask(
			`/api/v1/workspaces/${WORKSPACE}/projects/${encodeURIComponent(project)}/pages`,
		);
		// Nothing was saved for this Project yet.
		if (response.status === 404) return [];
		if (!response.ok) throw new Error("The memories couldn’t be read.");
		return (await response.json()) as PageInfo[];
	}

	close() {
		this.#process?.kill();
	}
}
