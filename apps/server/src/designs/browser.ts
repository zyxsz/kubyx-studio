import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";

// Pictures of Designs are taken in a hidden Edge, which every Windows has. It draws them with the same engine as the app's own
// window, so agents see what the user sees, also while the app shows something else.

const IDLE = 3 * 60_000;
const SLOWEST_START = 20_000;
const CLOSES_WITHIN = 2000;

const places = [
	["ProgramFiles(x86)", "Microsoft/Edge/Application/msedge.exe"],
	["ProgramFiles", "Microsoft/Edge/Application/msedge.exe"],
	["LOCALAPPDATA", "Microsoft/Edge/Application/msedge.exe"],
	["ProgramFiles", "Google/Chrome/Application/chrome.exe"],
	["LOCALAPPDATA", "Google/Chrome/Application/chrome.exe"],
] as const;

const findBrowser = () =>
	places
		.flatMap(([variable, path]) => {
			const folder = process.env[variable];
			return folder ? [join(folder, path)] : [];
		})
		.find((path) => existsSync(path));

type Answer = { id?: number; result?: unknown; error?: { message: string } };

/** The browser's own remote control. */
class Connection {
	#calls = 0;
	readonly #waiting = new Map<
		number,
		{ done: (value: unknown) => void; failed: (error: Error) => void }
	>();

	private constructor(private readonly socket: WebSocket) {
		socket.onmessage = ({ data }) => {
			const { id, result, error } = JSON.parse(String(data)) as Answer;
			const call = id === undefined ? undefined : this.#waiting.get(id);
			if (id === undefined || !call) return;
			this.#waiting.delete(id);
			if (error) call.failed(new Error(error.message));
			else call.done(result);
		};
		socket.onclose = () => {
			for (const { failed } of this.#waiting.values()) {
				failed(new Error("The hidden browser closed."));
			}
			this.#waiting.clear();
		};
	}

	static open(url: string) {
		return new Promise<Connection>((done, failed) => {
			const socket = new WebSocket(url);
			socket.onopen = () => done(new Connection(socket));
			socket.onerror = () =>
				failed(new Error("The hidden browser didn’t answer."));
		});
	}

	send<Result = unknown>(
		method: string,
		params: Record<string, unknown> = {},
		sessionId?: string,
	) {
		this.#calls++;
		const id = this.#calls;
		return new Promise<Result>((done, failed) => {
			this.#waiting.set(id, { done: done as (value: unknown) => void, failed });
			this.socket.send(JSON.stringify({ id, method, params, sessionId }));
		});
	}
}

export type Tab = {
	/** Runs a function call in the page, and waits for what it promises. */
	run<Result>(code: string): Promise<Result>;
	resize(width: number, height: number, scale: number): Promise<void>;
	/** A JPEG of a part of the page. */
	picture(clip: {
		x: number;
		y: number;
		width: number;
		height: number;
	}): Promise<Buffer>;
};

/** Where a browser with this profile can be reached, once it runs. */
async function addressOf(profile: string) {
	const text = await readFile(
		join(profile, "DevToolsActivePort"),
		"utf8",
	).catch(() => "");
	const [port, path] = text.trim().split("\n");
	return port && path
		? `ws://127.0.0.1:${port.trim()}${path.trim()}`
		: undefined;
}

export class HiddenBrowser {
	/** Two browsers can't share a profile, and one from before a crash may still run. */
	readonly #profile = randomUUID();
	#running:
		| Promise<{ process: Bun.Subprocess; connection: Connection }>
		| undefined;
	#tabs = 0;
	#idle: ReturnType<typeof setTimeout> | undefined;

	constructor(private readonly folder: string) {}

	async #start() {
		const path = findBrowser();
		if (!path) {
			throw new Error(
				"Microsoft Edge isn’t installed, and it draws the pictures of Designs and pages.",
			);
		}
		await this.#cleanUp();
		const profile = join(this.folder, this.#profile);
		await mkdir(profile, { recursive: true });
		const running = Bun.spawn(
			[
				path,
				"--headless=new",
				"--remote-debugging-port=0",
				`--user-data-dir=${profile}`,
				"--no-first-run",
				"--disable-extensions",
				"--disable-sync",
				"--mute-audio",
				"--hide-scrollbars",
				"--force-color-profile=srgb",
				// Nobody looks at it, and it still has to run at full speed.
				"--disable-background-timer-throttling",
				"--disable-renderer-backgrounding",
				"--disable-backgrounding-occluded-windows",
				"about:blank",
			],
			{
				stdout: "ignore",
				stderr: "ignore",
				stdin: "ignore",
				windowsHide: true,
			},
		);
		for (const from = Date.now(); Date.now() - from < SLOWEST_START; ) {
			const address = await addressOf(profile);
			if (address) {
				return { process: running, connection: await Connection.open(address) };
			}
			await Bun.sleep(50);
		}
		running.kill();
		throw new Error("The hidden browser didn’t start.");
	}

