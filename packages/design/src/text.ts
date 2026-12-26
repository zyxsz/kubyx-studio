// How Roblox lays out text, with a browser's own fonts. The engine measures with it and the painter draws with it, each in
// its own thread, so both load the same faces.

import type { Face } from "./types";

export type Font = {
	name: string;
	weight: number;
	style: string;
	/** The font's whole height for a size of 1. Roblox's text size is that height. */
	ratio: number;
	/** Above and below the baseline. Missing when the font couldn't be loaded. */
	up?: number;
	down?: number;
};

/** One stretch of rich text that looks the same. */
type Run = {
	text: string;
	bold?: boolean;
	italic?: boolean;
	under?: boolean;
	strike?: boolean;
	color?: string;
	size?: number;
	weight?: number;
};

export type Line = {
	parts: { run: Run; text: string; w: number }[];
	w: number;
};

const faces = new Map<string, Promise<void>>();
const fonts = new Map<string, Font>();
const widths = new Map<string, number>();
const pen = new OffscreenCanvas(1, 1).getContext(
	"2d",
) as OffscreenCanvasRenderingContext2D;

const keyOf = (family: string, weight: number | string, style: string) =>
	`${family}|${weight}|${style === "italic" || style === "i" ? "i" : "n"}`;

/** Loads the faces that aren't there yet. One that can't be loaded is left out. */
export async function loadFonts(list: Face[], base: string) {
	const all =
		typeof document === "undefined"
			? (self as unknown as { fonts: FontFaceSet }).fonts
			: document.fonts;
	await Promise.all(
		list.map((face) => {
			const { family, weight, style, url, range } = face;
			const key = keyOf(family, weight, style);
			const known = faces.get(key);
			if (known) return known;
			const loading = (async () => {
				const name = `rbx-${family}`;
				const loaded = await new FontFace(name, `url("${base}${url}")`, {
					weight: range ?? String(weight),
					style,
				}).load();
				(all as unknown as { add(face: FontFace): void }).add(loaded);
				pen.font = `${style} ${weight} 1000px "${name}"`;
				const size = pen.measureText("x");
				fonts.set(key, {
					name,
					weight,
					style,
					up: size.fontBoundingBoxAscent / 1000,
					down: size.fontBoundingBoxDescent / 1000,
					ratio:
						(size.fontBoundingBoxAscent + size.fontBoundingBoxDescent) / 1000,
				});
				widths.clear();
			})().catch(() => {
				faces.delete(key);
			});
			faces.set(key, loading);
			return loading;
		}),
	);
}

/** The face itself, or the closest weight of its family. */
export function fontOf(key: string): Font {
	const known = fonts.get(key);
	if (known) return known;
	const [family = "", weight = "400", style] = key.split("|");
	let best: { far: number; font: Font } | undefined;
	for (const [other, font] of fonts) {
		const [name, heavy] = other.split("|");
		if (name !== family) continue;
		const far = Math.abs(Number(heavy) - Number(weight));
		if (!best || far < best.far) best = { far, font };
	}
	return (
		best?.font ?? {
			name: "sans-serif",
			weight: Number(weight),
			style: style === "i" ? "italic" : "normal",
			ratio: 1.2,
		}
	);
}

/**
 * Roblox draws letters one pixel larger than the size asked for, in a line as tall as the size, and rounds a line's width.
 * Measured in Studio with 648 texts in 8 faces from 12 to 100 pixels: right in 637, one pixel off in the rest.
 */
export const cssFont = (font: Font, size: number, zoom = 1) =>
	`${font.style} ${font.weight} ${((size + 1) / font.ratio) * zoom}px "${font.name}"`;

const entities: Record<string, string> = {
	"&lt;": "<",
	"&gt;": ">",
	"&quot;": '"',
	"&apos;": "'",
	"&amp;": "&",
};

