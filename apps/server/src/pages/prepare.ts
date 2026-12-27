import { randomUUID } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { dirname, extname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const MOST = 600_000;
const MAX_PICTURE = 6_000_000;
const types: Record<string, string> = {
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".gif": "image/gif",
	".webp": "image/webp",
	".svg": "image/svg+xml",
};

/** The page grows with its content, so a height of the window has no meaning, and would grow with it forever. */
export function windowHeights(html: string) {
	const css = [
		...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi),
		...html.matchAll(/\sstyle=(?:"([^"]*)"|'([^']*)')/gi),
	]
		.map(([, one, two]) => one ?? two ?? "")
		.join("\n");
	return [
		...new Set(css.match(/(?<![\w-])\d*\.?\d+[sdl]?v(?:h|b|max)\b/gi) ?? []),
	];
}

/** Films stay files, because inside the page they'd make it far too large. */
export const filmTypes: Record<string, string> = {
	".mp4": "video/mp4",
	".webm": "video/webm",
};
export const MAX_FILM = 200_000_000;
/** Where a page finds its films. */
export const FILMS = "/pages/films/";

const isElsewhere = (path: string) =>
	/^(https?:|data:|blob:|#|\/\/)/i.test(path) || path === "";

/** Puts pictures from this PC into the page itself, because a page can't reach files. */
async function withPictures(html: string, folder: string) {
	const missing: string[] = [];
	const known = new Map<string, string>();
	const films = new Map<string, string>();
	const found = [
		...html.matchAll(/\bsrc\s*=\s*"([^"]+)"|\bsrc\s*=\s*'([^']+)'/gi),
		...html.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi),
	].map(([, one, two]) => one ?? two ?? "");
	for (const path of new Set(found)) {
		if (isElsewhere(path)) continue;
		const file = path.startsWith("file:")
			? fileURLToPath(path)
			: isAbsolute(path)
				? path
				: resolve(folder, path);
		const ending = extname(file).toLowerCase();
		const type = types[ending];
		// A script of its own can't come along either.
		const size = await stat(file).then(
			({ size }) => size,
			() => -1,
		);
		if (ending in filmTypes && size >= 0 && size <= MAX_FILM) {
			const name = `${randomUUID()}${ending}`;
			films.set(name, file);
			known.set(path, `${FILMS}${name}`);
			continue;
		}
		if (!type || size < 0 || size > MAX_PICTURE) {
			missing.push(path);
			continue;
		}
		known.set(
			path,
			`data:${type};base64,${(await readFile(file)).toString("base64")}`,
		);
	}
	let whole = html;
	for (const [path, data] of known) whole = whole.replaceAll(path, () => data);
	return { html: whole, missing, films };
}

/** Reads what the agent wrote, from its call or from a file, and makes it whole. */
export async function prepare(
	{ html, path }: { html?: string; path?: string },
	project: string,
) {
	if (Boolean(html) === Boolean(path)) {
		throw new Error("Give either `html` or `path`.");
	}
	const file = path && resolve(project, path);
	const text = file
		? await readFile(file, "utf8").catch(() => {
				throw new Error(`${path} can't be read.`);
			})
		: (html ?? "");
	if (text.length > MOST) {
		throw new Error(
			`This page has ${text.length.toLocaleString("en-US")} letters, and at most ${MOST.toLocaleString("en-US")} fit. Pictures and films inside it as base64 are the usual reason: give their path in \`src\` instead, and they don't count.`,
		);
	}
	const heights = windowHeights(text);
	if (heights.length > 0) {
		throw new Error(
			`The page is as tall as its content, so ${heights.join(", ")} has no meaning in it. Use pixels, or let the content decide.`,
		);
	}
	return withPictures(text, file ? dirname(file) : project);
}
