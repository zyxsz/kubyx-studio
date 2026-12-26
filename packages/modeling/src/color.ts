import { Color } from "three";

/** Red, green and blue from 0 to 1, as they're written in "#rrggbb". */
export type Rgb = [number, number, number];
export type Paint = string | Rgb;
/** Where on the shape a color is asked for: the place, and how far up it is, from 0 to 1. */
export type PaintSpot = { x: number; y: number; z: number; up: number };
/** One color, or one for every place on the shape. */
export type Fill = Paint | ((at: PaintSpot) => Paint);

export const clamp = (value: number, low = 0, high = 1) =>
	Math.min(high, Math.max(low, value));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0 before `from`, 1 after `to`, and a soft way between them. */
export const smooth = (from: number, to: number, value: number) => {
	const t = clamp((value - from) / (to - from));
	return t * t * (3 - 2 * t);
};

const named = new Color();
const known = new Map<string, Rgb>();
export function rgb(paint: Paint): Rgb {
	if (typeof paint !== "string") return paint;
	const before = known.get(paint);
	if (before) return before;
	named.set(paint);
	const { r, g, b } = named.getRGB({ r: 0, g: 0, b: 0 }, "srgb");
	const found: Rgb = [r, g, b];
	known.set(paint, found);
	return found;
}

export const mix = (a: Paint, b: Paint, t: number): Rgb => {
	const [one, other] = [rgb(a), rgb(b)];
	return [0, 1, 2].map((index) =>
		lerp(one[index] ?? 0, other[index] ?? 0, clamp(t)),
	) as Rgb;
};
/** Lighter from 0 to 1, darker below 0. */
export const lighten = (paint: Paint, by: number) =>
	mix(paint, by > 0 ? "#ffffff" : "#000000", Math.abs(by));

/** What a color is at a place. */
export const paintAt = (fill: Fill, at: PaintSpot): Rgb =>
	rgb(typeof fill === "function" ? fill(at) : fill);
/** Darker at the bottom and lighter at the top, which makes a plain part look lit. */
export const shaded =
	(fill: Fill, bottom = -0.14, top = 0.08): Fill =>
	(at) =>
		lighten(paintAt(fill, at), lerp(bottom, top, at.up));
