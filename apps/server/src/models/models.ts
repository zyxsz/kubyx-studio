import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import {
	mkdir,
	readdir,
	readFile,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import {
	type ChangeModelComment,
	type CommentModel,
	type ModelComment,
	type ModelReview,
	type ModelSummary,
	modelKinds,
	modelWays,
	type Project,
} from "@kubyx-studio/api/contract";
import { z } from "zod";
import { FOLDER } from "../shared/folders";
import { replaceFile } from "../shared/replace";
import { wayOfFile } from "./way";

// A 3D model is a folder in the Project: `model.json` with what's known about it, one GLB for each variant, and the pictures of
// comments. The Blender files stay wherever the agent keeps them.

export const MODELS = `${FOLDER}/models`;
const SLUG = /^[a-z0-9][a-z0-9-]{0,60}$/;

const clip = z.object({
	/** As in Blender. */
	name: z.string(),
	title: z.string(),
	about: z.string().default(""),
	loops: z.boolean().default(false),
	speed: z.number().nullable().default(null),
	paces: z
		.array(
			z.object({
				title: z.string(),
				speed: z.number(),
				rate: z.number(),
				size: z.string().nullable().default(null),
			}),
		)
		.default([]),
	seconds: z.number(),
	fps: z.number(),
	/** The number of its first frame. */
	start: z.number(),
	stamp: z.string(),
	/** The stamp it had when the user said it's good. */
	approved: z.string().nullable().default(null),
});
export type SavedClip = z.infer<typeof clip>;

const variant = z.object({
	id: z.string(),
	title: z.string(),
	about: z.string().default(""),
	clips: z.array(clip).default([]),
	facts: z.object({
		triangles: z.number(),
		parts: z.number(),
		materials: z.number(),
		bones: z.number(),
		effects: z.number(),
		bytes: z.number(),
		/** Across, deep and up, in studs. */
		size: z.tuple([z.number(), z.number(), z.number()]).nullable(),
	}),
	/** What Roblox or the app can't do with it. */
	problems: z.array(z.string()).default([]),
	isApproved: z.boolean().default(false),
	madeAt: z.number(),
	/** Where it was made. */
	source: z.string().default(""),
});
export type SavedVariant = z.infer<typeof variant>;

const comment = z.object({
	id: z.string(),
	at: z.number(),
	text: z.string(),
	variant: z.string(),
	clip: z.string().nullable().default(null),
	frame: z.number().nullable().default(null),
	pace: z
		.object({
			title: z.string().nullable(),
			speed: z.number(),
			rate: z.number(),
		})
		.nullable()
		.default(null),
	size: z.string().nullable().default(null),
	point: z.tuple([z.number(), z.number(), z.number()]).nullable(),
	part: z.string().nullable().default(null),
	bone: z.string().nullable().default(null),
	camera: z.object({
		position: z.tuple([z.number(), z.number(), z.number()]),
		target: z.tuple([z.number(), z.number(), z.number()]),
		fov: z.number().optional(),
		aspect: z.number().optional(),
	}),
	picture: z.boolean().default(false),
	/** The agent got it. */
	isSent: z.boolean().default(false),
	isDone: z.boolean().default(false),
	note: z.string().optional(),
});

const review = z.object({
	id: z.string(),
	at: z.number(),
	threadId: z.string(),
	ask: z.string(),
	variant: z.string().nullable(),
	clips: z.array(z.string()),
	/** The part of a clip it's about. */
	focus: z
		.object({ clip: z.string(), from: z.number(), to: z.number() })
		.nullable()
		.default(null),
});

const model = z.object({
	title: z.string(),
	about: z.string().default(""),
	kind: z.enum(modelKinds),
	/** Only when it differs from what the Project chose. */
	way: z.enum(modelWays).nullable().default(null),
	group: z.string().nullable().default(null),
	/** The folder of the Project where its movements went as Luau. */
	scripts: z.string().nullable().default(null),
	createdAt: z.number(),
	updatedAt: z.number(),
	status: z.enum(["working", "exporting", "ready"]).default("ready"),
	/** What the agent works on, with the newest last. */
	steps: z.array(z.object({ at: z.number(), text: z.string() })).default([]),
	share: z.number().default(0),
	threadId: z.string().nullable().default(null),
	variants: z.array(variant).default([]),
	/** How large the game shows it. */
	sizes: z
		.array(z.object({ title: z.string(), scale: z.number() }))
		.default([]),
	chosen: z.string().nullable().default(null),
	comments: z.array(comment).default([]),
	review: review.nullable().default(null),
	/** The Sounds of its animations. */
	cues: z
		.array(
			z.object({
				id: z.string(),
				sound: z.string(),
				clip: z.string(),
				at: z.number(),
				volume: z.number().default(1),
				rate: z.number().default(1),
			}),
		)
		.default([]),
});
export type SavedModel = z.infer<typeof model>;

export const toSlug = (title: string) =>
	title
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 50) || "model";

