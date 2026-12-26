import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import type { Place, RobloxGame } from "@kubyx-studio/api/contract";
import type { StudioLink } from "./studio-mcp";

/** What the files of a Project say about its places. */
export type FoundPlace = Pick<
	Place,
	"name" | "placeId" | "universeId" | "file" | "rojo" | "isStart"
>;

const skipped = new Set([
	"node_modules",
	"Packages",
	"ServerPackages",
	"DevPackages",
	"dist",
	"build",
	"out",
	"target",
]);
const DEPTH = 3;
/** Generated Rojo projects can be large. Anything bigger isn't one. */
const MAX_JSON = 3_000_000;

const slash = (path: string) => path.replaceAll("\\", "/");

async function filesOf(folder: string) {
	const found: string[] = [];
	const walk = async (current: string, depth: number) => {
		const entries = await readdir(current, { withFileTypes: true }).catch(
			() => [],
		);
		for (const entry of entries) {
			const path = join(current, entry.name);
			if (entry.isDirectory()) {
				const isSkipped = skipped.has(entry.name) || entry.name.startsWith(".");
				if (!isSkipped && depth < DEPTH) await walk(path, depth + 1);
			} else if (/\.(json|rbxlx?|toml)$/i.test(entry.name)) found.push(path);
		}
	};
	await walk(folder, 0);
	return found.sort((a, b) => a.length - b.length || a.localeCompare(b));
}

const toId = (value: unknown) => {
	const id = typeof value === "string" ? Number(value) : value;
	return typeof id === "number" && Number.isSafeInteger(id) && id > 1000
		? id
		: null;
};

/** "gameId" as "Game", "boss_arena_place_id" as "Boss arena". */
function nameOfKey(key: string) {
	const words = key
		.replace(/([a-z])([A-Z])/g, "$1 $2")
		.replace(/[_-]+/g, " ")
		.toLowerCase()
		.replace(/\b(place|id|ids|roblox)\b/g, "")
		.trim()
		.replace(/\s+/g, " ");
	return words ? words.charAt(0).toUpperCase() + words.slice(1) : "";
}

const isUniverseKey = (key: string) => /universe|experience/i.test(key);

/**
 * Small files such as `{ "universeId": 1, "gameId": 2, "dungeonId": 3 }`. Every other number is a place of that
 * universe. Without one, only keys that say "place" count.
 */
export function placesInJson(value: unknown): FoundPlace[] {
	if (!value || typeof value !== "object" || Array.isArray(value)) return [];
	const entries = Object.entries(value);
	const universeId =
		entries
			.filter(([key]) => isUniverseKey(key))
			.map(([, id]) => toId(id))
			.find((id) => id !== null) ?? null;
	const own = entries.flatMap(([key, id]): FoundPlace[] => {
		const placeId = toId(id);
		// "roomPlacesColor" can be a texture. "roomPlaceId" can't.
		const isPlace =
			/place_?-?id$/i.test(key) || (universeId !== null && /id$/i.test(key));
		return placeId !== null && isPlace && !isUniverseKey(key)
			? [
					{
						name: nameOfKey(key),
						placeId,
						universeId,
						file: null,
						rojo: null,
						isStart: false,
					},
				]
			: [];
	});
	if (own.length > 0) return own;
	return entries.flatMap(([, inner]) => placesInJson(inner));
}

type RojoProject = {
	name?: string;
	servePlaceIds?: unknown[];
	placeId?: unknown;
	gameId?: unknown;
	tree?: unknown;
};

/** Looks through a Project for Rojo projects, place files and files that list place ids. */
export async function findPlaces(folder: string): Promise<FoundPlace[]> {
	const byId = new Map<number, FoundPlace>();
	const files: FoundPlace[] = [];
	const add = (place: FoundPlace) => {
		if (place.placeId === null) {
			files.push(place);
			return;
		}
		const known = byId.get(place.placeId);
		byId.set(
			place.placeId,
			known
				? {
						...known,
						name: known.name || place.name,
						universeId: known.universeId ?? place.universeId,
						rojo: known.rojo ?? place.rojo,
					}
				: place,
		);
	};
	const rojoFiles: { path: string; dir: string }[] = [];
	for (const path of await filesOf(folder)) {
		const short = slash(relative(folder, path));
		if (/\.rbxlx?$/i.test(path)) {
			if (/autosave|\.lock/i.test(path)) continue;
			add({
				name: basename(path).replace(/\.rbxlx?$/i, ""),
				placeId: null,
				universeId: null,
				file: short,
				rojo: null,
				isStart: false,
			});
			continue;
		}
		const text = await readFile(path, "utf8").catch(() => "");
		if (!text || text.length > MAX_JSON) continue;
		if (path.endsWith(".toml")) {
			// Mantle and similar tools keep ids in TOML.
			for (const [, key = "", id] of text.matchAll(
				/^\s*(\w*place\w*id)\s*=\s*"?(\d+)"?/gim,
			)) {
				add({
					name: nameOfKey(key),
					placeId: Number(id),
					universeId: null,
					file: null,
					rojo: null,
					isStart: false,
				});
			}
			continue;
		}
		let json: unknown;
		try {
			json = JSON.parse(text);
		} catch {
			continue;
		}
		if (!path.endsWith(".project.json")) {
			// Lock files and data are full of numbers that mean something else.
			if (text.length < 20_000) placesInJson(json).forEach(add);
			continue;
		}
		const project = json as RojoProject;
		if (!project.tree) continue;
		rojoFiles.push({ path: short, dir: slash(join(short, "..")) });
		const ids = [...(project.servePlaceIds ?? []), project.placeId]
			.map(toId)
			.filter((id) => id !== null);
		for (const placeId of ids) {
			add({
				name: project.name ?? "",
				placeId,
				universeId: toId(project.gameId),
				file: null,
				rojo: short,
				isStart: false,
			});
		}
	}
	// A place file belongs to the Rojo project beside it.
	const rojoBeside = (file: string) => {
		const dir = slash(join(file, ".."));
		return rojoFiles.find((project) => project.dir === dir)?.path ?? null;
	};
	return [
		...byId.values(),
		...files.map((place) => ({
			...place,
			rojo: place.file && rojoBeside(place.file),
		})),
	];
}

