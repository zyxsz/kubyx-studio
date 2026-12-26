import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { type Dirent, existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

export type StudioPicture = { mediaType: string; data: string };

export type StudioAnswer = {
	text: string;
	pictures: StudioPicture[];
	failed: boolean;
};

export type StudioToolInfo = {
	name: string;
	description: string;
	inputSchema: unknown;
};

/** Studio didn't answer in time. It may still be working on it. */
export class TookTooLong extends Error {}

const versions = () =>
	join(process.env.LOCALAPPDATA ?? "", "Roblox", "Versions");

/** The newest Roblox Studio on this computer. */
export function findStudio(): string | undefined {
	let folders: Dirent[];
	try {
		folders = readdirSync(versions(), { withFileTypes: true });
	} catch {
		return undefined;
	}
	return folders
		.map(({ name }) => join(versions(), name, "RobloxStudioBeta.exe"))
		.filter((path) => existsSync(path))
		.map((path) => ({ path, at: statSync(path).mtimeMs }))
		.sort((a, b) => b.at - a.at)[0]?.path;
}

type Reply = {
	id?: number;
	result?: {
		content?: {
			type: string;
			text?: string;
			data?: string;
			mimeType?: string;
		}[];
		isError?: boolean;
		tools?: StudioToolInfo[];
	};
	error?: { message?: string };
};

/** What Studio itself listens to. One connection reaches every Studio that's open. */
export type StudioLink = {
	call(
		name: string,
		input: Record<string, unknown>,
		timeoutMs: number,
	): Promise<StudioAnswer>;
	tools(): Promise<StudioToolInfo[]>;
	close(): void;
};

/** Talks to the MCP server that comes with Roblox Studio, and starts it again if it ever stops. */
export class StudioMcp implements StudioLink {
	#process: ChildProcessWithoutNullStreams | undefined;
	#ready: Promise<void> | undefined;
	#lastId = 0;
	#rest = "";
	readonly #waiting = new Map<
		number,
		{ resolve: (reply: Reply) => void; reject: (error: Error) => void }
	>();

	async call(
		name: string,
		input: Record<string, unknown>,
		timeoutMs: number,
	): Promise<StudioAnswer> {
		await this.#start();
		const { result, error } = await this.#ask(
			"tools/call",
			{ name, arguments: input },
			timeoutMs,
		);
		if (error) {
			return { text: error.message ?? "", pictures: [], failed: true };
		}
		const content = result?.content ?? [];
		return {
			text: content.flatMap(({ text }) => text ?? []).join("\n"),
			pictures: content.flatMap(({ type, data, mimeType }) =>
				type === "image" && data
					? [{ data, mediaType: mimeType ?? "image/jpeg" }]
					: [],
			),
			failed: result?.isError === true,
		};
	}

	async tools() {
		await this.#start();
		const { result } = await this.#ask("tools/list", {}, 15_000);
		return result?.tools ?? [];
	}

	close() {
		this.#process?.kill();
	}

	#start() {
		this.#ready ??= this.#open().catch((error) => {
			this.#ready = undefined;
			throw error;
		});
		return this.#ready;
	}

	async #open() {
		const studio = findStudio();
		if (!studio) throw new Error("Roblox Studio isn’t installed.");
		const child = spawn(join(dirname(studio), "StudioMCP.exe"), [], {
			windowsHide: true,
		});
		this.#process = child;
		const lose = () => {
			if (this.#process !== child) return;
			this.#process = undefined;
			this.#ready = undefined;
			this.#rest = "";
			const lost = new Error("The connection to Roblox Studio stopped.");
			for (const { reject } of this.#waiting.values()) reject(lost);
			this.#waiting.clear();
		};
		child.on("error", lose);
		child.on("exit", lose);
		child.stdin.on("error", () => {});
		child.stderr.resume();
		child.stdout.setEncoding("utf8");
		child.stdout.on("data", (data: string) => this.#read(data));
		await this.#ask(
			"initialize",
			{
				protocolVersion: "2025-06-18",
				capabilities: {},
				clientInfo: { name: "kubyx-studio", version: "1" },
			},
			15_000,
		);
		child.stdin.write(
			'{"jsonrpc":"2.0","method":"notifications/initialized"}\n',
		);
		// Studios that are already open need a moment to be found.
		await new Promise((resolve) => setTimeout(resolve, 800));
	}

	#read(data: string) {
		const lines = (this.#rest + data).split("\n");
		this.#rest = lines.pop() ?? "";
		for (const line of lines) {
			let reply: Reply;
			try {
				reply = JSON.parse(line);
			} catch {
				continue;
			}
			if (reply.id === undefined) continue;
			this.#waiting.get(reply.id)?.resolve(reply);
			this.#waiting.delete(reply.id);
		}
	}

	#ask(method: string, params: unknown, timeoutMs: number): Promise<Reply> {
		const child = this.#process;
		if (!child) {
			return Promise.reject(
				new Error("The connection to Roblox Studio stopped."),
			);
		}
		this.#lastId += 1;
		const id = this.#lastId;
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				this.#waiting.delete(id);
				reject(
					new TookTooLong(
						`Studio didn’t answer within ${Math.round(timeoutMs / 1000)} seconds.`,
					),
				);
			}, timeoutMs);
			this.#waiting.set(id, {
				resolve: (reply) => {
					clearTimeout(timer);
					resolve(reply);
				},
				reject: (error) => {
					clearTimeout(timer);
					reject(error);
				},
			});
			child.stdin.write(
				`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`,
			);
		});
	}
}
