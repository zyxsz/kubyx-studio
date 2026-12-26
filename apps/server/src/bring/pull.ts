import { createHash } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { zstdDecompressSync } from "node:zlib";
import { quote } from "../roblox/luau";
import type { StudioAnswer } from "../roblox/studio-mcp";
import source from "./pull.luau" with { type: "text" };

// Takes a whole game out of Studio exactly as it is: every script as a file, and everything else as model files. An agent
// that copied scripts one by one would be slow, and would lose some.

/** What this needs of a Studio. */
export type PulledStudio = {
	isPlaying: boolean;
	call(
		name: string,
		input: Record<string, unknown>,
		timeoutMs?: number,
	): Promise<StudioAnswer>;
};

type Value = [kind: string, ...values: unknown[]];
export type Settings = Record<string, Record<string, Value>>;

type PulledScript = {
	/** Its place in the game, from the service on. */
	path: string[];
	class: "Script" | "LocalScript" | "ModuleScript";
	bytes: number;
	isRead: boolean;
	isOff?: boolean;
	/** Where a Script runs: Legacy, Server or Client. */
	runs?: string;
	/** The class of what it's in. */
	inside: string;
	tags?: string[];
};

type About = {
	name: string;
	placeId: number;
	universeId: number;
	scripts: PulledScript[];
	remotes: { path: string[]; class: string }[];
	/** How many things are in each service. */
	counts: Record<string, number>;
	settings: Settings;
	outline: string[];
	/** How much terrain there is. */
	cells: number;
};

export type PulledFile = PulledScript & { file: string; text: string };

/** Studio cuts an answer after 100,000 letters. This many bytes are just under that. */
const PIECE = 72_000;
/** How much goes into Studio with one call. */
const PUSH = 1_500_000;
const MINUTE = 60_000;

async function ask(
	studio: PulledStudio,
	args: Record<string, unknown>,
	timeoutMs = MINUTE,
) {
	const { text, failed } = await studio.call(
		"execute_luau",
		{
			datamodel_type: "Edit",
			code: `local args = game:GetService("HttpService"):JSONDecode(${quote(JSON.stringify(args))}) ${source}`,
			timeout: Math.round(timeoutMs / 1000),
		},
		timeoutMs + 10_000,
	);
	if (failed) throw new Error(text.slice(0, 1500));
	return text.trim();
}

/** Fetches what Studio keeps ready. */
async function fetchKept(studio: PulledStudio, answer: string) {
	const size = Number(answer);
	if (!Number.isFinite(size)) throw new Error(answer.slice(0, 500));
	const all = Buffer.alloc(size);
	for (let from = 0; from < size; from += PIECE) {
		const piece = Buffer.from(
			await ask(studio, { do_: "piece", from, size: PIECE }),
			"base64",
		);
		const wanted = Math.min(PIECE, size - from);
		if (piece.length !== wanted) {
			throw new Error("A part of the game got lost on the way. Try again.");
		}
		piece.copy(all, from);
	}
	return all;
}

/** Takes apart what Studio packed: a description, and the sources one after the other. */
export function unpack(packed: Uint8Array): { about: About; texts: string[] } {
	const all = zstdDecompressSync(packed);
	const start = 4 + all.readUInt32LE(0);
	const about = JSON.parse(all.toString("utf8", 4, start)) as About;
	let at = start;
	const texts = about.scripts.map(({ bytes }) => {
		const text = all.toString("utf8", at, at + bytes);
		at += bytes;
		return text;
	});
	return { about, texts };
}

