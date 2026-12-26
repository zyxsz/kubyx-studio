import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, statSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import type {
	FastshStatus,
	Provider,
	UpdateEvent,
} from "@kubyx-studio/api/contract";
import { providers } from "@kubyx-studio/api/contract";
import { findFastsh } from "./agents/described-shell";
import { hourly, isNewer } from "./roblox/versions";
import { download, latestRelease } from "./shared/github";

// fastsh runs the commands of agents without a new shell each time: https://github.com/QwinkleTee/fastsh
// The app only puts the program on this PC. It never runs fastsh's own setup, which changes the settings of every agent it
// finds, with rules and hooks. Agents inside the app get fastsh from the app instead.

const REPO = "QwinkleTee/fastsh";

const arm = [
	process.env.PROCESSOR_ARCHITEW6432,
	process.env.PROCESSOR_ARCHITECTURE,
].some((name) => /arm64/i.test(name ?? ""));
const PROGRAM = `fastsh-windows-${arm ? "arm64" : "x86_64"}.exe`;

const versionOf = (path: string) =>
	new Promise<string | null>((resolve) => {
		execFile(
			path,
			["--version"],
			{ windowsHide: true, timeout: 10_000 },
			(_, out) => resolve(out?.match(/\d+\.\d+\.\d+\S*/)?.[0] ?? null),
		);
	});

export class Fastsh {
	#known = { path: "", at: 0, version: null as string | null };
	#isInstalling = false;
	readonly #latest: () => Promise<string | null>;

	constructor(
		private readonly home = homedir(),
		private readonly folder = join(
			process.env.LOCALAPPDATA ?? homedir(),
			"fastsh",
		),
		private readonly request: typeof fetch = fetch,
	) {
		this.#latest = hourly(async () =>
			(await latestRelease(REPO, request)).tag_name.replace(/^v/, ""),
		);
	}

	/** Names the user has for it in an agent's own settings. */
	names(provider: Provider, folder = "") {
		return [...findFastsh(provider, folder, this.home).keys()];
	}

	/** Where it is on this PC. */
	path(): string | null {
		const configured = providers.flatMap((provider) =>
			[...findFastsh(provider, "", this.home).values()].flatMap(
				(launch) => launch?.command ?? [],
			),
		);
		const all = [
			...configured.filter((command) => isAbsolute(command)),
			join(this.folder, "fastsh.exe"),
			Bun.which("fastsh") ?? "",
		];
		return all.find((path) => path && existsSync(path)) ?? null;
	}

	async #version(path: string) {
		const at = statSync(path).mtimeMs;
		if (this.#known.path !== path || this.#known.at !== at) {
			this.#known = { path, at, version: await versionOf(path) };
		}
		return this.#known.version;
	}

	async status(
		isOn: (provider: Provider) => boolean,
	): Promise<Omit<FastshStatus, "hasProvider">> {
		const path = this.path();
		const [installed, latest] = await Promise.all([
			path ? this.#version(path) : null,
			this.#latest(),
		]);
		return {
			path,
			installed,
			latest,
			isOutdated: isNewer(latest, installed),
			// A package manager has to do it itself, or it would put its own version back.
			isManaged: path !== null && /[\\/](scoop|winget)[\\/]/i.test(path),
			isOn: { claude: isOn("claude"), codex: isOn("codex") },
			isConfigured: {
				claude: this.names("claude").length > 0,
				codex: this.names("codex").length > 0,
			},
		};
	}

	/** Puts the newest version on this PC, or in the place of an older one. Programs that run go on with the one they have. */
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
		const target = this.path() ?? join(this.folder, "fastsh.exe");
		const fresh = `${target}.${randomUUID()}.new.exe`;
		try {
			yield say("Looking for the newest version on GitHub");
			const release = await latestRelease(REPO, this.request, signal);
			yield say(`Downloading fastsh ${release.tag_name.replace(/^v/, "")}`);
			const downloading = download(
				{
					repo: REPO,
					release,
					file: PROGRAM,
					sums: "SHA256SUMS.txt",
					request: this.request,
				},
				signal,
			);
			let part = await downloading.next();
			for (; !part.done; part = await downloading.next()) yield say(part.value);
			const data = part.value;
			await mkdir(dirname(target), { recursive: true });
			await writeFile(fresh, data);
			const version = await versionOf(fresh);
			if (!version) {
				throw new Error(
					"The new version doesn’t start on this PC, so nothing was changed. Your antivirus may have stopped it.",
				);
			}
			signal.throwIfAborted();
			await this.#swap(fresh, target);
			yield say(`fastsh ${version} is in ${dirname(target)}`);
			yield end(true);
		} catch (error) {
			if (signal.aborted) return;
			yield say(error instanceof Error ? error.message : String(error));
			yield end(false);
		} finally {
			this.#isInstalling = false;
			await rm(fresh, { force: true }).catch(() => {});
		}
	}

	/** Windows doesn't let anyone replace a program that runs, but it can get another name. */
	async #swap(fresh: string, target: string) {
		const old = `${target}.${randomUUID()}.old.exe`;
		const isThere = existsSync(target);
		if (isThere) await rename(target, old);
		try {
			await rename(fresh, target);
		} catch (error) {
			if (isThere) await rename(old, target);
			throw error;
		}
		// Those that still run stay until the next time.
		for (const name of readdirSync(dirname(target))) {
			if (!name.endsWith(".old.exe")) continue;
			await rm(join(dirname(target), name), { force: true }).catch(() => {});
		}
	}
}
