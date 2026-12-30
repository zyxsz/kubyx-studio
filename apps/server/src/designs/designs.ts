import { createHash, randomUUID } from "node:crypto";
import { existsSync, type FSWatcher, watch } from "node:fs";
import {
	cp,
	mkdir,
	readdir,
	readFile,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import {
	type ChangeDesignComment,
	type CommentDesign,
	commentStatuses,
	type DesignComment,
	type DesignKit,
	type DesignSummary,
	type DesignVariant,
	designDevices,
	type Project,
} from "@kubyx-studio/api/contract";
import { z } from "zod";
import { FOLDER } from "../shared/folders";
import { replaceFile } from "../shared/replace";
import { fromFile, toFile } from "../shared/sections";

// A Design is a folder in the Project: `design.luau` with what can be set, one file for each variant, and `design.json` with
// what the user decided and wrote. Agents write the Luau with their own file tools, so the files are all there is, and the
// app only watches them.

export const DESIGNS = `${FOLDER}/designs`;
export const KIT = `${FOLDER}/design-kit`;
/** A Design that shows every piece of the kit. It belongs to the kit's page and not to the list. */
export const PIECES = "kit-pieces";

const SLUG = /^[a-z0-9][a-z0-9-]{0,60}$/;

/** Comments only were done or not, before they had a status. */
const withStatus = (comment: unknown) => {
	if (typeof comment !== "object" || comment === null) return comment;
	const { isDone, ...rest } = comment as { isDone?: boolean };
	return { status: isDone ? "done" : "todo", ...rest };
};

const notes = z.object({
	chosen: z.string().nullable().default(null),
	comments: z
		.array(
			z.preprocess(
				withStatus,
				z.object({
					id: z.string(),
					at: z.number(),
					text: z.string(),
					variant: z.string().nullable(),
					device: z
						.string()
						.transform((name) =>
							name in designDevices
								? (name as keyof typeof designDevices)
								: "pc",
						),
					x: z.number(),
					y: z.number(),
					page: z.object({ id: z.string(), name: z.string() }).optional(),
					situation: z.string().optional(),
					element: z
						.object({
							name: z.string(),
							class: z.string(),
							path: z.string(),
							text: z.string().optional(),
							file: z.string().optional(),
							line: z.number().optional(),
							box: z
								.object({
									x: z.number(),
									y: z.number(),
									w: z.number(),
									h: z.number(),
								})
								.optional(),
							inside: z.array(z.string()),
						})
						.nullable(),
					state: z.record(
						z.string(),
						z.union([z.string(), z.number(), z.boolean()]),
					),
					status: z.enum(commentStatuses),
					threadId: z.string().optional(),
					note: z.string().optional(),
				}),
			),
		)
		.default([]),
});
type Notes = z.infer<typeof notes>;

const words = z.union([z.string(), z.number()]).transform(String);
const kitFacts = z.object({
	name: words.default(""),
	colors: z
		.array(z.object({ name: words, value: words, use: words.default("") }))
		.nullish()
		.transform((list) => list ?? []),
	fonts: z
		.array(
			z.object({
				family: words,
				weight: words.default("Regular"),
				use: words.default(""),
			}),
		)
		.nullish()
		.transform((list) => list ?? []),
	pieces: z
		.array(z.object({ name: words, path: words, use: words.default("") }))
		.nullish()
		.transform((list) => list ?? []),
});

/** Reads one of a Design's own words without running it. */
const wordOf = (source: string, key: string) =>
	(
		source.match(
			new RegExp(`\\b${key}\\s*=\\s*"((?:[^"\\\\\\n]|\\\\.)*)"`),
		)?.[1] ?? ""
	).replace(/\\(.)/g, "$1");

const readText = (path: string) => readFile(path, "utf8").catch(() => null);

/** Written beside it first, so nobody ever reads half a file. */
export async function writeWhole(path: string, content: string | Uint8Array) {
	await mkdir(dirname(path), { recursive: true });
	await writeFile(`${path}.tmp`, content);
	await replaceFile(`${path}.tmp`, path);
}

const nameOf = (file: string) => file.replace(/\.luau$/, "");
const titleOf = (id: string) => {
	const spaced = id.replaceAll("-", " ");
	return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

/** Every file below a folder, with "/". */
async function below(root: string): Promise<string[]> {
	const found = await readdir(root, {
		recursive: true,
		withFileTypes: true,
	}).catch(() => []);
	return found
		.filter((entry) => entry.isFile() && !entry.name.endsWith(".tmp"))
		.map((entry) =>
			join(entry.parentPath, entry.name)
				.slice(root.length + 1)
				.replaceAll("\\", "/"),
		)
		.sort();
}

type Watched = {
	watcher: FSWatcher;
	/** The game's files each Design used the last time it was open. */
	used: Map<string, Set<string>>;
	/** Scripts came or went, so the game's tree has to be read again. */
	isTreeOld: boolean;
};

/** What its files say. Which Threads worked on it, only the conversations know. */
export type FoundDesign = Omit<DesignSummary, "threads">;

/** The Designs and the design kit of every Project. */
export class Designs {
	/** Goes up with every change. */
	revision = 0;
	readonly #watched = new Map<string, Watched>();
	/** Changes of `design.json`, one after another, so none of them gets lost. */
	#line: Promise<unknown> = Promise.resolve();
	#timer: ReturnType<typeof setTimeout> | undefined;

	constructor(private readonly changed: () => void) {}

	close() {
		clearTimeout(this.#timer);
		for (const { watcher } of this.#watched.values()) watcher.close();
		this.#watched.clear();
	}

	forget(projectId: string) {
		this.#watched.get(projectId)?.watcher.close();
		this.#watched.delete(projectId);
	}

	/** Something about them is new. */
	tell() {
		if (this.#timer) return;
		this.#timer = setTimeout(() => {
			this.#timer = undefined;
			this.revision++;
			this.changed();
		}, 150);
	}

	/** Watches the Project from the first time somebody looks at its Designs. */
	#watch({ id, path }: Project): Watched {
		const known = this.#watched.get(id);
		if (known) return known;
		const watcher = watch(path, { recursive: true }, (kind, name) => {
			const file = name?.toString().replaceAll("\\", "/");
			if (!file || file.endsWith(".tmp")) return;
			if (file.startsWith(`${DESIGNS}/`) || file.startsWith(`${KIT}/`)) {
				return this.tell();
			}
			if (!/\.(luau?|project\.json)$/.test(file)) return;
			if (/(^|\/)(node_modules|\.git)\//.test(file)) return;
			if (kind === "rename") watched.isTreeOld = true;
			if ([...watched.used.values()].some((files) => files.has(file))) {
				this.tell();
			}
		});
		watcher.on("error", () => this.forget(id));
		const watched: Watched = { watcher, used: new Map(), isTreeOld: false };
		this.#watched.set(id, watched);
		return watched;
	}

	/** Whether the game got or lost scripts since the last time this was asked. */
	takeTreeOld(project: Project) {
		const watched = this.#watch(project);
		const { isTreeOld } = watched;
		watched.isTreeOld = false;
		return isTreeOld;
	}

	usedBy(project: Project, id: string) {
		const { used } = this.#watch(project);
		const files = used.get(id) ?? new Set<string>();
		used.set(id, files);
		return files;
	}

	allUsed(project: Project) {
		return this.#watch(project).used;
	}

	#folder({ path }: Project, id: string) {
		if (!SLUG.test(id)) throw new Error(`“${id}” isn’t the name of a Design.`);
		return join(path, DESIGNS, id);
	}

	async #variants(folder: string): Promise<DesignVariant[]> {
		const files = await readdir(join(folder, "variants")).catch(() => []);
		const found = await Promise.all(
			files
				.filter((file) => file.endsWith(".luau") && SLUG.test(nameOf(file)))
				.sort()
				.map(async (file) => {
					const source = (await readText(join(folder, "variants", file))) ?? "";
					const id = nameOf(file);
					return {
						id,
						title: wordOf(source, "title") || titleOf(id),
						about: wordOf(source, "about"),
					};
				}),
		);
		return found;
	}

	async #notes(project: Project, id: string): Promise<Notes> {
		const text = await readText(join(this.#folder(project, id), "design.json"));
		if (!text) return { chosen: null, comments: [] };
		try {
			return notes.parse(JSON.parse(text));
		} catch {
			throw new Error(
				`${DESIGNS}/${id}/design.json can’t be read. Someone has to repair it by hand.`,
			);
		}
	}

	#change(project: Project, id: string, change: (notes: Notes) => void) {
		const next = this.#line.then(() => this.#write(project, id, change));
		this.#line = next.catch(() => {});
		return next;
	}

	async #write(project: Project, id: string, change: (notes: Notes) => void) {
		const folder = this.#folder(project, id);
		if (!existsSync(folder)) throw new Error("This Design no longer exists.");
		const next = await this.#notes(project, id);
		change(next);
		await writeWhole(
			join(folder, "design.json"),
			`${JSON.stringify(next, null, "\t")}\n`,
		);
		this.tell();
	}

	/** Says whether a Design would look the same as before: its own files, the kit's, and the game's that it uses. */
	async #stamp(project: Project, id: string) {
		const folder = `${DESIGNS}/${id}`;
		const files = [
			...(await below(join(project.path, folder)))
				.filter((file) => file !== "design.json")
				.map((file) => `${folder}/${file}`),
			...(await below(join(project.path, KIT)))
				.filter((file) => file.endsWith(".luau") || file === "pictures.json")
				.map((file) => `${KIT}/${file}`),
			...this.usedBy(project, id),
		];
		const all = await Promise.all(
			files.map(async (file) => {
				const info = await stat(join(project.path, file)).catch(() => null);
				return { file, size: info?.size, at: info?.mtimeMs ?? 0 };
			}),
		);
		const sum = createHash("sha1");
		// Which of the game's files are known depends on whether it was open, and that changes nothing about it.
		for (const { file, size, at } of all) {
			if (file.startsWith(FOLDER) || at > this.#startedAt) {
				sum.update(`${file}:${size}:${at}|`);
			}
		}
		return {
			stamp: sum.digest("hex").slice(0, 16),
			updatedAt: Math.max(
				0,
				...all
					.filter(({ file }) => file.startsWith(folder))
					.map(({ at }) => at),
			),
		};
	}
	readonly #startedAt = Date.now();

	async find(project: Project, id: string): Promise<FoundDesign> {
		const folder = this.#folder(project, id);
		const source = await readText(join(folder, "design.luau"));
		if (source === null) {
			throw new Error(
				`There’s no Design “${id}”. ${DESIGNS}/${id}/design.luau is missing.`,
			);
		}
		const [variants, { chosen, comments }, stamp] = await Promise.all([
			this.#variants(folder),
			this.#notes(project, id).catch(
				(): Notes => ({ chosen: null, comments: [] }),
			),
			this.#stamp(project, id),
		]);
		return {
			id,
			title: wordOf(source, "title") || titleOf(id),
			about: wordOf(source, "about"),
			variants,
			chosen: variants.some((variant) => variant.id === chosen) ? chosen : null,
			openComments: comments.filter(({ status }) => status !== "done").length,
			...stamp,
		};
	}

	/** All of them, the ones changed last first. */
	async list(project: Project): Promise<FoundDesign[]> {
		this.#watch(project);
		const names = await readdir(join(project.path, DESIGNS)).catch(() => []);
		const found = await Promise.all(
			names
				.filter((name) => SLUG.test(name))
				.map((name) => this.find(project, name).catch(() => null)),
		);
		return found
			.filter((design) => design !== null)
			.sort((a, b) => b.updatedAt - a.updatedAt);
	}

	async comments(project: Project, id: string): Promise<DesignComment[]> {
		return (await this.#notes(project, id)).comments;
	}

	comment(
		project: Project,
		{ id: _, design, ...comment }: CommentDesign,
	): Promise<void> {
		return this.#change(project, design, ({ comments }) => {
			comments.push({
				id: randomUUID(),
				at: Date.now(),
				status: "todo",
				...comment,
			});
		});
	}

	changeComment(
		project: Project,
		{
			design,
			commentId,
			text,
			status,
			note,
			threadId,
		}: Omit<ChangeDesignComment, "id"> & {
			note?: string;
			/** The Thread whose agent does it. */
			threadId?: string;
		},
	) {
		return this.#change(project, design, ({ comments }) => {
			const comment = comments.find((one) => one.id === commentId);
			if (!comment) throw new Error("This comment no longer exists.");
			if (text !== undefined && text !== comment.text) {
				comment.text = text;
				// Whoever read the old words doesn't know the new ones.
				comment.status = "todo";
			}
			if (status !== undefined) comment.status = status;
			if (note !== undefined) comment.note = note;
			if (threadId) comment.threadId = threadId;
			else if (comment.status === "todo") {
				delete comment.threadId;
				delete comment.note;
			}
		});
	}

	/** They went to the agent of this Thread, or came back from it before it read them. */
	pass(
		project: Project,
		design: string,
		ids: string[],
		threadId: string,
		isSent: boolean,
	) {
		return this.#change(project, design, ({ comments }) => {
			for (const comment of comments) {
				if (!ids.includes(comment.id)) continue;
				if (isSent) comment.threadId = threadId;
				else if (comment.status === "todo") delete comment.threadId;
			}
		});
	}

	removeComment(project: Project, design: string, commentId: string) {
		return this.#change(project, design, (all) => {
			all.comments = all.comments.filter(({ id }) => id !== commentId);
		});
	}

	async choose(project: Project, id: string, variant: string | null) {
		const { variants } = await this.find(project, id);
		if (variant && !variants.some((one) => one.id === variant)) {
			throw new Error("This variant no longer exists.");
		}
		await this.#change(project, id, (all) => {
			all.chosen = variant;
		});
	}

	async delete(project: Project, id: string) {
		await rm(this.#folder(project, id), { recursive: true, force: true });
		await rm(join(project.path, KIT, "screens", `${id}.jpg`), { force: true });
		this.tell();
	}

	// The kit

	hasKit = ({ path }: Pick<Project, "path">) =>
		existsSync(join(path, KIT, "kit.md"));

	async kit(project: Project): Promise<DesignKit | null> {
		const text = await readText(join(project.path, KIT, "kit.md"));
		if (text === null) return null;
		const files = await readdir(join(project.path, KIT, "screens")).catch(
			() => [],
		);
		const screens = await Promise.all(
			files
				.filter((file) => file.endsWith(".jpg"))
				.map(async (file) => {
					const id = basename(file, ".jpg");
					const design = await this.find(project, id).catch(() => null);
					return { id, title: design?.title ?? titleOf(id) };
				}),
		);
		try {
			const { facts, text: rules } = fromFile(text.replaceAll("\r\n", "\n"));
			const kit = kitFacts.parse(facts ?? {});
			return {
				...kit,
				name: kit.name || project.name,
				rules: rules.trim(),
				screens,
				problem: null,
			};
		} catch (error) {
			return {
				name: project.name,
				colors: [],
				fonts: [],
				pieces: [],
				screens,
				rules: text,
				problem:
					error instanceof z.ZodError
						? `${KIT}/kit.md: ${error.issues[0]?.path.join(".")}: ${error.issues[0]?.message}`
						: `${KIT}/kit.md: ${error instanceof Error ? error.message : error}`,
			};
		}
	}

	async saveRules(project: Project, rules: string) {
		const path = join(project.path, KIT, "kit.md");
		const text = await readText(path);
		if (text === null) throw new Error("This Project has no design kit yet.");
		const { facts } = fromFile(text.replaceAll("\r\n", "\n"));
		await writeWhole(
			path,
			toFile((facts ?? {}) as Record<string, unknown>, rules),
		);
		this.tell();
	}

	/** Copies the rules and the pieces. Pictures of another game's screens stay there. */
	async importKit(project: Project, from: Project) {
		if (!this.hasKit(from)) throw new Error("That Project has no design kit.");
		if (this.hasKit(project)) {
			throw new Error("This Project already has a design kit.");
		}
		const source = join(from.path, KIT);
		await cp(source, join(project.path, KIT), {
			recursive: true,
			filter: (path) =>
				!/^(screens|stand-ins\.luau|pictures\.json)/.test(
					path.slice(source.length + 1).replaceAll("\\", "/"),
				),
		});
		this.tell();
	}

	/** Keeps a picture of a Design the user decided on, as a measure for the next ones. */
	async saveScreen(project: Project, id: string, picture: Uint8Array) {
		if (!this.hasKit(project)) return;
		await writeWhole(join(project.path, KIT, "screens", `${id}.jpg`), picture);
		this.tell();
	}

	async removeScreen(project: Project, id: string) {
		await rm(join(project.path, KIT, "screens", `${id}.jpg`), { force: true });
		this.tell();
	}

	screen(project: Project, id: string) {
		return readFile(join(project.path, KIT, "screens", `${id}.jpg`)).catch(
			() => null,
		);
	}
}
