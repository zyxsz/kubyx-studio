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
import type {
	ModelGroup,
	Project,
	SaveModelGroup,
} from "@kubyx-studio/api/contract";
import { z } from "zod";
import { FOLDER } from "../shared/folders";
import { replaceFile } from "../shared/replace";
import { toSlug } from "./models";

// Groups of 3D models, which can lie in each other. Each is one small file beside the models, and a model says itself which one
// it's in, so moving one never touches another.

export const GROUPS = `${FOLDER}/model-groups`;
/** No group can be called this. */
const ORDER = "_order.json";
const FAVORITES = "_favorites.json";
const SLUG = /^[a-z0-9][a-z0-9-]{0,60}$/;
type Where = Pick<Project, "path">;

const saved = z.object({
	title: z.string(),
	about: z.string().default(""),
	parent: z.string().nullable().default(null),
	createdAt: z.number().default(0),
	updatedAt: z.number().default(0),
});
type Saved = z.infer<typeof saved>;

async function writeWhole(path: string, content: string | Uint8Array) {
	await mkdir(dirname(path), { recursive: true });
	await writeFile(`${path}.tmp`, content);
	await replaceFile(`${path}.tmp`, path);
}

/** From the outermost to this one. */
export function pathOf(groups: ModelGroup[], id: string | null): ModelGroup[] {
	const found: ModelGroup[] = [];
	for (let next = id; next; ) {
		const group = groups.find((one) => one.id === next);
		if (!group || found.includes(group)) break;
		found.unshift(group);
		next = group.parent;
	}
	return found;
}

/** "Pets / Rare". */
export const nameOf = (groups: ModelGroup[], id: string | null) =>
	pathOf(groups, id)
		.map(({ title }) => title)
		.join(" / ");

export class ModelGroups {
	/** One change after the other, because some look at all of them first. */
	#turn: Promise<unknown> = Promise.resolve();

	constructor(private readonly tell: () => void) {}

