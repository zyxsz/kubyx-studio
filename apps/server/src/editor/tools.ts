import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type {
	EditorSettings,
	EditorTool,
	EditorToolState,
} from "@kubyx-studio/api/editor";
import { editorTools } from "@kubyx-studio/api/editor";

// The programs behind the editor: language servers, formatters and linters. The Project's own ones come first, then
// what's on the PC, and what's missing is loaded once the user asks for it.

type About = Pick<EditorToolState, "name" | "about" | "cost" | "kind"> & {
	/** Files it's for. */
	files: RegExp;
} & (
		| {
				/** One program, from GitHub. */
				repo: string;
				program: string;
				asset: RegExp;
		  }
		| {
				/** Packages that run in the app's own Bun. */
				packages: string[];
				script: string;
				/** What's in the package is a program of its own already. */
				isProgram?: boolean;
				/** Its name when it's installed for the whole PC. */
				program?: string;
		  }
	);

const exe = process.platform === "win32" ? ".exe" : "";

// What they cost was measured in a game with 46,000 files, on 25 December 2026.
export const abouts: Record<EditorTool, About> = {
	"luau-lsp": {
		name: "Luau language server",
		about: "Roblox types, completion, errors, and where things are defined",
		cost: "About 550 MB in a large game, and 4 s to start",
		kind: "server",
		files: /\.luau?$/i,
		repo: "JohnnyMorganz/luau-lsp",
		program: "luau-lsp",
		asset: /win64\.zip$/,
	},
	stylua: {
		name: "StyLua",
		about: "Formats Luau, by the Project’s stylua.toml if there is one",
		cost: "Runs for a moment, less than 0.1 s",
		kind: "formatter",
		files: /\.luau?$/i,
		repo: "JohnnyMorganz/StyLua",
		program: "stylua",
		asset: /windows-x86_64\.zip$/,
	},
	selene: {
		name: "selene",
		about: "Finds mistakes in Luau, by the Project’s selene.toml",
		cost: "Runs for a moment, about 0.1 s",
		kind: "linter",
		files: /\.luau?$/i,
		repo: "Kampfkarren/selene",
		program: "selene",
		asset: /^selene-\d[\d.]*-windows\.zip$/,
	},
	typescript: {
		name: "TypeScript language server",
		about:
			"The fast one written in Go, for the Project’s own scripts and roblox-ts",
		cost: "About 260 MB, and 1 s to start",
		kind: "server",
		files: /\.([cm]?[jt]s|[jt]sx)$/i,
		// Since 7 it's written in Go and brings its own language server. An older `tsc` on the PC doesn't have one.
		packages: ["typescript@7"],
		script: `@typescript/typescript-${process.platform}-${process.arch}/lib/tsc${exe}`,
		isProgram: true,
	},
	json: {
		name: "JSON language server",
		about: "Knows what belongs into package.json, project files and more",
		cost: "About 30 MB, and starts right away",
		kind: "server",
		files: /\.jsonc?$/i,
		packages: ["vscode-langservers-extracted"],
		script: "vscode-langservers-extracted/bin/vscode-json-language-server",
		program: "vscode-json-language-server",
	},
	python: {
		name: "Python language server",
		about: "Pyright, for Blender scripts and tools",
		cost: "About 370 MB, and 4 s to start",
		kind: "server",
		files: /\.pyw?$/i,
		packages: ["pyright"],
		script: "pyright/langserver.index.js",
		program: "pyright-langserver",
	},
	ruff: {
		name: "Ruff",
		about: "Formats Python, and finds mistakes in it",
		cost: "Runs for a moment, less than 0.1 s",
		kind: "formatter",
		files: /\.pyw?$/i,
		repo: "astral-sh/ruff",
		program: "ruff",
		asset: /^ruff-x86_64-pc-windows-msvc\.zip$/,
	},
};

export type FoundTool = {
	/** What to start, before its own options. */
	command: string[];
	from: NonNullable<EditorToolState["from"]>;
	version: string | null;
	env?: Record<string, string>;
};