/** The same place gets the same id every time it's found. */
export const placeKey = (
	projectId: string,
	place: Pick<Place, "placeId" | "file">,
) =>
	createHash("sha256")
		.update(`${projectId}:${place.placeId ?? place.file}`)
		.digest("hex")
		.slice(0, 24);

type Page<Row> = { data?: Row[] };

export async function read<Result>(url: string): Promise<Result | undefined> {
	try {
		const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
		return response.ok ? ((await response.json()) as Result) : undefined;
	} catch {
		return undefined;
	}
}

/** Which game a place belongs to. Roblox answers without signing in. */
export const universeOf = async (placeId: number) =>
	(
		await read<{ universeId: number | null }>(
			`https://apis.roblox.com/universes/v1/places/${placeId}/universe`,
		)
	)?.universeId ?? null;

/** Whether anyone can play a game. Roblox tells that without a key. `null` when it didn't say. */
export async function isPublicGame(universeId: number) {
	const game = await read<{ privacyType?: string }>(
		`https://develop.roblox.com/v1/universes/${universeId}`,
	);
	return toIsPublic(game?.privacyType);
}

/** Only a clear answer counts, because the user decides by it whether to publish. */
export function toIsPublic(visibility: string | undefined): boolean | null {
	const answer = visibility?.toLowerCase();
	return answer === "public" ? true : answer === "private" ? false : null;
}

/** All places of a game, the one players start in first. */
export async function placesOf(universeId: number) {
	const [places, universe] = await Promise.all([
		read<Page<{ id: number; name: string }>>(
			`https://develop.roblox.com/v1/universes/${universeId}/places?limit=100`,
		),
		read<{ rootPlaceId?: number }>(
			`https://develop.roblox.com/v1/universes/${universeId}`,
		),
	]);
	const root = universe?.rootPlaceId;
	return (places?.data ?? [])
		.map(({ id, name }, index) => ({
			placeId: id,
			name,
			isStart: root ? id === root : index === 0,
		}))
		.sort((a, b) => Number(b.isStart) - Number(a.isStart));
}

export async function iconsOf(placeIds: number[]) {
	if (placeIds.length === 0) return new Map<number, string>();
	const icons = await read<
		Page<{ targetId: number; state: string; imageUrl: string }>
	>(
		`https://thumbnails.roblox.com/v1/places/gameicons?placeIds=${placeIds.slice(0, 100).join(",")}&size=150x150&format=Png`,
	);
	return new Map(
		(icons?.data ?? []).flatMap(({ targetId, state, imageUrl }) =>
			state === "Completed" ? [[targetId, imageUrl] as const] : [],
		),
	);
}

type ListedGame = {
	universe_id: number;
	place_id: number;
	name: string;
	updated?: string;
};
type ListedPage<Row> = { results?: Row[]; has_more?: boolean };
const PAGES = 10;

/** The user's games, asked from a Studio on its start page. */
export async function gamesFrom(
	call: StudioLink["call"],
): Promise<RobloxGame[]> {
	const list = async <Row>(input: Record<string, unknown>) => {
		const rows: Row[] = [];
		for (let page = 0; page < PAGES; page++) {
			const { text, failed } = await call(
				"list_place",
				{ ...input, page_index: page, page_size: 100 },
				30_000,
			);
			if (failed) throw new Error(text);
			const { results = [], has_more } = JSON.parse(text) as ListedPage<Row>;
			rows.push(...results);
			if (!has_more) break;
		}
		return rows;
	};
	const toGame = (game: ListedGame, group?: string): RobloxGame => ({
		universeId: game.universe_id,
		placeId: game.place_id,
		name: game.name,
		group,
		updatedAt: game.updated ? Date.parse(game.updated) : undefined,
	});
	const own = await list<ListedGame>({ source: "mine" });
	const groups = await list<{ group_id: number; name: string }>({
		source: "groups",
	});
	const games = own.map((game) => toGame(game));
	for (const { group_id, name } of groups) {
		const theirs = await list<ListedGame>({ source: "group", group_id });
		games.push(...theirs.map((game) => toGame(game, name)));
	}
	return games.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}
