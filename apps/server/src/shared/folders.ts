import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import {
	mkdir,
	readdir,
	readFile,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Project } from "@kubyx-studio/api/contract";
import type { Store } from "../store";
import { replaceFile } from "./replace";

// What belongs to a Project and not to one person is also kept as files in its folder, so everyone who gets the Project
// gets it too. The app works with its own copy, and keeps both the same. When a file was changed from outside, such as
// by git, the file counts.

export const FOLDER = ".kubyx-studio";

type Files = Map<string, Buffer>;

/** One kind of thing in the folder. Paths are inside it, with "/". */
export type Section = {
	owns(path: string): boolean;
	/** Whether the app's own copy is known already. Until then, nothing is compared. */
	isReady(project: Project): Promise<boolean>;
	/** Everything it has, as it should be on disk. */
	files(project: Project): Promise<Map<string, string | Buffer>>;
	/** A file is new or was changed from outside. Throws when it can't be read, and it's then left alone. */
	take(project: Project, path: string, content: Buffer): Promise<void>;
	/** A file was removed from outside. */
	drop(project: Project, path: string, onDisk: Set<string>): Promise<void>;
	/** After all changes from outside. */
	settle?(project: Project): Promise<void>;
};

const FIXED: Record<string, string> = {
	"README.md": `# Kubyx Studio

What everyone who works on this game shares: what the agents remember, the plans and issues, the places, the Designs of its interface with their design kit, the 3D models with what was said about them, and the workflows. Kubyx Studio reads and writes these files by itself. Commit them with the rest of the Project, so others get them too.

You can change the files by hand. The app takes that over within a few seconds. Conversations, settings and keys are never in here.
`,
	// Git on Windows would otherwise change every file.
	".gitattributes":
		"*.md text eol=lf\n*.json text eol=lf\n*.luau text eol=lf\npictures/* binary\n*.jpg binary\n*.webp binary\n*.glb binary\n*.wav binary\n*.mp3 binary\n*.ogg binary\n",
};

const isText = (path: string) => /\.(md|json)$/.test(path);
const hash = (content: Buffer) =>
	createHash("sha1").update(content).digest("hex");

/** Line ends say nothing about whether a file was changed. */
const plain = (path: string, content: Buffer) =>
	isText(path)
		? Buffer.from(content.toString("utf8").replaceAll("\r\n", "\n"))
		: content;

async function list(root: string, inside = ""): Promise<string[]> {
	const entries = await readdir(join(root, inside), {
		withFileTypes: true,
	}).catch(() => []);
	const found = await Promise.all(
		entries.map((entry) => {
			const path = inside ? `${inside}/${entry.name}` : entry.name;
			if (entry.isDirectory()) return list(root, path);
			return entry.isFile() && !entry.name.endsWith(".tmp") ? [path] : [];
		}),
	);
	return found.flat();
}

/** Written beside it first, so nobody ever reads half a file. */
async function write(root: string, path: string, content: Buffer) {
	const target = join(root, path);
	await mkdir(dirname(target), { recursive: true });
	await writeFile(`${target}.tmp`, content);
	await replaceFile(`${target}.tmp`, target);
}

const LOOK = 2500;
const SOON = 250;

type Watched = {
	project: Project;
	/** What the folder looked like, to notice changes without reading all of it. */
	seen: string;
	/** It looked different the last time. Git may still be writing. */
	isMoving: boolean;
	/** Files that can't be read, and why. The app's own copy is older than they are. */
	unreadable: Map<string, string>;
	timer?: ReturnType<typeof setTimeout>;
	work: Promise<void>;
};

export class ProjectFolders {
	readonly #watched = new Map<string, Watched>();
	readonly #clock: ReturnType<typeof setInterval>;

	constructor(
		private readonly store: Pick<Store, "value" | "saveValue">,
		private readonly sections: Section[],
		private readonly read: (path: string) => Promise<Buffer> = (path) =>
			readFile(path),
	) {
		this.#clock = setInterval(() => void this.#look(), LOOK);
		this.#clock.unref();
	}