	#file({ path }: Where, id: string, ending: "json" | "webp") {
		if (!SLUG.test(id)) throw new Error("There’s no such group.");
		return join(path, GROUPS, `${id}.${ending}`);
	}

	picture = (project: Where, id: string) => this.#file(project, id, "webp");

	#next<Value>(work: () => Promise<Value>): Promise<Value> {
		const turn = this.#turn.then(work, work);
		this.#turn = turn;
		return turn;
	}

	async all(project: Where): Promise<ModelGroup[]> {
		const files = await readdir(join(project.path, GROUPS)).catch(() => []);
		const found = await Promise.all(
			files
				.filter((file) => file.endsWith(".json"))
				.map(async (file): Promise<ModelGroup | null> => {
					const id = file.replace(/\.json$/, "");
					if (!SLUG.test(id)) return null;
					const known = await this.#read(project, id).catch(() => null);
					if (!known) return null;
					const picture = await stat(this.picture(project, id)).catch(
						() => null,
					);
					const { createdAt: _, ...rest } = known;
					return {
						id,
						...rest,
						picture: picture && String(Math.round(picture.mtimeMs)),
					};
				}),
		);
		const groups = found
			.filter((group) => group !== null)
			.sort((a, b) => a.title.localeCompare(b.title));
		// One that lies in itself, or in one that's gone, would never be seen again.
		return groups.map((group) => {
			const top = pathOf(groups, group.id)[0];
			const isLost = top?.parent != null;
			return isLost ? { ...group, parent: null } : group;
		});
	}

	/** How the user sorted them. What isn't in it was never moved. */
	async order({ path }: Where): Promise<Record<string, string[]>> {
		const text = await readFile(join(path, GROUPS, ORDER), "utf8").catch(
			() => "{}",
		);
		try {
			return z.record(z.string(), z.array(z.string())).parse(JSON.parse(text));
		} catch {
			// Such as with the marks git leaves. Then they're sorted by themselves.
			return {};
		}
	}

	sort(project: Where, group: string | null, order: string[]) {
		return this.#next(async () => {
			const next = { ...(await this.order(project)), [group ?? ""]: order };
			await writeWhole(
				join(project.path, GROUPS, ORDER),
				`${JSON.stringify(next, null, "\t")}\n`,
			);
			this.tell();
		});
	}

	async favorites({ path }: Where): Promise<string[]> {
		const text = await readFile(join(path, GROUPS, FAVORITES), "utf8").catch(
			() => "[]",
		);
		try {
			return z.array(z.string()).parse(JSON.parse(text));
		} catch {
			return [];
		}
	}

	favor(project: Where, model: string, isOn: boolean) {
		return this.#next(async () => {
			const others = (await this.favorites(project)).filter(
				(id) => id !== model,
			);
			await writeWhole(
				join(project.path, GROUPS, FAVORITES),
				`${JSON.stringify(isOn ? [...others, model] : others, null, "\t")}\n`,
			);
			this.tell();
		});
	}

	async #read(project: Where, id: string): Promise<Saved> {
		const text = await readFile(this.#file(project, id, "json"), "utf8").catch(
			() => null,
		);
		if (text === null) throw new Error("This group no longer exists.");
		return saved.parse(JSON.parse(text));
	}

	#write(project: Where, id: string, group: Saved) {
		return writeWhole(
			this.#file(project, id, "json"),
			`${JSON.stringify(group, null, "\t")}\n`,
		);
	}

	/** A new group, or a change of one. Answers with its id. */
	save(
		project: Where,
		{ group: known, title, about, parent, picture }: Omit<SaveModelGroup, "id">,
	): Promise<string> {
		return this.#next(async () => {
			const now = Date.now();
			let id = known;
			if (!id) {
				if (!title) throw new Error("A group needs a name.");
				const base = toSlug(title);
				id = base;
				for (
					let count = 2;
					existsSync(this.#file(project, id, "json"));
					count++
				) {
					id = `${base}-${count}`;
				}
			}
			const before: Saved = known
				? await this.#read(project, known)
				: {
						title: "",
						about: "",
						parent: null,
						createdAt: now,
						updatedAt: now,
					};
			if (parent !== undefined) await this.#mayLieIn(project, known, parent);
			await this.#write(project, id, {
				...before,
				title: title ?? before.title,
				about: about ?? before.about,
				parent: parent === undefined ? before.parent : parent,
				updatedAt: now,
			});
			if (picture) {
				await writeWhole(
					this.picture(project, id),
					Buffer.from(picture, "base64"),
				);
			} else if (picture === null) {
				await rm(this.picture(project, id), { force: true });
			}
			this.tell();
			return id;
		});
	}

	async #mayLieIn(
		project: Where,
		id: string | undefined,
		parent: string | null,
	) {
		if (parent === null) return;
		const groups = await this.all(project);
		if (!groups.some((group) => group.id === parent)) {
			throw new Error("This group no longer exists.");
		}
		if (id && pathOf(groups, parent).some((group) => group.id === id)) {
			throw new Error("A group can’t be put into itself.");
		}
	}

	/** What was in it moves to where it was. Answers with that place. */
	delete(project: Where, id: string): Promise<string | null> {
		return this.#next(async () => {
			const groups = await this.all(project);
			const parent = groups.find((group) => group.id === id)?.parent ?? null;
			for (const child of groups.filter((group) => group.parent === id)) {
				await this.#write(project, child.id, {
					...(await this.#read(project, child.id)),
					parent,
				});
			}
			await rm(this.#file(project, id, "json"), { force: true });
			await rm(this.picture(project, id), { force: true });
			this.tell();
			return parent;
		});
	}

	/** The group at a path such as "Pets / Rare". What's missing on the way is made. */
	async at(project: Where, path: string): Promise<string | null> {
		let parent: string | null = null;
		for (const title of path
			.split("/")
			.map((part) => part.trim())
			.filter(Boolean)) {
			const groups: ModelGroup[] = await this.all(project);
			const known = groups.find(
				(group) =>
					group.parent === parent &&
					group.title.toLowerCase() === title.toLowerCase(),
			);
			parent = known?.id ?? (await this.save(project, { title, parent }));
		}
		return parent;
	}
}