const reserved = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/** A name of Roblox as a name of a file. */
export function toFileName(name: string) {
	const plain = name
		// biome-ignore lint/suspicious/noControlCharactersInRegex: Windows doesn't take them in names.
		.replace(/[\u0000-\u001f<>:"/\\|?*]/g, "_")
		.replace(/[. ]+$/, "_")
		.slice(0, 80);
	return reserved.test(plain) || !plain ? `_${plain}` : plain;
}

const endings = {
	Script: "server.luau",
	LocalScript: "client.luau",
	ModuleScript: "luau",
} as const;

const SEPARATOR = "\0";

/** Where each script goes. A script with other scripts inside becomes a folder with an init file, as Rojo has it. */
export function toFiles(scripts: PulledScript[]): string[] {
	const parents = new Set(
		scripts.flatMap(({ path }) =>
			path.map((_, index) => path.slice(0, index).join(SEPARATOR)),
		),
	);
	const taken = new Set<string>();
	return scripts.map(({ path, class: kind, runs }) => {
		const folders = path.slice(0, -1).map(toFileName);
		const name = toFileName(path.at(-1) ?? "");
		const ending = runs === "Client" ? "client.luau" : endings[kind];
		const isFolder = parents.has(path.join(SEPARATOR));
		for (let count = 1; ; count++) {
			const own = count === 1 ? name : `${name}~${count}`;
			const file = [
				...folders,
				...(isFolder ? [own, `init.${ending}`] : [`${own}.${ending}`]),
			].join("/");
			// Things in Roblox can share a name, and Windows doesn't tell capital letters apart.
			if (taken.has(file.toLowerCase())) continue;
			taken.add(file.toLowerCase());
			return file;
		}
	});
}

const suspicions: [looks: RegExp, about: string][] = [
	[/\brequire\s*\(\s*\d{5,}/, "requires a module by its id, from someone else"],
	[
		/\b(getfenv|setfenv|loadstring)\s*\(/,
		"runs code that isn't written in it (getfenv, setfenv or loadstring)",
	],
	[/(\\\d{2,3}){24,}|(\\x[\da-f]{2}){24,}/i, "hides text in numbers"],
	[/\S[^\n]{0,400}[ \t]{120,}\S/, "has code far to the right, out of sight"],
];

/** Free models often bring scripts that let strangers into a game. These are signs of that, and not a proof. */
export function suspicious(files: PulledFile[]) {
	return files.flatMap(({ file, text }) => {
		const signs = suspicions
			.filter(([looks]) => looks.test(text))
			.map(([, about]) => about);
		const isUnreadable =
			text.length > 3000 &&
			text.length / text.split("\n").length > 1500 &&
			// Long lines of numbers are only data.
			(text.match(/\bfunction\b/g)?.length ?? 0) > 8;
		if (isUnreadable) signs.push("is written so that nobody can read it");
		return signs.length > 0 ? [`${file}: ${signs.join(", ")}`] : [];
	});
}

/** Names a folder as made by this, so it can be made again. */
const INDEX = "index.json";
const MADE_BY = "Kubyx Studio, studio_pull";

async function isOurs(folder: string) {
	const index = await readFile(join(folder, INDEX), "utf8").catch(() => null);
	return index?.includes(MADE_BY) ?? false;
}

export async function pullScripts(
	studio: PulledStudio,
	/** A full path. */
	folder: string,
) {
	const exists = await stat(folder).catch(() => null);
	if (exists && !(await isOurs(folder))) {
		throw new Error(
			"This folder has other files in it. Choose one that doesn't exist yet.",
		);
	}
	const packed = await fetchKept(
		studio,
		await ask(studio, { do_: "scripts" }, 3 * MINUTE),
	);
	const { about, texts } = unpack(packed);
	const names = toFiles(about.scripts);
	const files: PulledFile[] = about.scripts.map((script, index) => ({
		...script,
		file: names[index] ?? "",
		text: texts[index] ?? "",
	}));
	if (exists)
		await rm(join(folder, "scripts"), { recursive: true, force: true });
	for (const { file, text } of files) {
		const path = join(folder, "scripts", file);
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, text);
	}
	await mkdir(folder, { recursive: true });
	await writeFile(join(folder, "tree.txt"), `${about.outline.join("\n")}\n`);
	await writeFile(
		join(folder, "settings.json"),
		`${JSON.stringify(about.settings, null, "\t")}\n`,
	);
	await writeFile(
		join(folder, INDEX),
		`${JSON.stringify(
			{
				madeBy: MADE_BY,
				place: {
					name: about.name,
					placeId: about.placeId,
					universeId: about.universeId,
				},
				scripts: files.map(({ text, path, bytes: _, isRead, ...script }) => ({
					...script,
					path: path.join("."),
					lines: text === "" ? 0 : text.split("\n").length,
					sum: createHash("md5").update(text).digest("hex").slice(0, 12),
					...(!isRead && { problem: "Studio didn't give out its text." }),
				})),
				remotes: about.remotes.map(({ path, class: kind }) => ({
					path: path.join("."),
					class: kind,
				})),
			},
			null,
			"\t",
		)}\n`,
	);
	return { about, files };
}

export type Pulled = Awaited<ReturnType<typeof pullScripts>>;

const lines = (text: string) => (text ? text.split("\n").length : 0);

/** What an agent hears about it. Everything else is in the files. */
export function describePull({ about, files }: Pulled, into: string) {
	const total = files.reduce((sum, { text }) => sum + lines(text), 0);
	const byClass = (kind: string) =>
		files.filter((file) => file.class === kind).length;
	const largest = [...new Map(files.map((file) => [file.text, file])).values()]
		.toSorted((a, b) => lines(b.text) - lines(a.text))
		.slice(0, 12)
		.map(({ file, text }) => `- ${file}: ${lines(text)} lines`);
	const unread = files.filter(({ isRead }) => !isRead).map(({ file }) => file);
	const signs = suspicious(files);
	const same = new Map<string, string[]>();
	for (const { file, text } of files) {
		if (text.length < 40) continue;
		same.set(text, [...(same.get(text) ?? []), file]);
	}
	const copies = [...same.values()]
		.filter((group) => group.length > 1)
		.sort((a, b) => b.length - a.length);
	const some = (list: string[], most = 12) =>
		[
			...list.slice(0, most).map((line) => `- ${line}`),
			...(list.length > most ? [`- and ${list.length - most} more`] : []),
		].join("\n");
	return [
		`“${about.name}” is in ${into}: ${files.length} scripts with ${total.toLocaleString("en")} lines (${byClass("Script")} Scripts, ${byClass("LocalScript")} LocalScripts, ${byClass("ModuleScript")} ModuleScripts), and ${about.remotes.length} remotes and bindables.`,
		`- scripts/: every script, where it was in the game\n- index.json: every script with its place, where it runs, its lines and a sum, and every remote\n- tree.txt: what's in the game\n- settings.json: the settings of Workspace, Lighting and the other services`,
		`Things in the services: ${Object.entries(about.counts)
			.filter(([, count]) => count > 0)
			.map(([name, count]) => `${name} ${count.toLocaleString("en")}`)
			.join(
				", ",
			)}${about.cells > 0 ? `, and terrain with ${about.cells.toLocaleString("en")} cells` : ""}.`,
		largest.length > 0 && `The largest scripts:\n${largest.join("\n")}`,
		copies.length > 0 &&
			`Scripts that are there several times, word for word:\n${some(copies.map((group) => `${group.length}×: ${group.slice(0, 3).join(", ")}${group.length > 3 ? ", …" : ""}`))}`,
		signs.length > 0 &&
			`Look at these closely, they may not belong in the game:\n${some(signs, 20)}`,
		unread.length > 0 &&
			`Studio didn't give out the text of these:\n${some(unread)}`,
	]
		.filter(Boolean)
		.join("\n\n");
}

/** Saves things of the game as a model file (.rbxm), which Rojo can bring back. */
export async function pullModel(
	studio: PulledStudio,
	paths: string[],
	file: string,
) {
	const answer = await ask(studio, { do_: "model", paths }, 5 * MINUTE);
	if (answer === "nothing") return 0;
	if (answer.startsWith("missing ")) {
		throw new Error(`There's no ${answer.slice(8)} in the game.`);
	}
	const data = await fetchKept(studio, answer);
	await mkdir(dirname(file), { recursive: true });
	await writeFile(file, data);
	return data.length;
}

/** Everything in the game, to make a second one of it. */
export type Whole = { data: Buffer; homes: string[]; settings: Settings };

export async function readWhole(studio: PulledStudio): Promise<Whole> {
	const { about } = unpack(
		await fetchKept(studio, await ask(studio, { do_: "scripts" }, 3 * MINUTE)),
	);
	const services = Object.keys(about.counts).filter(
		(name) => (about.counts[name] ?? 0) > 0,
	);
	const answer = await ask(
		studio,
		{ do_: "model", paths: [...services, "Workspace.Terrain"] },
		10 * MINUTE,
	);
	if (answer === "nothing") throw new Error("This place is empty.");
	const homes = JSON.parse(await ask(studio, { do_: "homes" })) as string[];
	const data = await fetchKept(studio, answer);
	await ask(studio, { do_: "forget" });
	return { data, homes, settings: about.settings };
}

/** Puts all of it into a place that's still empty. */
export async function fillWhole(
	studio: PulledStudio,
	{ data, homes, settings }: Whole,
) {
	for (let at = 0; at < data.length; at += PUSH) {
		await ask(studio, {
			do_: "push",
			at,
			whole: data.length,
			text: data.subarray(at, at + PUSH).toString("base64"),
		});
	}
	const answer = await ask(
		studio,
		{ do_: "fill", homes, settings },
		10 * MINUTE,
	);
	if (answer !== "ok") throw new Error(answer);
	await ask(studio, { do_: "forget" });
}

export const forgetPull = (studio: PulledStudio) =>
	ask(studio, { do_: "forget" }).catch(() => {});

/** A place file with nothing in it, for Studio to open. */
export const EMPTY_PLACE = Buffer.from(
	"PHJvYmxveCGJ/w0KGgoAAAAAAAAAAAAAAAAAAAAAAABQUk5UBgAAAAUAAAAAAAAAUAAAAAAARU5EAAAAAAAJAAAAAAAAADwvcm9ibG94Pg==",
	"base64",
);