/** Rokit keeps every version apart. Its own small programs only start them, so the real one is used right away. */
export async function fromRokit(
	folder: string,
	{ repo, program }: { repo: string; program: string },
): Promise<FoundTool | null> {
	const text = await readFile(join(folder, "rokit.toml"), "utf8").catch(
		() => "",
	);
	const version = text.match(
		new RegExp(`"${repo.replace("/", "\\/")}@([^"]+)"`, "i"),
	)?.[1];
	if (!version) return null;
	const path = join(
		homedir(),
		".rokit",
		"tool-storage",
		...repo.toLowerCase().split("/"),
		version,
		`${program}${exe}`,
	);
	return existsSync(path)
		? { command: [path], from: "project", version }
		: null;
}

/** The app's own Bun, also once it's packed into one program. */
const asBun = { BUN_BE_BUN: "1" };

export class EditorTools {
	readonly #found = new Map<string, { at: number; tool: FoundTool | null }>();
	readonly #installing = new Map<EditorTool, Promise<void>>();

	constructor(private readonly folder: string) {}

	#own(id: EditorTool) {
		return join(this.folder, id);
	}

	async find(id: EditorTool, project: string): Promise<FoundTool | null> {
		const key = `${id}:${project}`;
		const known = this.#found.get(key);
		if (known && Date.now() - known.at < 60_000) return known.tool;
		const tool = await this.#look(id, project);
		this.#found.set(key, { at: Date.now(), tool });
		return tool;
	}

	async #look(id: EditorTool, project: string): Promise<FoundTool | null> {
		const about = abouts[id];
		if ("repo" in about) {
			const own = await fromRokit(project, about);
			if (own) return own;
		} else {
			const script = join(project, "node_modules", about.script);
			if (existsSync(script)) {
				return { ...run(script, about), from: "project", version: null };
			}
		}
		const saved = await readFile(join(this.#own(id), "version"), "utf8").catch(
			() => null,
		);
		if (saved !== null) {
			const loaded =
				"repo" in about
					? { command: [join(this.#own(id), `${about.program}${exe}`)] }
					: run(join(this.#own(id), "node_modules", about.script), about);
			return { ...loaded, from: "app", version: saved.trim() || null };
		}
		const path = about.program ? Bun.which(about.program) : null;
		// Rokit's starters only work in folders that ask for the tool.
		if (!path || /[\\/]\.(rokit|aftman|foreman)[\\/]/.test(path)) return null;
		return { command: [path], from: "pc", version: null };
	}

	/** Whether it's there, and the user didn't switch it off. */
	async use(id: EditorTool, project: string, settings: EditorSettings) {
		if (settings.tools[id] === false) return null;
		return await this.find(id, project);
	}

	async states(
		project: string,
		settings: EditorSettings,
	): Promise<EditorToolState[]> {
		return await Promise.all(
			editorTools.map(async (id) => {
				const { name, about, cost, kind } = abouts[id];
				const found = await this.find(id, project);
				return {
					id,
					name,
					about,
					cost,
					kind,
					from: found?.from ?? null,
					version: found?.version ?? null,
					isOn: found !== null && settings.tools[id] !== false,
				};
			}),
		);
	}

	install(id: EditorTool) {
		const running = this.#installing.get(id);
		if (running) return running;
		const next = this.#install(id).finally(() => {
			this.#installing.delete(id);
			this.#found.clear();
		});
		this.#installing.set(id, next);
		return next;
	}

	async #install(id: EditorTool) {
		const about = abouts[id];
		const fresh = `${this.#own(id)}.new`;
		await rm(fresh, { recursive: true, force: true });
		await mkdir(fresh, { recursive: true });
		const version =
			"repo" in about
				? await loadProgram(fresh, about)
				: await loadPackages(fresh, about);
		await writeFile(join(fresh, "version"), version);
		await rm(this.#own(id), { recursive: true, force: true });
		await rename(fresh, this.#own(id));
	}
}

const run = (script: string, { isProgram }: { isProgram?: boolean }) =>
	isProgram
		? { command: [script] }
		: { command: [process.execPath, script], env: asBun };

type Release = {
	tag_name: string;
	assets: { name: string; browser_download_url: string; digest?: string }[];
};

async function loadProgram(
	folder: string,
	{ repo, program, asset }: { repo: string; program: string; asset: RegExp },
) {
	const answer = await fetch(
		`https://api.github.com/repos/${repo}/releases/latest`,
		{ headers: { "User-Agent": "editor" } },
	);
	if (!answer.ok) throw new Error(`GitHub answered with ${answer.status}.`);
	const release = (await answer.json()) as Release;
	const file = release.assets.find(({ name }) => asset.test(name));
	if (!file) throw new Error("There’s no version of it for this PC.");
	const loaded = await fetch(file.browser_download_url);
	if (!loaded.ok) throw new Error(`GitHub answered with ${loaded.status}.`);
	const data = await loaded.arrayBuffer();
	const digest = `sha256:${new Bun.CryptoHasher("sha256").update(data).digest("hex")}`;
	if (file.digest && file.digest !== digest) {
		throw new Error("What was loaded isn’t what GitHub has. Try again.");
	}
	const zip = join(folder, "tool.zip");
	await writeFile(zip, new Uint8Array(data));
	// Windows' own one can open zip files. Another one may come first in the path.
	const tar =
		process.platform === "win32"
			? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe")
			: "unzip";
	const unpack = Bun.spawn(
		process.platform === "win32" ? [tar, "-xf", zip] : [tar, "-q", zip],
		{ cwd: folder, stdout: "ignore", stderr: "ignore", windowsHide: true },
	);
	await unpack.exited;
	await rm(zip, { force: true });
	const path = join(folder, `${program}${exe}`);
	if (!existsSync(path)) {
		// Some come in a folder of their own.
		const [found] = [
			...new Bun.Glob(`**/${program}${exe}`).scanSync({ cwd: folder }),
		];
		if (!found) throw new Error("The program wasn’t in what was loaded.");
		await rename(join(folder, found), path);
	}
	return release.tag_name.replace(/^v/, "");
}

async function loadPackages(
	folder: string,
	{ packages, script }: { packages: string[]; script: string },
) {
	await writeFile(join(folder, "package.json"), '{ "private": true }');
	const add = Bun.spawn(
		// None of them needs to run anything while it's installed.
		[process.execPath, "add", "--ignore-scripts", ...packages],
		{
			cwd: folder,
			env: { ...process.env, ...asBun },
			stdout: "ignore",
			stderr: "pipe",
			windowsHide: true,
		},
	);
	const problem = await new Response(add.stderr).text();
	const path = join(folder, "node_modules", script);
	if ((await add.exited) !== 0 || !existsSync(path)) {
		throw new Error(problem.trim().split("\n").at(-1) || "It didn’t load.");
	}
	const about = await readFile(
		join(
			folder,
			"node_modules",
			...script.split("/").slice(0, script.startsWith("@") ? 2 : 1),
			"package.json",
		),
		"utf8",
	);
	return String((JSON.parse(about) as { version?: string }).version ?? "");
}

const FRESH = 7 * 86_400_000;
const roblox = {
	"globalTypes.d.luau":
		"https://luau-lsp.pages.dev/type-definitions/globalTypes.PluginSecurity.d.luau",
	"api-docs.json": "https://luau-lsp.pages.dev/api-docs/en-us.json",
};

/** What Roblox adds to Luau. It changes every week, so it's loaded again now and then. */
export async function robloxTypes(folder: string) {
	await mkdir(folder, { recursive: true });
	const [types, docs] = await Promise.all(
		Object.entries(roblox).map(async ([name, url]) => {
			const path = join(folder, name);
			const age = await stat(path).then(
				({ mtimeMs }) => Date.now() - mtimeMs,
				() => Number.POSITIVE_INFINITY,
			);
			if (age < FRESH) return path;
			const load = async () => {
				const answer = await fetch(url);
				if (!answer.ok) throw new Error(`${answer.status}`);
				await writeFile(`${path}.new`, await answer.text());
				await rename(`${path}.new`, path);
			};
			// An older one is good enough to start with.
			if (age < Number.POSITIVE_INFINITY) void load().catch(() => {});
			else await load().catch(() => {});
			return existsSync(path) ? path : null;
		}),
	);
	return { types: types ?? null, docs: docs ?? null };
}

/** The closest folder above a file that has one of these, or the Project's own. */
export function folderWith(project: string, path: string, names: string[]) {
	const top = resolve(project);
	let folder = dirname(resolve(project, path));
	while (folder.startsWith(top)) {
		if (names.some((name) => existsSync(join(folder, name)))) return folder;
		const parent = dirname(folder);
		if (parent === folder) break;
		folder = parent;
	}
	return top;
}
