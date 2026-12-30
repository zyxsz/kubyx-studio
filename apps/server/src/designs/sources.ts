import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import type { Project } from "@kubyx-studio/api/contract";
import apiTable from "@kubyx-studio/design/luau/api.luau" with { type: "text" };
import designLuau from "@kubyx-studio/design/luau/design.luau" with {
	type: "text",
};
import inputLuau from "@kubyx-studio/design/luau/input.luau" with {
	type: "text",
};
import instancesLuau from "@kubyx-studio/design/luau/instances.luau" with {
	type: "text",
};
import layoutLuau from "@kubyx-studio/design/luau/layout.luau" with {
	type: "text",
};
import typesLuau from "@kubyx-studio/design/luau/types.luau" with {
	type: "text",
};
import type { Face, StartData } from "@kubyx-studio/design/types";
import { isInside } from "../files";
import { findRojo } from "../roblox/rojo";
import { DESIGNS, type Designs, KIT, writeWhole } from "./designs";

// What a Design needs to run outside Roblox: the game's tree and files, its fonts and its pictures.

const runtime = {
	types: typesLuau,
	instances: instancesLuau,
	layout: layoutLuau,
	input: inputLuau,
	design: designLuau,
};

type Mapped = {
	name: string;
	className: string;
	filePaths?: string[];
	children?: Mapped[];
};

/** A game without Rojo still has its services. */
const EMPTY: Mapped = { name: "Game", className: "DataModel", children: [] };

type Game = {
	tree: string;
	/** Every file a Design may read. */
	files: Set<string>;
	families: Set<string>;
	pictures: Set<string>;
};

/** The game as it was last read, so the next start of the app doesn't have to wait for Rojo. */
type KeptGame = {
	/** Says whether Rojo would still make the same tree, see `markOf`. */
	mark: string;
	tree: string;
	files: string[];
	/** What each script names, for as long as nobody changes it. */
	scripts: Record<
		string,
		{ at: string; families?: string[]; pictures?: string[] }
	>;
};

const isScript = (path: string) => /\.luau?$/.test(path);

/**
 * Rojo reads every script to make its tree, which takes seconds in a large game. The tree only depends on which scripts there
 * are, and on what every other file says.
 */
export async function markOf(rojoFile: string): Promise<string> {
	const found = new Map<string, string>();
	const add = async (path: string): Promise<void> => {
		if (found.has(path)) return;
		found.set(path, "");
		if (isScript(path)) return;
		const about = await stat(path).catch(() => null);
		if (!about) return void found.set(path, "missing");
		if (about.isDirectory()) {
			const inside = await readdir(path, { withFileTypes: true });
			await Promise.all(inside.map(({ name }) => add(join(path, name))));
			return;
		}
		found.set(path, `${about.size}:${about.mtimeMs}`);
		if (!path.endsWith(".project.json")) return;
		const text = await readFile(path, "utf8");
		// Whatever the file says is read by Rojo itself. Only the places it points at count here.
		const places = [
			...text.matchAll(
				/"\$path"\s*:\s*(?:\{\s*"optional"\s*:\s*)?("(?:[^"\\]|\\.)*")/g,
			),
		].map(([, place = '""']) => JSON.parse(place) as string);
		await Promise.all(
			places.map((place) => add(resolve(dirname(path), place))),
		);
	};
	await add(resolve(rojoFile));
	const sum = createHash("sha1");
	for (const path of [...found.keys()].sort()) {
		sum.update(`${path}|${found.get(path)}\n`);
	}
	return sum.digest("hex");
}

const readJson = async <Value>(path: string): Promise<Value | null> => {
	try {
		return JSON.parse(await readFile(path, "utf8")) as Value;
	} catch {
		return null;
	}
};

/** What Studio brings with it, in the folder of the version that has fonts. */
function studioFonts() {
	const versions = join(process.env.LOCALAPPDATA ?? "", "Roblox", "Versions");
	try {
		return readdirSync(versions)
			.map((version) => join(versions, version, "content", "fonts"))
			.find((path) => existsSync(join(path, "families")));
	} catch {
		return undefined;
	}
}