async function writeWhole(path: string, content: string | Uint8Array) {
	await mkdir(dirname(path), { recursive: true });
	await writeFile(`${path}.tmp`, content);
	await replaceFile(`${path}.tmp`, path);
}

/** The 3D models of every Project. */
export class Models {
	/** Goes up with every change. */
	revision = 0;
	/** One change after the other for each model, so none gets lost. */
	readonly #turns = new Map<string, Promise<unknown>>();
	#timer: ReturnType<typeof setTimeout> | undefined;

	constructor(private readonly changed: () => void) {}

	close() {
		clearTimeout(this.#timer);
	}

	tell() {
		if (this.#timer) return;
		this.#timer = setTimeout(() => {
			this.#timer = undefined;
			this.revision++;
			this.changed();
		}, 80);
	}

	folder({ path }: Pick<Project, "path">, id: string) {
		if (!SLUG.test(id))
			throw new Error(`“${id}” isn’t the name of a 3D model.`);
		return join(path, MODELS, id);
	}

	file(project: Pick<Project, "path">, id: string, variantId: string) {
		if (!SLUG.test(variantId)) throw new Error("There’s no such variant.");
		return join(this.folder(project, id), `${variantId}.glb`);
	}

	picture(project: Pick<Project, "path">, id: string, commentId: string) {
		if (!/^[\w-]+$/.test(commentId))
			throw new Error("There’s no such picture.");
		return join(this.folder(project, id), "pictures", `${commentId}.webp`);
	}

	async get(project: Pick<Project, "path">, id: string): Promise<SavedModel> {
		const path = join(this.folder(project, id), "model.json");
		const text = await readFile(path, "utf8").catch(() => null);
		if (text === null) throw new Error(`There’s no 3D model “${id}”.`);
		try {
			return model.parse(JSON.parse(text));
		} catch {
			throw new Error(
				`${MODELS}/${id}/model.json can’t be read. Someone has to repair it by hand.`,
			);
		}
	}

	async change(
		project: Pick<Project, "path">,
		id: string,
		change: (model: SavedModel) => void,
	) {
		const folder = this.folder(project, id);
		const work = async () => {
			const next = await this.get(project, id);
			change(next);
			await writeWhole(
				join(folder, "model.json"),
				`${JSON.stringify(next, null, "\t")}\n`,
			);
			this.tell();
			return next;
		};
		const turn = (this.#turns.get(folder) ?? Promise.resolve()).then(
			work,
			work,
		);
		this.#turns.set(folder, turn);
		return turn;
	}

	/** A new model, or another round of one that's there. Answers with its name. */
	async start(
		project: Project,
		{
			id: wanted,
			title,
			about,
			kind,
			way,
			group,
			threadId,
		}: Pick<SavedModel, "title" | "about" | "kind"> & {
			/** Left out, it stays as it is. */
			way?: SavedModel["way"];
			id?: string;
			/** Left out, it stays where it is. */
			group?: string | null;
			threadId: string;
		},
	) {
		const now = Date.now();
		if (wanted) {
			await this.change(project, wanted, (model) => {
				Object.assign(model, { title, kind, threadId, updatedAt: now });
				if (about) model.about = about;
				if (group !== undefined) model.group = group;
				if (way !== undefined) model.way = way;
				model.status = "working";
				model.share = 0;
				model.steps = [];
			});
			return wanted;
		}
		const base = toSlug(title);
		let id = base;
		for (let count = 2; existsSync(this.folder(project, id)); count++) {
			id = `${base}-${count}`;
		}
		const fresh: SavedModel = {
			title,
			about,
			kind,
			way: way ?? null,
			group: group ?? null,
			scripts: null,
			createdAt: now,
			updatedAt: now,
			status: "working",
			steps: [],
			share: 0,
			threadId,
			variants: [],
			sizes: [],
			chosen: null,
			comments: [],
			review: null,
			cues: [],
		};
		await writeWhole(
			join(this.folder(project, id), "model.json"),
			`${JSON.stringify(fresh, null, "\t")}\n`,
		);
		this.tell();
		return id;
	}

