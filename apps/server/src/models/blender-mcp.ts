import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, statSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join } from "node:path";
import {
	type BlenderStatus,
	type Provider,
	providers,
	type UpdateEvent,
} from "@kubyx-studio/api/contract";
import { serversOf } from "../agents/studio-servers";
import { hourly, isNewer } from "../roblox/versions";
import { download, latestRelease } from "../shared/github";
import { aboutBlender } from "./blender";

// rust-blender-mcp lets agents work inside a running Blender: https://github.com/EL4CTEO/rust-blender-mcp
// The app puts the program on this PC, and its extension into Blender. The user's own Claude and Codex stay as they are.
// Agents inside the app get it from the app, unless the user already gave them something for Blender.

const REPO = "EL4CTEO/rust-blender-mcp";
const FILE = "rust-blender-mcp-x86_64-pc-windows-msvc.zip";
const PROGRAM = "rust-blender-mcp.exe";
/** What agents call it. */
export const BLENDER_MCP = "rust-blender";

/** Runs a program, and gives back everything it says. */
const runs = (path: string, args: string[], signal?: AbortSignal) =>
	new Promise<{ isDone: boolean; text: string }>((resolve) => {
		execFile(
			path,
			args,
			{ windowsHide: true, timeout: 120_000, signal },
			(error, out, problem) =>
				resolve({ isDone: !error, text: `${out}${problem}`.trim() }),
		);
	});

type Listed = { command?: unknown; args?: unknown; url?: unknown };
/** Names and commands say what a server is for. What's secret in it is never looked at. */
const isForBlender = ([name, server]: [string, unknown]) => {
	const { command, args, url } = (server ?? {}) as Listed;
	return /blender|\bblmcp\b/i.test(JSON.stringify([name, command, args, url]));
};

export class BlenderMcp {
	#known = { path: "", at: 0, version: null as string | null };
	#isInstalling = false;
	readonly #latest: () => Promise<string | null>;