	/** Keeps this Project's folder the same as the app's copy from now on. */
	open(project: Project) {
		const known = this.#watched.get(project.id);
		if (known) known.project = project;
		else {
			this.#watched.set(project.id, {
				project,
				seen: "",
				isMoving: false,
				unreadable: new Map(),
				work: Promise.resolve(),
			});
		}
		return this.sync(project.id);
	}

	/** Something changed in the app. */
	request(projectId: string) {
		const watched = this.#watched.get(projectId);
		if (!watched || watched.timer) return;
		watched.timer = setTimeout(() => void this.sync(projectId), SOON);
	}

	/**
	 * Takes in what was changed from outside right now, for an agent that just edited a file. Answers with the files that
	 * can't be read.
	 */
	async catchUp(projectId: string) {
		const watched = this.#watched.get(projectId);
		if (!watched) return [];
		await watched.work;
		const now = await this.#signature(watched.project);
		if (watched.isMoving || now !== watched.seen) await this.sync(projectId);
		return [...watched.unreadable].map(([path, problem]) => ({
			path,
			problem,
		}));
	}

	/** The files stay. Adding the Project again brings everything back. */
	forget(projectId: string) {
		clearTimeout(this.#watched.get(projectId)?.timer);
		this.#watched.delete(projectId);
	}

	async close() {
		clearInterval(this.#clock);
		await Promise.all(
			[...this.#watched].map(([id, { timer, work }]) =>
				timer ? this.sync(id) : work,
			),
		);
		this.#watched.clear();
	}

	sync(projectId: string): Promise<void> {
		const watched = this.#watched.get(projectId);
		if (!watched) return Promise.resolve();
		clearTimeout(watched.timer);
		watched.timer = undefined;
		watched.work = watched.work
			.then(() => this.#sync(watched))
			.catch((error) => {
				console.warn(
					`${FOLDER} of ${watched.project.name}: ${error instanceof Error ? error.message : error}`,
				);
			});
		return watched.work;
	}

	async #look() {
		for (const [id, watched] of this.#watched) {
			const now = await this.#signature(watched.project);
			if (now === watched.seen) {
				if (watched.isMoving) void this.sync(id);
				watched.isMoving = false;
				continue;
			}
			watched.seen = now;
			watched.isMoving = true;
		}
	}

	/**
	 * Only what's kept the same here. Designs, sounds and 3D models lie in this folder too, and look after themselves.
	 * Those can be gigabytes, so nothing here may read them.
	 */
	async #list(root: string) {
		return (await list(root)).filter(
			(path) =>
				path in FIXED || this.sections.some((section) => section.owns(path)),
		);
	}

	async #signature({ path }: Project) {
		const root = join(path, FOLDER);
		const all = await Promise.all(
			(await this.#list(root)).sort().map(async (file) => {
				const info = await stat(join(root, file)).catch(() => null);
				return `${file}:${info?.size}:${info?.mtimeMs}`;
			}),
		);
		return all.join("|");
	}

	async #sync(watched: Watched) {
		const { project } = watched;
		if (!existsSync(project.path)) return;
		const root = join(project.path, FOLDER);
		const key = `folder:${project.id}`;
		// Without the folder, everything is written again. Nobody meant to delete all of it.
		const saved = existsSync(root)
			? await this.store.value<Record<string, string>>(key)
			: undefined;
		const known = new Map(Object.entries(saved ?? {}));
		const disk: Files = new Map();
		const paths = await this.#list(root);
		for (const path of paths) {
			if (path in FIXED) continue;
			const content = await this.read(join(root, path)).catch(() => null);
			if (content) disk.set(path, plain(path, content));
		}
		for (const [path, text] of Object.entries(FIXED)) {
			if (!paths.includes(path)) await write(root, path, Buffer.from(text));
		}
		const unreadable = new Map<string, string>();
		for (const section of this.sections) {
			if (await section.isReady(project)) {
				const failed = await this.#syncSection(
					project,
					root,
					section,
					disk,
					known,
				);
				for (const [path, problem] of failed) unreadable.set(path, problem);
			}
		}
		watched.unreadable = unreadable;
		await this.store.saveValue(key, Object.fromEntries(known));
		watched.seen = await this.#signature(project);
		watched.isMoving = false;
	}

	async #syncSection(
		project: Project,
		root: string,
		section: Section,
		disk: Files,
		known: Map<string, string>,
	) {
		const own = [...disk].filter(([path]) => section.owns(path));
		const onDisk = new Set(own.map(([path]) => path));
		const gone = [...known.keys()].filter(
			(path) => section.owns(path) && !onDisk.has(path),
		);
		/** Such as with the marks git leaves when two people changed the same lines. Only a person can solve that. */
		const unreadable = new Map<string, string>();
		let isChanged = false;
		for (const [path, content] of own) {
			const now = hash(content);
			if (known.get(path) === now) continue;
			try {
				await section.take(project, path, content);
				known.set(path, now);
				isChanged = true;
			} catch (error) {
				const problem = error instanceof Error ? error.message : String(error);
				unreadable.set(path, problem);
				console.warn(`${path} can't be read: ${problem}`);
			}
		}
		// All of them at once was an accident, or a branch that never had them.
		const isLost = onDisk.size === 0 && gone.length > 1;
		for (const path of gone) {
			known.delete(path);
			if (isLost) continue;
			await section.drop(project, path, onDisk);
			isChanged = true;
		}
		if (isChanged) await section.settle?.(project);

		const wanted = await section.files(project);
		for (const [path, content] of wanted) {
			if (unreadable.has(path)) continue;
			const next = Buffer.from(content);
			const now = hash(next);
			const before = disk.get(path);
			if (!before || hash(before) !== now) await write(root, path, next);
			known.set(path, now);
		}
		for (const path of onDisk) {
			if (wanted.has(path) || unreadable.has(path)) continue;
			await rm(join(root, path), { force: true });
			known.delete(path);
		}
		return unreadable;
	}
}
