import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { homedir } from "node:os";
import { version as VERSION } from "../../../web/src-tauri/tauri.conf.json";

// Gemini works through Google's own command line, Antigravity's `agy`. It runs as one background process that all its
// Threads share, and speaks the Agent Client Protocol: https://antigravity.google/docs/cli/acp
// Google's terms allow exactly this, and forbid taking its sign-in for anything else. So the app never touches that.

export type Json = Record<string, unknown>;
type Id = number | string;
type Incoming = {
	id?: Id;
	method?: string;
	params?: Json;
	result?: unknown;
	error?: { code?: number; message?: string; data?: unknown };
};

export type GeminiListener = {
	/** Something happened in this conversation. */
	onUpdate(update: Json & { sessionUpdate: string }): void;
	/** Gemini asks something, and waits for the answer. */
	onRequest(method: string, params: Json): Promise<unknown>;
	/** Gemini closed. Nothing more will come. */
	onExit(detail: string): void;
};

export type ConfigOption = {
	id: string;
	category?: string;
	currentValue?: string;
	options?: { value: string; name: string }[];
};

/** What it says about a conversation that was just opened. */
export type Opened = {
	sessionId: string;
	models?: { availableModels?: { modelId: string; name: string }[] };
	modes?: { availableModes?: { id: string }[] };
	configOptions?: ConfigOption[];
	_meta?: { antigravity?: { tier?: { name?: string } } };
};

const START_TIMEOUT = 60_000;

/** What it answers when nobody is signed in. */
const SIGNED_OUT = -32000;

export class GeminiError extends Error {
	constructor(
		message: string,
		readonly code?: number,
	) {
		super(message);
	}

	get isSignedOut() {
		return (
			(this.code === SIGNED_OUT && /auth|sign|log/i.test(this.message)) ||
			/authentication required|not (signed|logged) in/i.test(this.message)
		);
	}
}

const pathOfGemini = () => Bun.which("agy");
export const hasGemini = () => pathOfGemini() !== null;

export class GeminiServer {
	readonly #process: ChildProcessWithoutNullStreams;
	readonly #waiting = new Map<
		Id,
		{ resolve: (value: never) => void; reject: (error: Error) => void }
	>();
	/** By the id of the conversation they follow. */
	readonly #listeners = new Map<string, GeminiListener>();
	/** What came before anyone followed that conversation, such as its skills. */
	readonly #early = new Map<string, (Json & { sessionUpdate: string })[]>();
	#nextId = 1;
	#rest = "";
	/** The last thing it complained about, in case it closes. */
	#lastWords = "";
	#exit: string | undefined;

	private constructor(private readonly onExit: () => void) {
		this.#process = spawn(pathOfGemini() ?? "agy", ["acp"], {
			cwd: homedir(),
			windowsHide: true,
		});
		this.#process.stdout.setEncoding("utf8");
		this.#process.stdout.on("data", (chunk: string) => this.#receive(chunk));
		this.#process.stderr.setEncoding("utf8");
		this.#process.stderr.on("data", (chunk: string) => {
			this.#lastWords = (this.#lastWords + chunk).slice(-1000);
		});
		this.#process.stdin.on("error", () => {});
		this.#process.on("error", (error) => this.#close(error.message));
		this.#process.on("exit", () =>
			this.#close(this.#lastWords.trim() || "Gemini closed unexpectedly."),
		);
	}

	static async start(onExit: () => void) {
		const server = new GeminiServer(onExit);
		const timer = setTimeout(
			() => server.#close("Gemini didn’t start."),
			START_TIMEOUT,
		);
		try {
			await server.request("initialize", {
				protocolVersion: 1,
				clientInfo: {
					name: "kubyx-studio",
					title: "Kubyx Studio",
					version: VERSION,
				},
				clientCapabilities: {
					// If the app wrote its files, it would send whole ones instead of edits.
					fs: { readTextFile: false, writeTextFile: false },
					terminal: false,
					elicitation: { form: {} },
				},
			});
		} finally {
			clearTimeout(timer);
		}
		return server;
	}

	request<Result>(method: string, params: Json): Promise<Result> {
		if (this.#exit !== undefined) {
			return Promise.reject(new GeminiError(this.#exit));
		}
		const id = this.#nextId++;
		return new Promise<Result>((resolve, reject) => {
			this.#waiting.set(id, { resolve, reject });
			this.#send({ id, method, params });
		});
	}

	notify(method: string, params: Json) {
		if (this.#exit === undefined) this.#send({ method, params });
	}

	follow(sessionId: string, listener: GeminiListener) {
		this.#listeners.set(sessionId, listener);
		const early = this.#early.get(sessionId) ?? [];
		this.#early.delete(sessionId);
		for (const update of early) listener.onUpdate(update);
	}

	unfollow(sessionId: string) {
		this.#listeners.delete(sessionId);
		this.#early.delete(sessionId);
	}

	close() {
		this.#close("Gemini was closed.");
	}

	#send(message: Json) {
		this.#process.stdin.write(
			`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`,
		);
	}

	#receive(chunk: string) {
		const lines = (this.#rest + chunk).split("\n");
		this.#rest = lines.pop() ?? "";
		for (const line of lines) {
			if (!line.trim()) continue;
			try {
				this.#handle(JSON.parse(line) as Incoming);
			} catch (error) {
				console.error("Couldn't read a message from Gemini", error);
			}
		}
	}

	#handle({ id, method, params = {}, result, error }: Incoming) {
		if (!method) {
			const waiting = this.#waiting.get(id ?? "");
			this.#waiting.delete(id ?? "");
			if (error) {
				waiting?.reject(
					new GeminiError(error.message ?? "Gemini said no.", error.code),
				);
			} else waiting?.resolve(result as never);
			return;
		}
		const sessionId = String(params.sessionId ?? "");
		const listener = this.#listeners.get(sessionId);
		if (id === undefined) {
			if (method !== "session/update") return;
			const update = params.update as Json & { sessionUpdate: string };
			if (listener) listener.onUpdate(update);
			else {
				const early = this.#early.get(sessionId) ?? [];
				if (early.length < 20) {
					this.#early.set(sessionId, [...early, update]);
				}
			}
			return;
		}
		const answer = listener
			? listener.onRequest(method, params)
			: Promise.reject(new Error("This isn't supported here."));
		answer.then(
			(value) => this.#send({ id, result: value }),
			(reason: Error) =>
				this.#send({ id, error: { code: -32601, message: reason.message } }),
		);
	}

	#close(detail: string) {
		if (this.#exit !== undefined) return;
		this.#exit = detail;
		this.#process.kill();
		for (const { reject } of this.#waiting.values()) {
			reject(new GeminiError(detail));
		}
		this.#waiting.clear();
		for (const listener of new Set(this.#listeners.values())) {
			listener.onExit(detail);
		}
		this.#listeners.clear();
		this.onExit();
	}
}
