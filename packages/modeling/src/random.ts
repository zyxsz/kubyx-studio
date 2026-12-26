import { clamp, type Paint, type Rgb, rgb } from "./color";

/** Chance that comes out the same every time, so a model doesn't change when it's built again. */
export type Dice = ReturnType<typeof dice>;
export function dice(seed = 1) {
	let state = Math.imul(seed + 1, 2654435761) >>> 0 || 1;
	const next = () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	const between = (from = 0, to = 1) => from + (to - from) * next();
	return {
		/** Any number from `from` to `to`. */
		between,
		/** A whole number, both ends included. */
		whole: (from: number, to: number) => Math.floor(between(from, to + 1)),
		/** From -`by` to `by`. */
		around: (by: number) => between(-by, by),
		chance: (share: number) => next() < share,
		pick: <One>(list: readonly One[]) =>
			list[Math.floor(next() * list.length)] as One,
		/** Nearly the same color. 0.1 is a lot. */
		vary: (paint: Paint, by = 0.06): Rgb => {
			const light = 1 + between(-by, by);
			const warm = between(-by, by) * 0.2;
			const [r, g, b] = rgb(paint);
			return [
				clamp(r * light + warm),
				clamp(g * light),
				clamp(b * light - warm),
			];
		},
	};
}

const at = (x: number, y: number, z: number) => {
	let h =
		Math.imul(x | 0, 374761393) +
		Math.imul(y | 0, 668265263) +
		Math.imul(z | 0, 1440662683);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 2 - 1;
};
const soft = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** A smooth, uneven field from -1 to 1. Divide places by the size of its waves. */
export function noise(x: number, y = 0, z = 0) {
	const [X, Y, Z] = [Math.floor(x), Math.floor(y), Math.floor(z)];
	const [u, v, w] = [soft(x - X), soft(y - Y), soft(z - Z)];
	const row = (dy: number, dz: number) => {
		const from = at(X, Y + dy, Z + dz);
		return from + (at(X + 1, Y + dy, Z + dz) - from) * u;
	};
	const sheet = (dz: number) => row(0, dz) + (row(1, dz) - row(0, dz)) * v;
	return sheet(0) + (sheet(1) - sheet(0)) * w;
}

/** Noise with smaller waves on the large ones, as in rocks and hills. */
export function fractal(x: number, y = 0, z = 0, layers = 3) {
	let [sum, most, height, scale] = [0, 0, 1, 1];
	for (let layer = 0; layer < layers; layer++) {
		sum += height * noise(x * scale + layer * 7.1, y * scale, z * scale);
		most += height;
		height *= 0.5;
		scale *= 2.03;
	}
	return sum / most;
}
