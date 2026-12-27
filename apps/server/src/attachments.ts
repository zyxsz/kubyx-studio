import { randomUUID } from "node:crypto";
import {
	copyFile,
	mkdir,
	readdir,
	readFile,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { basename, extname, join } from "node:path";
import type { Attachment, Upload } from "@kubyx-studio/api/contract";

const extensions: Record<Upload["type"], string> = {
	"image/png": "png",
	"image/jpeg": "jpg",
	"image/gif": "gif",
	"image/webp": "webp",
};

const MAX_LOOKED = 25_000_000;

/** Pictures the user added to messages, kept as files. */
export class Attachments {
	constructor(private readonly folder: string) {}

	async save(uploads: Upload[]): Promise<Attachment[]> {
		if (uploads.length > 0) await mkdir(this.folder, { recursive: true });
		return Promise.all(
			uploads.map(async ({ id, name, type, data }) => {
				await writeFile(
					join(this.folder, `${id}.${extensions[type]}`),
					Buffer.from(data, "base64"),
				);
				return { id, name };
			}),
		);
	}

	/** Pictures that a tool made, such as of the game. Returns their ids. */
	async keep(pictures: { mediaType: string; data: string }[]) {
		const uploads = pictures.flatMap(({ mediaType, data }, index) =>
			mediaType in extensions
				? {
						id: randomUUID(),
						name: `Picture ${index + 1}`,
						type: mediaType as Upload["type"],
						data,
					}
				: [],
		);
		return (await this.save(uploads)).map(({ id }) => id);
	}

	/** A copy of a picture on this PC, or null when it isn't one or is too large. */
	async keepFile(path: string): Promise<Attachment | null> {
		const ending = extname(path).slice(1).toLowerCase().replace("jpeg", "jpg");
		const type = Object.entries(extensions).find(
			([, one]) => one === ending,
		)?.[0];
		if (!type) return null;
		try {
			if ((await stat(path)).size > MAX_LOOKED) return null;
			const id = randomUUID();
			await mkdir(this.folder, { recursive: true });
			await copyFile(path, join(this.folder, `${id}.${ending}`));
			return { id, name: basename(path) };
		} catch {
			return null;
		}
	}

	/** A picture's file, to give it to others. */
	async file(id: string) {
		const names = await readdir(this.folder).catch(() => []);
		const name = names.find((file) => file.startsWith(`${id}.`));
		return name
			? { name, data: await readFile(join(this.folder, name)) }
			: null;
	}

	/** Keeps a picture that came with a Project, under its own name. */
	async put(name: string, data: Buffer) {
		if (!/^[\w-]+\.(png|jpg|gif|webp)$/.test(name)) {
			throw new Error(`${name} isn't a picture.`);
		}
		await mkdir(this.folder, { recursive: true });
		await writeFile(join(this.folder, name), data);
	}

	/** Where a picture is, or null when it's gone. */
	async pathOf(id: string) {
		const names = await readdir(this.folder).catch(() => []);
		const name = names.find((file) => file.startsWith(`${id}.`));
		return name ? join(this.folder, name) : null;
	}

	async find(id: string) {
		const names = await readdir(this.folder).catch(() => []);
		const name = names.find((file) => file.startsWith(`${id}.`));
		if (!name) return null;
		const type = Object.entries(extensions).find(([, extension]) =>
			name.endsWith(`.${extension}`),
		)?.[0];
		return type
			? { type, data: await readFile(join(this.folder, name)) }
			: null;
	}

	async remove(ids: string[]) {
		if (ids.length === 0) return;
		const names = await readdir(this.folder).catch(() => []);
		const gone = new Set(ids);
		for (const name of names) {
			if (!gone.has(name.replace(/\.\w+$/, ""))) continue;
			await rm(join(this.folder, name), { force: true });
		}
	}

	/** Ready for an agent. Pictures that are gone are left out. */
	async load(attachments: Attachment[]) {
		const loaded = await Promise.all(
			attachments.map(async ({ id, name }) => {
				const file = await this.find(id);
				return (
					file && {
						id,
						name,
						mediaType: file.type,
						data: file.data.toString("base64"),
					}
				);
			}),
		);
		return loaded.filter((image) => image !== null);
	}
}
