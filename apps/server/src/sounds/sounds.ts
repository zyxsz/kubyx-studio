import { existsSync } from "node:fs";
import {
	mkdir,
	readdir,
	readFile,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { dirname, extname, join } from "node:path";
import {
	type Project,
	type Sound,
	soundKinds,
	soundMakers,
} from "@kubyx-studio/api/contract";
import { z } from "zod";
import { toSlug } from "../models/models";
import { FOLDER } from "../shared/folders";
import { replaceFile } from "../shared/replace";

// A Sound is a folder in the Project: `sound.json` with what's known about it, and one recording for each variant.

export const SOUNDS = `${FOLDER}/sounds`;
const SLUG = /^[a-z0-9][a-z0-9-]{0,60}$/;

export const audioTypes: Record<string, string> = {
	".wav": "audio/wav",
	".mp3": "audio/mpeg",
	".ogg": "audio/ogg",
	".flac": "audio/flac",
};
export const isSoundFile = (path: string) =>
	extname(path).toLowerCase() in audioTypes;

const variant = z.object({
	id: z.string().regex(SLUG),
	title: z.string(),
	about: z.string().default(""),
	by: z.enum([...soundMakers, "file"]),
	prompt: z.string().default(""),
	loops: z.boolean().default(false),
	madeAt: z.number(),
	/** Only the name. It's always beside this file. */
	file: z.string().regex(/^[a-z0-9-]+\.(wav|mp3|ogg|flac)$/),
	isPick: z.boolean().default(false),
	asset: z.string().nullable().default(null),
	seconds: z.number(),
	start: z.number(),
	hit: z.number(),
	peak: z.number(),
	level: z.number(),
	bars: z.array(z.number()),
});
export type SavedSoundVariant = z.infer<typeof variant>;

const sound = z.object({
	title: z.string(),
	about: z.string().default(""),
	kind: z.enum(soundKinds),
	createdAt: z.number(),
	updatedAt: z.number(),
	threadId: z.string().nullable().default(null),
	variants: z.array(variant).default([]),
	chosen: z.string().nullable().default(null),
	ask: z
		.object({
			id: z.string(),
			threadId: z.string(),
			/** The user decided about this one, and others of the same question are still open. */
			isAnswered: z.boolean().default(false),
		})
		.nullable()
		.default(null),
});
export type SavedSound = z.infer<typeof sound>;

async function writeWhole(path: string, content: string | Uint8Array) {
	await mkdir(dirname(path), { recursive: true });
	await writeFile(`${path}.tmp`, content);
	await replaceFile(`${path}.tmp`, path);
}

/** The Sounds of every Project. */
export class SoundStore {
	/** Goes up with every change. */
	revision = 0;
	readonly #turns = new Map<string, Promise<unknown>>();

	constructor(private readonly changed: () => void) {}

	tell() {
		this.revision++;
		this.changed();
	}

	folder({ path }: Pick<Project, "path">, id: string) {
		if (!SLUG.test(id)) throw new Error(`“${id}” isn’t the name of a Sound.`);
		return join(path, SOUNDS, id);
	}

	/** The recording of a variant. */
	file(
		project: Pick<Project, "path">,
		id: string,
		{ file }: Pick<SavedSoundVariant, "file">,
	) {
		return join(this.folder(project, id), file);
	}

	async get(project: Pick<Project, "path">, id: string): Promise<SavedSound> {
		const path = join(this.folder(project, id), "sound.json");
		const text = await readFile(path, "utf8").catch(() => null);
		if (text === null) {
			throw new Error(`There’s no Sound “${id}”. Look at sound_list.`);
		}
		try {
			return sound.parse(JSON.parse(text));
		} catch {
			throw new Error(
				`${SOUNDS}/${id}/sound.json can’t be read. Someone has to repair it by hand.`,
			);
		}
	}

	/** One change after the other for each Sound, so none gets lost. */
	#inTurn<Result>(folder: string, work: () => Promise<Result>) {
		const turn = (this.#turns.get(folder) ?? Promise.resolve()).then(
			work,
			work,
		);
		this.#turns.set(folder, turn);
		return turn;
	}

	change(
		project: Pick<Project, "path">,
		id: string,
		change: (sound: SavedSound) => void,
	): Promise<SavedSound> {
		const folder = this.folder(project, id);
		return this.#inTurn(folder, async () => {
			const next = await this.get(project, id);
			change(next);
			await this.#write(folder, next);
			return next;
		});
	}

	async #write(folder: string, next: SavedSound) {
		await writeWhole(
			join(folder, "sound.json"),
			`${JSON.stringify(next, null, "\t")}\n`,
		);
		this.tell();
	}

	/** A new one, without variants yet. */
	async start(
		project: Pick<Project, "path">,
		about: Pick<SavedSound, "title" | "about" | "kind" | "threadId">,
	) {
		const base = toSlug(about.title);
		let id = base;
		for (let count = 2; existsSync(this.folder(project, id)); count++) {
			id = `${base}-${count}`;
		}
		const now = Date.now();
		// The folder is made first, so two of the same name never get the same one.
		await mkdir(this.folder(project, id), { recursive: true });
		await this.#write(this.folder(project, id), {
			...about,
			createdAt: now,
			updatedAt: now,
			variants: [],
			chosen: null,
			ask: null,
		});
		return id;
	}

	async addVariant(
		project: Pick<Project, "path">,
		id: string,
		{
			data,
			ending,
			...about
		}: Omit<SavedSoundVariant, "id" | "file" | "madeAt" | "asset"> & {
			data: Uint8Array;
			ending: string;
		},
	) {
		const folder = this.folder(project, id);
		return this.#inTurn(folder, async () => {
			const next = await this.get(project, id);
			const taken = new Set(next.variants.map((one) => one.id));
			const base = toSlug(about.title);
			let own = base;
			for (let count = 2; taken.has(own); count++) own = `${base}-${count}`;
			const file = `${own}.${ending}`;
			await writeWhole(join(folder, file), data);
			const now = Date.now();
			next.variants.push({ ...about, id: own, file, madeAt: now, asset: null });
			next.updatedAt = now;
			await this.#write(folder, next);
			return own;
		});
	}

	async all(
		project: Pick<Project, "path">,
	): Promise<{ id: string; sound: SavedSound }[]> {
		const names = await readdir(join(project.path, SOUNDS)).catch(() => []);
		const found = await Promise.all(
			names
				.filter((name) => SLUG.test(name))
				.map(async (id) => {
					const sound = await this.get(project, id).catch(() => null);
					return sound && { id, sound };
				}),
		);
		return found
			.filter((one) => one !== null)
			.sort((a, b) => b.sound.updatedAt - a.sound.updatedAt);
	}

	async summary(
		project: Pick<Project, "path">,
		id: string,
		{ createdAt: _, ask, ...saved }: SavedSound,
	): Promise<Sound> {
		const stamps = await Promise.all(
			saved.variants.map((one) =>
				stat(this.file(project, id, one)).catch(() => null),
			),
		);
		return {
			id,
			...saved,
			ask:
				ask && !ask.isAnswered ? { id: ask.id, threadId: ask.threadId } : null,
			variants: saved.variants.flatMap((one, index) => {
				const info = stamps[index];
				return info ? [{ ...one, stamp: `${Math.round(info.mtimeMs)}` }] : [];
			}),
		};
	}

	async delete(project: Pick<Project, "path">, id: string) {
		await rm(this.folder(project, id), { recursive: true, force: true });
		this.tell();
	}
}
