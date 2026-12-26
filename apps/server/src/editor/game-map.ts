import { existsSync } from "node:fs";
import {
	copyFile,
	mkdir,
	readdir,
	readFile,
	rename,
	rm,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { findRojo } from "../roblox/rojo";
import { fromRokit } from "./tools";

// Where each script sits in the game, and which types the Project's packages have. Without it, a language server knows
// Roblox, but not what `require(ReplicatedStorage.Shared.Pets)` gives back.

type Settings = Record<string, unknown>;

const isObject = (value: unknown): value is Settings =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** The second one wins, also deep inside. */
export function merge(first: Settings, second: Settings): Settings {
	const next = { ...first };
	for (const [key, value] of Object.entries(second)) {
		const before = next[key];
		next[key] =
			isObject(before) && isObject(value) ? merge(before, value) : value;
	}
	return next;
}

/** What the Project says to the same language server in VS Code: `"luau-lsp.completion.imports.enabled": true`. */
export async function fromVsCode(project: string, name: string) {
	const text = await readFile(
		join(project, ".vscode", "settings.json"),
		"utf8",
	).catch(() => "{}");
	let all: unknown;
	try {
		all = Bun.JSONC.parse(text);
	} catch {
		return {};
	}
	if (!isObject(all)) return {};
	let settings: Settings = {};
	for (const [key, value] of Object.entries(all)) {
		const [first, ...keys] = key.split(".");
		if (first !== name) continue;
		settings = merge(
			settings,
			keys.reduceRight<unknown>(
				(inner, part) => ({ [part]: inner }),
				value,
			) as Settings,
		);
	}
	return settings;
}

const has = (path: string) => existsSync(path);

/** The Rojo project that builds the whole game. */
async function rojoFileOf(project: string, wanted: unknown) {
	const names = [
		...(typeof wanted === "string" ? [wanted] : []),
		"default.project.json",
	];
	const known = names.find((name) => has(join(project, name)));
	if (known) return known;
	const files = await readdir(project).catch(() => []);
	return files.find((name) => name.endsWith(".project.json")) ?? null;
}

async function run(command: string[], cwd: string) {
	const started = Bun.spawn(command, {
		cwd,
		stdout: "ignore",
		stderr: "ignore",
		windowsHide: true,
		// A broken Project shouldn't keep it going forever.
		timeout: 60_000,
	});
	return (await started.exited) === 0;
}

const packageFolders = ["Packages", "ServerPackages", "DevPackages"];
/** How Wally leaves a package: it passes on what it does, but none of its types. */
const isBare = (text: string) =>
	/^\s*return require\(/.test(text) && !text.includes("export type");
/** Packages that were looked at already, with what was in them. Some don't have any types. */
const looked = new Map<string, string>();

/** After `wally install`, packages have no types until `wally-package-types` ran. It's the Project's own tool. */
async function addPackageTypes(project: string, map: string) {
	const tool = await fromRokit(project, {
		repo: "JohnnyMorganz/wally-package-types",
		program: "wally-package-types",
	});
	if (!tool) return false;
	let isChanged = false;
	for (const name of packageFolders) {
		const folder = join(project, name);
		const files = (await readdir(folder).catch(() => [])).filter((file) =>
			/\.luau?$/.test(file),
		);
		const texts = await Promise.all(
			files.map((file) => readFile(join(folder, file), "utf8")),
		);
		const now = texts.join("\0");
		if (!texts.some(isBare) || looked.get(folder) === now) continue;
		looked.set(folder, now);
		if (await run([...tool.command, "-s", map, folder], project)) {
			isChanged = true;
		}
	}
	return isChanged;
}

/** The app's own map of the game. It's kept outside of the Project, so nothing in there changes. */
export class GameMap {
	readonly file: string;
	#making: Promise<void> | null = null;
	#isOld = false;

	constructor(
		private readonly project: string,
		folder: string,
		id: string,
		private readonly rojoFile: unknown,
		private readonly onChange: () => void,
	) {
		this.file = join(folder, `${id}.json`);
	}

	/** Begins with the one from last time, or the Project's own when there's none yet. */
	async start() {
		await mkdir(dirname(this.file), { recursive: true });
		if (!has(this.file)) {
			await copyFile(join(this.project, "sourcemap.json"), this.file).catch(
				() => {},
			);
		}
		void this.make();
	}

	/** Makes it again. Asking while it's being made means once more after that. */
	make(): Promise<void> {
		if (this.#making) {
			this.#isOld = true;
			return this.#making;
		}
		this.#making = this.#make()
			.catch(() => {})
			.then(() => {
				this.#making = null;
				if (!this.#isOld) return;
				this.#isOld = false;
				return this.make();
			});
		return this.#making;
	}

	async #make() {
		const rojo = findRojo(this.project);
		const from = await rojoFileOf(this.project, this.rojoFile);
		if (!rojo || !from) return;
		const fresh = this.file.replace(/\.json$/, ".new.json");
		const isMade = await run(
			[rojo, "sourcemap", from, "--include-non-scripts", "--output", fresh],
			this.project,
		);
		// While something in the Project is broken, the last good one stays.
		if (!isMade) {
			await rm(fresh, { force: true });
			return;
		}
		await addPackageTypes(this.project, fresh);
		await rename(fresh, this.file);
		this.onChange();
	}
}