/** Roblox's rich text, as runs. */
export function runsOf(text: string, isRich: boolean): Run[] {
	if (!isRich) return [{ text }];
	const runs: Run[] = [];
	const stack: Omit<Run, "text">[] = [{}];
	for (const part of text.split(/(<[^>]*>)/)) {
		if (!part) continue;
		const now = stack.at(-1) ?? {};
		const tag = /^<(\/?)\s*([a-z]+)\b([^>]*?)\/?>$/i.exec(part);
		if (!tag) {
			runs.push({
				...now,
				text: part.replace(
					/&(lt|gt|quot|apos|amp);/g,
					(name) => entities[name] ?? name,
				),
			});
			continue;
		}
		const [, isEnd, name, rest = ""] = tag;
		if (name === "br") runs.push({ ...now, text: "\n" });
		else if (isEnd) {
			if (stack.length > 1) stack.pop();
		} else {
			const next = { ...now };
			const at = (key: string) =>
				new RegExp(`${key}\\s*=\\s*["']([^"']*)["']`).exec(rest)?.[1];
			if (name === "b") next.bold = true;
			else if (name === "i") next.italic = true;
			else if (name === "u") next.under = true;
			else if (name === "s") next.strike = true;
			else if (name === "font") {
				const [color, size, weight] = [at("color"), at("size"), at("weight")];
				if (color) next.color = color;
				if (size) next.size = Number(size);
				if (weight) {
					next.weight =
						Number(weight) ||
						({ bold: 700, heavy: 900 } as Record<string, number>)[weight];
				}
			}
			stack.push(next);
		}
	}
	return runs;
}

export function widthOf(text: string, font: Font, size: number) {
	const css = cssFont(font, size);
	const key = `${css}|${text}`;
	let width = widths.get(key);
	if (width === undefined) {
		pen.font = css;
		width = pen.measureText(text).width;
		if (widths.size > 20_000) widths.clear();
		widths.set(key, width);
	}
	return width;
}

export const runFont = (base: Font, run: Run): Font =>
	run.bold || run.weight || run.italic
		? {
				...base,
				weight: run.weight ?? Math.max(base.weight, 700),
				style: run.italic ? "italic" : base.style,
			}
		: base;

/** Breaks a text into lines the way Roblox does: at spaces, and inside a word only when it's wider than the box. */
export function lay(
	text: string,
	fontKey: string,
	size: number,
	width: number,
	isRich: boolean,
): Line[] {
	const base = fontOf(fontKey);
	const lines: Line[] = [];
	let line: Line = { parts: [], w: 0 };
	const push = () => {
		lines.push(line);
		line = { parts: [], w: 0 };
	};
	const add = (run: Run, piece: string, w: number) => {
		line.parts.push({ run, text: piece, w });
		line.w += w;
	};
	for (const run of runsOf(text, isRich)) {
		const font = runFont(base, run);
		const tall = run.size ?? size;
		for (const [index, row] of run.text.split("\n").entries()) {
			if (index > 0) push();
			if (width <= 0) {
				if (row) add(run, row, widthOf(row, font, tall));
				continue;
			}
			for (const word of row.match(/\s+|\S+/g) ?? []) {
				const w = widthOf(word, font, tall);
				const isSpace = /^\s/.test(word);
				if (!isSpace && line.w + w > width + 0.5 && line.parts.length) push();
				if (!isSpace && w > width + 0.5) {
					let piece = "";
					for (const letter of word) {
						if (
							piece &&
							line.w + widthOf(piece + letter, font, tall) > width + 0.5
						) {
							add(run, piece, widthOf(piece, font, tall));
							push();
							piece = "";
						}
						piece += letter;
					}
					add(run, piece, widthOf(piece, font, tall));
					continue;
				}
				if (isSpace && !line.parts.length && lines.length) continue;
				add(run, word, w);
			}
		}
	}
	push();
	for (const one of lines) {
		// A line's last space takes no room.
		const last = one.parts.at(-1);
		if (width > 0 && last && /^\s+$/.test(last.text) && one.parts.length > 1) {
			one.w -= last.w;
			one.parts.pop();
		}
		one.w = Math.round(one.w);
	}
	return lines;
}

/** "width|lines", which is all the engine needs to know. */
export function measure(
	text: string,
	font: string,
	size: number,
	width: number,
	isRich: boolean,
) {
	const lines = lay(text, font, size, width, isRich);
	return `${Math.max(...lines.map(({ w }) => w))}|${lines.length}`;
}