	/** Closes browsers the app left behind when it couldn't close by itself, and removes what they kept. */
	async #cleanUp() {
		const old = await readdir(this.folder).catch(() => []);
		await Promise.all(
			old.map(async (name) => {
				const profile = join(this.folder, name);
				const address = await addressOf(profile);
				const left =
					address && (await Connection.open(address).catch(() => null));
				if (left) {
					await left.send("Browser.close").catch(() => {});
					await Bun.sleep(300);
				}
				await rm(profile, { recursive: true, force: true }).catch(() => {});
			}),
		);
	}

	/** Opens a page of the app's own server, and closes it afterwards. */
	async open<Result>(
		url: string,
		use: (tab: Tab) => Promise<Result>,
	): Promise<Result> {
		clearTimeout(this.#idle);
		this.#tabs++;
		try {
			if (!this.#running) {
				const starting = this.#start();
				this.#running = starting;
				starting.then(
					({ process }) =>
						process.exited.then(() => {
							if (this.#running === starting) this.#running = undefined;
						}),
					() => {
						this.#running = undefined;
					},
				);
			}
			const { connection } = await this.#running;
			const { targetId } = await connection.send<{ targetId: string }>(
				"Target.createTarget",
				{ url: "about:blank" },
			);
			try {
				const { sessionId } = await connection.send<{ sessionId: string }>(
					"Target.attachToTarget",
					{ targetId, flatten: true },
				);
				const send = <Value>(
					method: string,
					params?: Record<string, unknown>,
				) => connection.send<Value>(method, params, sessionId);
				const run = async <Value>(code: string) => {
					const { result, exceptionDetails } = await send<{
						result: { value: Value };
						exceptionDetails?: {
							text: string;
							exception?: { description?: string };
						};
					}>("Runtime.evaluate", {
						expression: code,
						awaitPromise: true,
						returnByValue: true,
					});
					if (exceptionDetails) {
						throw new Error(
							exceptionDetails.exception?.description ?? exceptionDetails.text,
						);
					}
					return result.value;
				};
				await send("Page.enable");
				await send("Page.navigate", { url });
				for (const from = Date.now(); ; ) {
					const isThere = await run<boolean>(
						"typeof window.kubyx === 'object'",
					).catch(() => false);
					if (isThere) break;
					if (Date.now() - from > SLOWEST_START) {
						throw new Error("The page didn’t open.");
					}
					await Bun.sleep(30);
				}
				return await use({
					run,
					resize: async (width, height, scale) => {
						await send("Emulation.setDeviceMetricsOverride", {
							width,
							height,
							deviceScaleFactor: scale,
							mobile: false,
						});
					},
					picture: async (clip) => {
						const { data } = await send<{ data: string }>(
							"Page.captureScreenshot",
							{ format: "jpeg", quality: 92, clip: { ...clip, scale: 1 } },
						);
						return Buffer.from(data, "base64");
					},
				});
			} finally {
				await connection
					.send("Target.closeTarget", { targetId })
					.catch(() => {});
			}
		} finally {
			this.#tabs--;
			if (this.#tabs === 0) {
				this.#idle = setTimeout(() => this.close(), IDLE);
				this.#idle.unref?.();
			}
		}
	}

	/** Lets it close by itself. Ended from outside, it can leave empty windows behind in Alt+Tab. */
	async close() {
		clearTimeout(this.#idle);
		const starting = this.#running;
		this.#running = undefined;
		const running = await starting?.catch(() => undefined);
		if (!running) return;
		const { process, connection } = running;
		void connection.send("Browser.close").catch(() => {});
		await Promise.race([process.exited, Bun.sleep(CLOSES_WITHIN)]);
		process.kill();
	}
}
