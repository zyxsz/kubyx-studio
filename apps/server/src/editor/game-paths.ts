import { readFile, stat } from "node:fs/promises";
import { relative, resolve } from "node:path";
import type { OutputLine } from "@kubyx-studio/api/editor";

// Studio talks about "ServerScriptService.Shop:12", and the editor about "src/server/Shop.luau". The map Rojo makes knows
// both.

type Node = {
	name: string;
	filePaths?: string[];
	children?: Node[];
};

export type GamePaths = {
	/** By its place in the game, in small letters. */
	files: Map<string, string>;
	/** By its path in the Project, in small letters. */
	places: Map<string, string>;
};

export function readPaths(root: Node, project: string): GamePaths {
	const files = new Map<string, string>();
	const places = new Map<string, string>();
	const walk = (node: Node, at: string) => {
		const script = node.filePaths?.find((path) => /\.luau?$/i.test(path));
		if (script && at) {
			const path = relative(project, resolve(project, script)).replaceAll(
				"\\",
				"/",
			);
			files.set(at.toLowerCase(), path);
			if (!places.has(path.toLowerCase())) places.set(path.toLowerCase(), at);
		}
		for (const child of node.children ?? []) {
			walk(child, at ? `${at}.${child.name}` : child.name);
		}
	};
	walk(root, "");
	return { files, places };
}

const known = new Map<string, { at: number; paths: GamePaths }>();
const none: GamePaths = { files: new Map(), places: new Map() };

/** Reading the map of a large game takes a moment, so it only happens when there's a new one. */
export async function pathsIn(map: string, project: string) {
	const at = await stat(map).then(
		({ mtimeMs }) => mtimeMs,
		() => 0,
	);
	if (at === 0) return none;
	const before = known.get(map);
	if (before?.at === at) return before.paths;
	try {
		const paths = readPaths(JSON.parse(await readFile(map, "utf8")), project);
		known.set(map, { at, paths });
		return paths;
	} catch {
		return none;
	}
}

/** While someone plays, their scripts are copies somewhere else. */
const original = (path: string) =>
	path
		.replace(/^game\./i, "")
		.replace(
			/^Players\.[^.]+\.PlayerScripts\./i,
			"StarterPlayer.StarterPlayerScripts.",
		)
		.replace(/^Players\.[^.]+\.PlayerGui\./i, "StarterGui.")
		.replace(/^Players\.[^.]+\.Backpack\./i, "StarterPack.");

/** "ServerScriptService.Shop:12:", "Script 'ServerScriptService.Shop', Line 12" and "…Shop, line 12 - function buy". */
const sources = [
	/^(?:\[string ")?([A-Za-z][\w .@()[\]-]*?\.[\w .@()[\]-]+?)(?:"\])?:(\d+)(?=[:\s]|$)/,
	/Script '([^']+)', Line (\d+)/i,
	/^\s*([A-Za-z][\w .@()[\]-]*?\.[\w .@()[\]-]+?),? line (\d+)/i,
	// Somewhere inside, such as after "Requested module experienced an error".
	/\b((?:ServerScriptService|ServerStorage|ReplicatedStorage|ReplicatedFirst|StarterPlayer|StarterGui|StarterPack|Players|Workspace)\.[\w.@-]+):(\d+)/,
];

export function sourceIn(text: string, { files }: GamePaths) {
	for (const source of sources) {
		const [, path = "", line] = text.match(source) ?? [];
		const file = path && files.get(original(path).toLowerCase());
		if (file) return { path: file, line: Number(line) };
	}
	return undefined;
}

const levelOf = (text: string): OutputLine["level"] =>
	/^\s*(Stack Begin|Stack End|Script '|.*, line \d+)/i.test(text)
		? "trace"
		: /^[^\s:]+(?:\.[^:]*)?:\d+: |attempt to |is not a valid member|experienced an error|^error\b/i.test(
					text,
				)
			? "error"
			: /infinite yield|^warning\b|deprecated/i.test(text)
				? "warning"
				: "info";

/** Studio's output, with the file behind each line that names a script. */
export const readOutput = (text: string, paths: GamePaths): OutputLine[] =>
	text
		.split("\n")
		.map((line) => line.trimEnd())
		.filter((line) => line && !/^Stack (Begin|End)$/.test(line))
		.map((line) => {
			const source = sourceIn(line, paths);
			return {
				text: line.slice(0, 2000),
				level: levelOf(line),
				...(source && { source }),
			};
		});