	constructor(
		private readonly home = homedir(),
		private readonly folder = join(
			process.env.LOCALAPPDATA ?? homedir(),
			"rust-blender-mcp",
			"bin",
		),
		private readonly request: typeof fetch = fetch,
		/** Where Windows looks for programs. */
		private readonly search = process.env.PATH ?? "",
	) {
		this.#latest = hourly(async () =>
			(await latestRelease(REPO, request)).tag_name.replace(/^v/, ""),
		);
	}

	#listed(provider: Provider, folder = "") {
		return Object.entries(serversOf(provider, folder, this.home)).filter(
			isForBlender,
		);
	}

	/** Names of everything for Blender that the user gave this Provider. */
	names(provider: Provider, folder?: string) {
		return this.#listed(provider, folder).map(([name]) => name);
	}

	path(): string | null {
		const commands = providers.flatMap((provider) =>
			this.#listed(provider).flatMap(([, server]) => {
				const { command } = (server ?? {}) as Listed;
				return typeof command === "string" &&
					isAbsolute(command) &&
					basename(command).toLowerCase() === PROGRAM
					? command
					: [];
			}),
		);
		const all = [
			...commands,
			join(this.folder, PROGRAM),
			// Not the .cmd that npm leaves there: it can't be started or replaced like a program.
			Bun.which("rust-blender-mcp", { PATH: this.search }) ?? "",
		];
		return all.find((path) => /\.exe$/i.test(path) && existsSync(path)) ?? null;
	}

	/** What the app gives to agents of a Provider that have nothing for Blender. */
	forAgent(provider: Provider, folder: string) {
		const path = this.path();
		if (!path || this.names(provider, folder).length > 0) return undefined;
		return { [BLENDER_MCP]: { command: path, args: [] } };
	}

	async #version(path: string) {
		const at = statSync(path).mtimeMs;
		if (this.#known.path !== path || this.#known.at !== at) {
			const { text } = await runs(path, ["--version"]);
			this.#known = {
				path,
				at,
				version: text.match(/\d+\.\d+\.\d+/)?.[0] ?? null,
			};
		}
		return this.#known.version;
	}

	async status(): Promise<BlenderStatus> {
		const path = this.path();
		const [blender, installed, latest] = await Promise.all([
			aboutBlender(),
			path ? this.#version(path) : null,
			this.#latest(),
		]);
		const names = {
			claude: this.names("claude"),
			codex: this.names("codex"),
		};
		return {
			...blender,
			mcp: {
				names,
				path,
				installed,
				latest,
				isOutdated: isNewer(latest, installed),
				isFromApp: {
					claude: path !== null && names.claude.length === 0,
					codex: path !== null && names.codex.length === 0,
				},
			},
		};
	}

	/** Puts the newest version on this PC, and its extension into Blender. */
	async *install(signal: AbortSignal): AsyncGenerator<UpdateEvent> {
		const startedAt = Date.now();
		const end = (isDone: boolean): UpdateEvent => ({
			type: "end",
			isDone,
			seconds: Math.round((Date.now() - startedAt) / 1000),
		});
		const say = (text: string): UpdateEvent => ({
			type: "text",
			text: `${text}\n`,
		});
		if (this.#isInstalling) {
			yield say("It’s already being installed.");
			yield end(false);
			return;
		}
		this.#isInstalling = true;
		const target = this.path() ?? join(this.folder, PROGRAM);
		const folder = dirname(target);
		const work = join(folder, `new-${randomUUID()}`);
		try {
			const { path: blender, isTooOld, version } = await aboutBlender();
			if (!blender) {
				throw new Error("Blender isn’t on this PC. Install it first.");
			}
			if (isTooOld) {
				throw new Error(
					`Blender ${version} is too old. It needs 4.2 or newer.`,
				);
			}
			yield say("Looking for the newest version on GitHub");
			const release = await latestRelease(REPO, this.request, signal);
			yield say(
				`Downloading rust-blender-mcp ${release.tag_name.replace(/^v/, "")}`,
			);
			const downloading = download(
				{
					repo: REPO,
					release,
					file: FILE,
					sums: "SHA256SUMS",
					request: this.request,
				},
				signal,
			);
			let part = await downloading.next();
			for (; !part.done; part = await downloading.next()) yield say(part.value);
			await mkdir(work, { recursive: true });
			const zip = join(work, "download.zip");
			await writeFile(zip, part.value);
			// Windows brings this along, and it can read a zip.
			const tar = join(
				process.env.SystemRoot ?? "C:/Windows",
				"System32/tar.exe",
			);
			const unpacked = await runs(tar, ["-xf", zip, "-C", work], signal);
			const fresh = [...new Bun.Glob(`**/${PROGRAM}`).scanSync(work)][0];
			if (!unpacked.isDone || !fresh) {
				throw new Error("The download couldn’t be unpacked.");
			}
			signal.throwIfAborted();
			await this.#swap(join(work, fresh), target);
			yield say(`It’s in ${folder}`);
			yield say("Adding its extension to Blender");
			const added = await runs(
				target,
				["install", "--blender", blender],
				signal,
			);
			if (added.text) yield say(added.text.replace(/^/gm, "  "));
			if (!added.isDone) {
				throw new Error(
					"Blender didn’t take the extension. Close Blender and try again.",
				);
			}
			yield say("If Blender is open, start it again.");
			yield end(true);
		} catch (error) {
			if (signal.aborted) return;
			yield say(error instanceof Error ? error.message : String(error));
			yield end(false);
		} finally {
			this.#isInstalling = false;
			await rm(work, { recursive: true, force: true }).catch(() => {});
		}
	}

	/** Windows doesn't let anyone replace a program that runs, but it can get another name. */
	async #swap(fresh: string, target: string) {
		const isThere = existsSync(target);
		const old = `${target}.${randomUUID()}.old.exe`;
		if (isThere) await rename(target, old);
		try {
			await rename(fresh, target);
		} catch (error) {
			if (isThere) await rename(old, target);
			throw error;
		}
		for (const name of readdirSync(dirname(target))) {
			if (!name.startsWith(PROGRAM) || !name.endsWith(".old.exe")) continue;
			await rm(join(dirname(target), name), { force: true }).catch(() => {});
		}
	}
}
