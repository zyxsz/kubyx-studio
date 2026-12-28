import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";

// Pictures of Designs are taken in a hidden Edge, which every Windows has. It draws them with the same engine as the app's own
// window, so agents see what the user sees, also while the app shows something else.

const IDLE = 3 * 60_000;
const SLOWEST_START = 20_000;
const CLOSES_WITHIN = 2000;
/** A page that hangs would hold its agent up forever. Large maps take half a minute. */
const LONGEST = 2 * 60_000;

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

/** The browser is gone, whoever closed it. Whatever ran in it can be done again in a new one. */
class BrowserGone extends Error {}

/** The browser's own remote control. */
class Connection {
	#calls = 0;
	#isOpen = true;
	/** Resolves when the browser is gone. Its process can't tell: Edge starts itself again, and the first one ends at once. */
	readonly closed: Promise<void>;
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
		this.closed = new Promise((resolve) => {
			socket.onclose = () => {
				this.#isOpen = false;
				for (const { failed } of this.#waiting.values()) {
					failed(new BrowserGone("The hidden browser closed."));
				}
				this.#waiting.clear();
				resolve();
			};
		});
	}

	static open(url: string) {
		return new Promise<Connection>((done, failed) => {
			const socket = new WebSocket(url);
			socket.onopen = () => done(new Connection(socket));
			socket.onerror = () =>
				failed(new BrowserGone("The hidden browser didn’t answer."));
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
			// A closed socket takes what it's sent without a word, and nothing would ever answer.
			if (!this.#isOpen) {
				failed(new BrowserGone("The hidden browser closed."));
				return;
			}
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
		// Two browsers can't share a profile, and one from before may still be closing.
		const profile = join(this.folder, randomUUID());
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
				// Edge tells Windows about each tab, so Alt+Tab can show it, also without a window. Windows then keeps the entry
				// for good, however the browser is closed.
				"--disable-features=msWindowTabManagerPublic",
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

	/** Opens a page of the app's own server, and closes it afterwards. Several can be open at once. */
	async open<Result>(
		url: string,
		use: (tab: Tab) => Promise<Result>,
		longest = LONGEST,
	): Promise<Result> {
		clearTimeout(this.#idle);
		this.#tabs++;
		try {
			try {
				return await this.#open(url, use, longest);
			} catch (error) {
				if (!(error instanceof BrowserGone)) throw error;
				return await this.#open(url, use, longest);
			}
		} finally {
			this.#tabs--;
			if (this.#tabs === 0) {
				this.#idle = setTimeout(() => this.close(), IDLE);
				this.#idle.unref?.();
			}
		}
	}

	#connect() {
		if (this.#running) return this.#running;
		const starting = this.#start();
		this.#running = starting;
		const forget = () => {
			if (this.#running === starting) this.#running = undefined;
		};
		starting.then(({ connection }) => connection.closed.then(forget), forget);
		return starting;
	}

	async #open<Result>(
		url: string,
		use: (tab: Tab) => Promise<Result>,
		longest: number,
	): Promise<Result> {
		const { connection } = await this.#connect();
		const { targetId } = await connection.send<{ targetId: string }>(
			"Target.createTarget",
			{ url: "about:blank" },
		);
		let timer: ReturnType<typeof setTimeout> | undefined;
		const late = new Promise<never>((_, reject) => {
			timer = setTimeout(
				() =>
					reject(
						new Error(
							`The app’s hidden browser took longer than ${Math.round(longest / 1000)} seconds for this, so it was stopped. Try again with less at once.`,
						),
					),
				longest,
			);
		});
		try {
			return await Promise.race([
				this.#visit(connection, targetId, url, use),
				late,
			]);
		} finally {
			clearTimeout(timer);
			// Nobody has to wait for it.
			void connection.send("Target.closeTarget", { targetId }).catch(() => {});
		}
	}

	async #visit<Result>(
		connection: Connection,
		targetId: string,
		url: string,
		use: (tab: Tab) => Promise<Result>,
	): Promise<Result> {
		const { sessionId } = await connection.send<{ sessionId: string }>(
			"Target.attachToTarget",
			{ targetId, flatten: true },
		);
		const send = <Value>(method: string, params?: Record<string, unknown>) =>
			connection.send<Value>(method, params, sessionId);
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
			).catch((error) => {
				if (error instanceof BrowserGone) throw error;
				return false;
			});
			if (isThere) break;
			if (Date.now() - from > SLOWEST_START) {
				throw new Error("The page didn’t open.");
			}
			await Bun.sleep(30);
		}
		return use({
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
	}

	/** Lets it close by itself, so it can clean up its profile. */
	async close() {
		clearTimeout(this.#idle);
		const starting = this.#running;
		this.#running = undefined;
		const running = await starting?.catch(() => undefined);
		if (!running) return;
		const { process, connection } = running;
		void connection.send("Browser.close").catch(() => {});
		await Promise.race([connection.closed, Bun.sleep(CLOSES_WITHIN)]);
		process.kill();
	}
}