	async all(
		project: Pick<Project, "path">,
	): Promise<{ id: string; model: SavedModel }[]> {
		const names = await readdir(join(project.path, MODELS)).catch(() => []);
		const found = await Promise.all(
			names
				.filter((name) => SLUG.test(name))
				.map(async (id) => {
					const model = await this.get(project, id).catch(() => null);
					return model && { id, model };
				}),
		);
		return found
			.filter((one) => one !== null)
			.sort((a, b) => b.model.updatedAt - a.model.updatedAt);
	}

	/** What lies in its folder that the app didn't put there, such as the script that makes it. */
	async #ownFiles(
		project: Pick<Project, "path">,
		id: string,
		variants: SavedVariant[],
	) {
		const made = new Set([
			"model.json",
			...variants.map(({ id }) => `${id}.glb`),
		]);
		const found = await readdir(this.folder(project, id), {
			recursive: true,
			withFileTypes: true,
		}).catch(() => []);
		const root = this.folder(project, id);
		return found
			.filter((one) => one.isFile() && !one.name.endsWith(".tmp"))
			.map(({ parentPath, name }) =>
				relative(root, join(parentPath, name)).replaceAll("\\", "/"),
			)
			.filter((path) => !made.has(path) && !path.startsWith("pictures/"))
			.sort();
	}

	async summary(
		project: Pick<Project, "path">,
		id: string,
		model: SavedModel,
	): Promise<
		Omit<ModelSummary, "isWorking" | "draft" | "exporting" | "thumb">
	> {
		const {
			comments,
			variants,
			createdAt: _,
			way: __,
			scripts: ___,
			...rest
		} = model;
		const stamps = await Promise.all(
			variants.map(async (one) => {
				const info = await stat(this.file(project, id, one.id)).catch(
					() => null,
				);
				return info && `${info.size.toString(36)}${Math.round(info.mtimeMs)}`;
			}),
		);
		return {
			id,
			...rest,
			variants: variants.flatMap((one, index) => {
				const stamp = stamps[index];
				if (!stamp) return [];
				const { source, ...known } = one;
				return {
					...known,
					way: wayOfFile(source),
					stamp,
					clips: one.clips.map(({ approved, stamp, ...clip }) => ({
						...clip,
						isApproved: approved === stamp,
					})),
				};
			}),
			openComments: comments.filter(({ isDone }) => !isDone).length,
			ownFiles: await this.#ownFiles(project, id, variants),
		};
	}

	async comments(
		project: Pick<Project, "path">,
		id: string,
	): Promise<ModelComment[]> {
		return (await this.get(project, id)).comments;
	}

	async comment(
		project: Pick<Project, "path">,
		{ id: _, model, picture, ...rest }: CommentModel,
	) {
		const id = randomUUID();
		if (picture) {
			await writeWhole(
				this.picture(project, model, id),
				Buffer.from(picture, "base64"),
			);
		}
		await this.change(project, model, ({ comments }) => {
			comments.push({
				id,
				at: Date.now(),
				isDone: false,
				isSent: false,
				picture: Boolean(picture),
				...rest,
			});
		});
		return { id };
	}

	async changeComment(
		project: Pick<Project, "path">,
		{
			model,
			commentId,
			text,
			isDone,
			note,
		}: Omit<ChangeModelComment, "id"> & { note?: string },
	) {
		await this.change(project, model, ({ comments }) => {
			const comment = comments.find(({ id }) => id === commentId);
			if (!comment) throw new Error("This comment no longer exists.");
			if (text !== undefined) comment.text = text;
			if (isDone !== undefined) comment.isDone = isDone;
			if (note !== undefined) comment.note = note;
		});
	}

	async removeComment(
		project: Pick<Project, "path">,
		id: string,
		commentId: string,
	) {
		await this.change(project, id, (model) => {
			model.comments = model.comments.filter(({ id }) => id !== commentId);
		});
		await rm(this.picture(project, id, commentId), { force: true });
	}

	async choose(
		project: Pick<Project, "path">,
		id: string,
		variantId: string | null,
	) {
		await this.change(project, id, (model) => {
			if (variantId && !model.variants.some(({ id }) => id === variantId)) {
				throw new Error("This variant no longer exists.");
			}
			model.chosen = variantId;
		});
	}

	async askReview(
		project: Pick<Project, "path">,
		id: string,
		review: Omit<ModelReview, "id" | "at">,
	) {
		await this.change(project, id, (model) => {
			model.review = { id: randomUUID(), at: Date.now(), ...review };
		});
	}

	async delete(project: Pick<Project, "path">, id: string) {
		await rm(this.folder(project, id), { recursive: true, force: true });
		this.tell();
	}
}
