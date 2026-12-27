import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";

// Codex runs as one background process that all its Threads share. It speaks JSON, one message per line:
// https://developers.openai.com/codex/app-server

type Json = Record<string, unknown>;
type Id = number | string;
type Incoming = {
	id?: Id;
	method?: string;
	params?: Json;
	result?: unknown;
	error?: { message?: string };
};

export type CodexListener = {
	/** Something happened. */
	onNotice(method: string, params: Json): void;
	/** Codex asks something, and waits for the answer. */
	onRequest(method: string, params: Json): Promise<unknown>;
	/** Codex closed. Nothing more will come. */
	onExit(detail: string): void;
};

const START_TIMEOUT = 30_000;

export class CodexError extends Error {}

/** The program itself. An npm install only has a script, which Windows can't start directly. */
function command(): [string, string[]] | null {
	const path = Bun.which("codex");
	if (!path) return null;
	return /\.(cmd|bat)$/i.test(path) ? ["cmd", ["/c", path]] : [path, []];
}

export const hasCodex = () => command() !== null;

export class CodexServer {
	readonly #process: ChildProcessWithoutNullStreams;
	readonly #waiting = new Map<
		Id,
		{ resolve: (value: never) => void; reject: (error: Error) => void }
	>();
	/** By the id of the Codex thread they follow. */
	readonly #listeners = new Map<string, CodexListener>();
	#everything = new Set<(method: string, params: Json) => void>();
	#nextId = 1;
	#rest = "";
	/** The last thing it complained about, in case it closes. */
	#lastWords = "";
	#exit: string | undefined;

	private constructor(private readonly onExit: () => void) {
		const [path, args] = command() ?? ["codex", []];
		this.#process = spawn(path, [...args, "app-server"], { windowsHide: true });
		this.#process.stdout.setEncoding("utf8");
		this.#process.stdout.on("data", (chunk: string) => this.#receive(chunk));
		this.#process.stderr.setEncoding("utf8");
		this.#process.stderr.on("data", (chunk: string) => {
			this.#lastWords = (this.#lastWords + chunk).slice(-1000);
		});
		this.#process.stdin.on("error", () => {});
		this.#process.on("error", (error) => this.#close(error.message));
		this.#process.on("exit", () =>
			this.#close(this.#lastWords.trim() || "Codex closed unexpectedly."),
		);
	}

	static async start(onExit: () => void) {
		const server = new CodexServer(onExit);
		const timer = setTimeout(
			() => server.#close("Codex didn’t start."),
			START_TIMEOUT,
		);
		try {
			await server.request("initialize", {
				clientInfo: {
					name: "kubyx_studio",
					title: "Kubyx Studio",
					version: "0.1.0",
				},
				capabilities: { experimentalApi: true, requestAttestation: false },
			});
		} finally {
			clearTimeout(timer);
		}
		server.#send({ method: "initialized" });
		return server;
	}

	request<Result>(method: string, params: Json): Promise<Result> {
		if (this.#exit !== undefined) {
			return Promise.reject(new CodexError(this.#exit));
		}
		const id = this.#nextId++;
		return new Promise<Result>((resolve, reject) => {
			this.#waiting.set(id, { resolve, reject });
			this.#send({ id, method, params });
		});
	}

	follow(threadId: string, listener: CodexListener) {
		this.#listeners.set(threadId, listener);
	}

	unfollow(threadId: string) {
		this.#listeners.delete(threadId);
	}

	/** Hears about things that belong to no Thread, such as usage. */
	watch(listener: (method: string, params: Json) => void) {
		this.#everything.add(listener);
		return () => {
			this.#everything.delete(listener);
		};
	}

	close() {
		this.#close("Codex was closed.");
	}

	#send(message: Json) {
		this.#process.stdin.write(`${JSON.stringify(message)}\n`);
	}

	#receive(chunk: string) {
		const lines = (this.#rest + chunk).split("\n");
		this.#rest = lines.pop() ?? "";
		for (const line of lines) {
			if (!line.trim()) continue;
			try {
				this.#handle(JSON.parse(line) as Incoming);
			} catch (error) {
				console.error("Couldn't read a message from Codex", error);
			}
		}
	}

	#handle({ id, method, params = {}, result, error }: Incoming) {
		if (!method) {
			const waiting = this.#waiting.get(id ?? "");
			this.#waiting.delete(id ?? "");
			if (error) {
				waiting?.reject(new CodexError(error.message ?? "Codex said no."));
			} else waiting?.resolve(result as never);
			return;
		}
		const listener = this.#listeners.get(String(params.threadId ?? ""));
		if (id === undefined) {
			if (listener) listener.onNotice(method, params);
			for (const watcher of this.#everything) watcher(method, params);
			return;
		}
		const answer = listener
			? listener.onRequest(method, params)
			: Promise.reject(new Error("This isn't supported here."));
		answer.then(
			(value) => this.#send({ id, result: value }),
			(reason: Error) =>
				this.#send({ id, error: { code: -32000, message: reason.message } }),
		);
	}

	#close(detail: string) {
		if (this.#exit !== undefined) return;
		this.#exit = detail;
		this.#process.kill();
		for (const { reject } of this.#waiting.values()) {
			reject(new CodexError(detail));
		}
		this.#waiting.clear();
		for (const listener of new Set(this.#listeners.values())) {
			listener.onExit(detail);
		}
		this.#listeners.clear();
		this.onExit();
	}
}