/** Families Roblox names differently in `Enum.Font`. */
const RENAMED: Record<string, string> = {
	Legacy: "LegacyArial",
	SourceSans: "SourceSansPro",
	Gotham: "GothamSSm",
};
/** The one every text has until the game says something else. */
const ALWAYS = ["LegacyArial", "SourceSansPro", "BuilderSans"];

/** The font families a script names. */
export const familiesIn = (source: string) => [
	...[...source.matchAll(/families\/(\w+)\.json/g)].map(
		([, name = ""]) => name,
	),
	...[...source.matchAll(/\bfromName\(\s*["']([\w ]+)["']/g)].map(
		([, name = ""]) => name,
	),
	...[...source.matchAll(/Enum\.Font\.(\w+)/g)].map(([, name = ""]) => {
		const family = name.replace(
			/(SemiBold|ExtraBold|Bold|Medium|Light|Black)$/,
			"",
		);
		return RENAMED[family] ?? family;
	}),
];

export type PictureSize = {
	/** `null` when Studio couldn't load it, so nobody asks again. */
	size?: [number, number] | null;
	/** The original, if the Project has it. */
	file?: string;
	/** Its size is from Studio, and not a guess. */
	isMeasured?: boolean;
};

/** Ids that a script uses as pictures, and other ids beside them: which kind they are, only Roblox knows. */
export function picturesIn(source: string) {
	if (!source.includes("rbxassetid")) return [];
	return [...source.matchAll(/rbxassetid:\/\/(\d{6,})|\b(\d{9,16})\b/g)].map(
		([, named, bare]) => named ?? bare ?? "",
	);
}

const pictureList = (text: string | null): Record<string, PictureSize> => {
	try {
		return text ? JSON.parse(text) : {};
	} catch {
		return {};
	}
};

/** Roblox makes everything that's uploaded larger than this smaller. */
const LARGEST = 1024;
const onRoblox = ([w, h]: [number, number]) => {
	const scale = Math.min(1, LARGEST / Math.max(w, h));
	return `${Math.round(w * scale)}x${Math.round(h * scale)}`;
};

/** A file of the Design itself, or a piece of the kit. */
const isOwnFile = (id: string, path: string) =>
	path.endsWith(".luau") &&
	!path.includes("..") &&
	(path.startsWith(`${DESIGNS}/${id}/`) || path.startsWith(`${KIT}/pieces/`));

const typeOf = (path: string) =>
	({ jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" })[
		path.split(".").at(-1)?.toLowerCase() ?? ""
	] ?? "image/png";

export class Sources {
	readonly #games = new Map<string, Promise<Game>>();
	readonly #fonts = studioFonts();
	/** Pictures and fonts that are being fetched. */
	readonly #fetching = new Map<string, Promise<boolean>>();

	constructor(
		private readonly designs: Designs,
		/** Where the app keeps pictures and fonts from Roblox. */
		private readonly cache: string,
		/** The Rojo project of the Project's first place. */
		private readonly rojoOf: (project: Project) => string | null,
	) {}

	forget(projectId: string) {
		this.#games.delete(projectId);
		this.#uses.delete(projectId);
	}

	#game(project: Project): Promise<Game> {
		const known = this.#games.get(project.id);
		if (known && !this.designs.takeTreeOld(project)) return known;
		const reading = this.#read(project);
		this.#games.set(project.id, reading);
		reading.catch(() => this.#games.delete(project.id));
		return reading;
	}

	async #read(project: Project): Promise<Game> {
		const name = existsSync(join(project.path, "default.project.json"))
			? "default.project.json"
			: this.rojoOf(project);
		if (!name)
			return {
				tree: JSON.stringify(EMPTY),
				files: new Set(),
				families: new Set(),
				pictures: new Set(),
			};
		const file = join(project.path, name);
		const rojo = findRojo(dirname(file));
		if (!rojo) {
			throw new Error(
				"Rojo isn’t installed, and it says where the game’s scripts are. Rokit can install it.",
			);
		}
		const keptAt = join(this.cache, "games", `${project.id}.json`);
		const [mark, kept] = await Promise.all([
			markOf(file).then((own) => `${rojo}|${file}|${own}`),
			readJson<KeptGame>(keptAt),
		]);
		const isSame = kept?.mark === mark;
		const { tree, files } = isSame
			? { tree: kept.tree, files: new Set(kept.files) }
			: await this.#map(project, rojo, file);
		const families = new Set<string>();
		const pictures = new Set<string>();
		const scripts: KeptGame["scripts"] = {};
		let isNew = !isSame;
		await Promise.all(
			[...files]
				.filter((path) => isScript(path) && !path.includes("_Index"))
				.map(async (path) => {
					const full = join(project.path, path);
					const about = await stat(full).catch(() => null);
					if (!about) return;
					const at = `${about.size}:${about.mtimeMs}`;
					let one = kept?.scripts[path];
					if (one?.at !== at) {
						isNew = true;
						const source = await readFile(full, "utf8").catch(() => "");
						const named = [...new Set(familiesIn(source))];
						const shown = /(^|\/)server\//i.test(path)
							? []
							: [...new Set(picturesIn(source))];
						// Written out and read again, because words found in a text would keep all of it in memory.
						one = JSON.parse(
							JSON.stringify({
								at,
								...(named.length > 0 && { families: named }),
								...(shown.length > 0 && { pictures: shown }),
							}),
						) as KeptGame["scripts"][string];
					}
					scripts[path] = one;
					for (const family of one.families ?? []) families.add(family);
					for (const id of one.pictures ?? []) pictures.add(id);
				}),
		);
		if (isNew) {
			const next: KeptGame = { mark, tree, files: [...files], scripts };
			await writeWhole(keptAt, JSON.stringify(next)).catch((error) =>
				console.warn(`The map of ${project.name} wasn’t kept: ${error}`),
			);
		}
		return { tree, files, families, pictures };
	}

	/** Asks Rojo which script is where. */
	async #map(project: Project, rojo: string, file: string) {
		const folder = dirname(file);
		const map = await new Promise<string>((done, reject) => {
			execFile(
				rojo,
				["sourcemap", file],
				{ cwd: folder, windowsHide: true, maxBuffer: 256 * 1024 * 1024 },
				(error, out, problem) =>
					error
						? reject(
								new Error(
									`Rojo couldn’t read the Project. ${problem.trim().slice(0, 300)}`,
								),
							)
						: done(out),
			);
		});
		const files = new Set<string>();
		const root = JSON.parse(map) as Mapped;
		/** Paths from the Project's own folder, whichever folder the Rojo project is in. */
		const walk = (node: Mapped) => {
			node.filePaths = node.filePaths?.map((path) =>
				relative(project.path, resolve(folder, path)).replaceAll("\\", "/"),
			);
			for (const path of node.filePaths ?? []) {
				if (/\.(luau?|json)$/.test(path)) files.add(path);
			}
			node.children?.forEach(walk);
		};
		walk(root);
		return { tree: JSON.stringify(root), files };
	}

	/** Reads the game before somebody opens a Design of it. */
	warm(project: Project) {
		void this.#game(project).catch(() => {});
	}

	// Which scripts a Design uses only shows while it runs. They're kept, so the next time they come all at once: asking for
	// them one by one takes far longer than everything else about opening it.

	readonly #uses = new Map<string, Promise<Record<string, string[]>>>();
	readonly #keeping = new Map<string, ReturnType<typeof setTimeout>>();

	#usesAt({ id }: Project) {
		return join(this.cache, "games", `${id}.uses.json`);
	}

	#usesOf(project: Project) {
		let uses = this.#uses.get(project.id);
		if (!uses) {
			uses = readJson<Record<string, string[]>>(this.#usesAt(project)).then(
				(found) => found ?? {},
			);
			this.#uses.set(project.id, uses);
		}
		return uses;
	}

	async #usedBy(project: Project, id: string, { files }: Game) {
		const used = this.designs.usedBy(project, id);
		for (const path of (await this.#usesOf(project))[id] ?? []) {
			if (files.has(path) || isOwnFile(id, path)) used.add(path);
		}
		return used;
	}

	/** A Design asks for many in a row, and they're written once. */
	#keepUse(project: Project, id: string, path: string) {
		const used = this.designs.usedBy(project, id);
		if (used.has(path)) return;
		used.add(path);
		clearTimeout(this.#keeping.get(project.id));
		// The Project can be gone by the time it's written.
		const all = this.designs.allUsed(project);
		const timer = setTimeout(async () => {
			this.#keeping.delete(project.id);
			const uses = await this.#usesOf(project);
			for (const [design, files] of all) {
				if (files.size > 0) uses[design] = [...files];
			}
			await writeWhole(this.#usesAt(project), JSON.stringify(uses)).catch(
				(error) => console.warn(`What ${id} uses wasn’t kept: ${error}`),
			);
		}, 1000);
		timer.unref?.();
		this.#keeping.set(project.id, timer);
	}

	/** Everything to open a Design with. */
	async start(
		project: Project,
		id: string,
		variant: string | null,
	): Promise<StartData> {
		const design = await this.designs.find(project, id);
		const folder = `${DESIGNS}/${id}`;
		const read = (path: string) => readFile(join(project.path, path), "utf8");
		const chosen =
			design.variants.find((one) => one.id === variant) ??
			design.variants.find((one) => one.id === design.chosen) ??
			design.variants[0];
		const variantPath = chosen && `${folder}/variants/${chosen.id}.luau`;
		const [game, kit, source, variantSource, standIns] = await Promise.all([
			this.#game(project),
			this.designs.kit(project),
			read(`${folder}/design.luau`),
			variantPath ? read(variantPath) : undefined,
			read(`${KIT}/stand-ins.luau`).catch(() => undefined),
		]);
		const used = await this.#usedBy(project, id, game);
		const sources: Record<string, string> = {};
		await Promise.all(
			[...used].map(async (path) => {
				const text = await read(path).catch(() => null);
				if (text === null) used.delete(path);
				else sources[path] = text;
			}),
		);
		const own = await readdir(join(project.path, folder), { recursive: true });
		const ownText = await Promise.all(
			own
				.map((file) => file.toString())
				.filter((file) => file.endsWith(".luau"))
				.map((file) => read(`${folder}/${file}`)),
		);
		const pieces = await readdir(join(project.path, KIT, "pieces")).catch(
			() => [],
		);
		const pieceText = await Promise.all(
			pieces
				.filter((file) => file.endsWith(".luau"))
				.map((file) => read(`${KIT}/pieces/${file}`)),
		);
		const families = new Set([
			...ALWAYS,
			...(kit?.fonts.map(({ family }) => family) ?? []),
			...game.families,
			...[...ownText, ...pieceText].flatMap(familiesIn),
		]);
		return {
			files: runtime,
			api: apiTable,
			tree: game.tree,
			sources,
			fonts: (
				await Promise.all([...families].map((name) => this.#faces(name)))
			).flat(),
			folder,
			name: `${folder}/design.luau`,
			source,
			...(variantPath && {
				variant: { name: variantPath, source: variantSource ?? "" },
			}),
			standIns,
		};
	}

	/** One of the game's files, or of the Design and the kit. Nothing else can be read this way. */
	async file(project: Project, id: string, path: string) {
		if (!isOwnFile(id, path)) {
			const { files } = await this.#game(project);
			if (!files.has(path)) return null;
		}
		const text = await readFile(join(project.path, path), "utf8").catch(
			() => null,
		);
		if (text !== null) this.#keepUse(project, id, path);
		return text;
	}

	// Fonts

	async #family(name: string) {
		if (!this.#fonts || !/^[\w -]+$/.test(name)) return null;
		const text = await readFile(
			join(this.#fonts, "families", `${name}.json`),
			"utf8",
		).catch(() => null);
		return text
			? (JSON.parse(text) as {
					name: string;
					faces: { weight: number; style: string; assetId: string }[];
				})
			: null;
	}

	async #faces(name: string): Promise<Face[]> {
		const family = await this.#family(name);
		// Slanted text is rare, so it isn't worth a download.
		const faces = (family?.faces ?? []).filter(
			({ style, assetId }) =>
				style !== "italic" || assetId.startsWith("rbxasset://"),
		);
		return faces.map(({ weight, style }) => ({
			family: name,
			weight,
			style: style === "italic" ? "italic" : "normal",
			url: `font/${name}/${weight}/${style}`,
		}));
	}

	/** A font file from Studio. Studio downloads some faces itself, and those come from the open original instead. */
	async font(name: string, weight: number, style: string) {
		const family = await this.#family(name);
		const face = family?.faces.find(
			(one) => one.weight === weight && one.style === style,
		);
		if (!family || !face || !this.#fonts) return null;
		const local = face.assetId.match(/^rbxasset:\/\/fonts\/([\w.\- ]+)$/)?.[1];
		if (local) return Bun.file(join(this.#fonts, local));
		const kept = Bun.file(
			join(this.cache, "fonts", `${name}-${weight}-${style}.ttf`),
		);
		if (await kept.exists()) return kept;
		const path = `${name}-${weight}-${style}`;
		// The app asks twice at the same moment: once to measure texts, and once to draw them.
		let fetching = this.#fetching.get(path);
		if (!fetching) {
			fetching = this.#download(family.name, weight, style, kept).finally(() =>
				this.#fetching.delete(path),
			);
			this.#fetching.set(path, fetching);
		}
		return (await fetching) ? kept : null;
	}

	async #download(
		family: string,
		weight: number,
		style: string,
		to: Bun.BunFile,
	) {
		const wanted = `${weight}${style === "italic" ? "i" : ""}`;
		const css = await fetch(
			`https://fonts.googleapis.com/css?family=${encodeURIComponent(family)}:${wanted}`,
		)
			.then((answer) => (answer.ok ? answer.text() : ""))
			.catch(() => "");
		const url = css.includes(`font-weight: ${weight}`)
			? css.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/)?.[1]
			: undefined;
		if (!url) return false;
		const file = await fetch(url).catch(() => null);
		if (!file?.ok) return false;
		await Bun.write(to, await file.arrayBuffer());
		return true;
	}

	// Pictures

	/** The game's pictures whose size nobody measured yet. */
	async unmeasured(project: Project) {
		// Art that was just added counts too.
		this.#games.delete(project.id);
		const own = new Set<string>();
		for (const folder of [DESIGNS, KIT]) {
			const files = await readdir(join(project.path, folder), {
				recursive: true,
			}).catch(() => []);
			for (const file of files) {
				if (!file.endsWith(".luau")) continue;
				const source = await readFile(join(project.path, folder, file), "utf8");
				for (const id of picturesIn(source)) own.add(id);
			}
		}
		const { pictures } = await this.#game(project);
		const [known, kept] = await this.#lists(project);
		const all = [...new Set([...pictures, ...own])];
		return {
			all,
			/** Measured on this PC, for another Project or before the kit's file was gone. */
			elsewhere: Object.fromEntries(
				all.flatMap((id) => {
					const one = known[id];
					return kept[id]?.size === undefined && one?.isMeasured
						? [[id, one.size ?? null] as const]
						: [];
				}),
			),
			missing: all.filter(
				(id) => kept[id]?.size === undefined && !known[id]?.isMeasured,
			),
		};
	}

	/** Keeps sizes for everyone who gets the Project, and on this PC for all of them. */
	async keepSizes(
		project: Project,
		sizes: Record<string, [number, number] | null>,
	) {
		if (Object.keys(sizes).length === 0) return;
		const [known, kept] = await this.#lists(project);
		for (const [id, size] of Object.entries(sizes)) {
			kept[id] = { ...kept[id], size };
			known[id] = { ...known[id], size, isMeasured: true };
		}
		// One picture in a line, in order, so git shows what's new.
		const text = (list: Record<string, PictureSize>) =>
			`{\n${Object.keys(list)
				.sort()
				.map((id) => `\t"${id}": ${JSON.stringify(list[id])}`)
				.join(",\n")}\n}\n`;
		await writeWhole(join(project.path, KIT, "pictures.json"), text(kept));
		await writeWhole(join(this.cache, "pictures", "index.json"), text(known));
	}

	/** What this PC knows about pictures, and what the Project does. */
	async #lists(project: Project) {
		this.#known ??= readFile(join(this.cache, "pictures", "index.json"), "utf8")
			.catch(() => null)
			.then(pictureList);
		return Promise.all([
			this.#known,
			readFile(join(project.path, KIT, "pictures.json"), "utf8")
				.catch(() => null)
				.then(pictureList),
		]);
	}

	/** Sizes and originals that are known for all Projects. */
	#known: Promise<Record<string, PictureSize>> | undefined;

	/**
	 * A picture of the game. Roblox only gives out a smaller copy, so the original's size comes from the kit's
	 * `pictures.json`. Without it, the copy's own size counts, which is wrong for sprite sheets and 9-slices.
	 */
	async picture(project: Project, id: string) {
		const folder = join(this.cache, "pictures");
		const [known, own] = await this.#lists(project);
		const about = {
			size: own[id]?.size ?? known[id]?.size,
			file: own[id]?.file ?? known[id]?.file,
		};
		const headers: Record<string, string> = about.size
			? { "x-size": onRoblox(about.size) }
			: { "x-guessed": "1" };
		const original =
			about.file &&
			(own[id]?.file
				? isInside(project.path, about.file) &&
					resolve(project.path, about.file)
				: about.file);
		if (original && existsSync(original)) {
			return { file: Bun.file(original), headers };
		}
		const path = join(folder, `${id}.png`);
		if (!existsSync(path)) {
			let fetching = this.#fetching.get(id);
			if (!fetching) {
				fetching = this.#fetch(id, path).finally(() =>
					this.#fetching.delete(id),
				);
				this.#fetching.set(id, fetching);
			}
			if (!(await fetching)) return null;
		}
		return { file: Bun.file(path), headers };
	}

	async #fetch(id: string, path: string) {
		for (const wait of [0, 1500, 3000, 6000]) {
			await Bun.sleep(wait);
			const answer = await fetch(
				`https://thumbnails.roblox.com/v1/assets?assetIds=${id}&returnPolicy=PlaceHolder&size=700x700&format=Png&isCircular=false`,
			).catch(() => null);
			if (!answer) return false;
			// Too many at once. It's worth another try.
			if (answer.status === 429) continue;
			const [item] =
				(
					(await answer.json().catch(() => ({}))) as {
						data?: { state: string; imageUrl: string }[];
					}
				).data ?? [];
			if (item?.state === "Completed") {
				const picture = await fetch(item.imageUrl).catch(() => null);
				if (!picture?.ok) return false;
				await mkdir(dirname(path), { recursive: true });
				await writeFile(path, new Uint8Array(await picture.arrayBuffer()));
				return true;
			}
			if (item?.state !== "Pending") return false;
		}
		return false;
	}

	/** A picture file of the Project, such as a screenshot of the game behind an interface. */
	image(project: Project, path: string) {
		if (!/\.(png|jpe?g|webp)$/i.test(path) || !isInside(project.path, path)) {
			return null;
		}
		const full = resolve(project.path, path);
		return existsSync(full)
			? { file: Bun.file(full), headers: { "Content-Type": typeOf(full) } }
			: null;
	}
}
