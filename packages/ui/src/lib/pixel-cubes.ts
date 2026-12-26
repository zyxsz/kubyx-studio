import { LIGHT_CELL } from "@kubyx-studio/ui/lib/pixel-light";
import { isLitFine } from "@kubyx-studio/ui/lib/pixels";

export type PixelCube = {
	/** Where its middle is, from 0 to 1. */
	x: number;
	y: number;
	/** Half of an edge, in pixels of the page. */
	size: number;
	/** Where in its movement it begins, from 0 to 1. */
	turn: number;
	/** 1 sways once in 24 seconds. Below 0, it begins the other way. */
	speed: number;
	/** How bright it is, from 0 to 1. Dim ones look further away. */
	strength: number;
};

type Point = readonly [x: number, y: number];

/** Seen a little from above. */
const TILT = Math.PI / 6;
const UP = Math.cos(TILT);
const DEPTH = Math.sin(TILT);
/** The sides are a bit smaller than the cube, so a thin gap shows its edges. */
const SHRINK = 0.93;
const MOST_SWAY = Math.PI / 7;

/** How far a point is inside of a shape, or 0 outside. */
export function insideOf(corners: Point[], x: number, y: number) {
	let sign = 0;
	let closest = Number.POSITIVE_INFINITY;
	for (let index = 0; index < corners.length; index++) {
		const [ax, ay] = corners[index] as Point;
		const [bx, by] = corners[(index + 1) % corners.length] as Point;
		const area = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
		const side = Math.sign(area);
		if (side !== 0 && sign !== 0 && side !== sign) return 0;
		sign ||= side;
		closest = Math.min(closest, Math.abs(area) / Math.hypot(bx - ax, by - ay));
	}
	return Math.max(closest, 1e-6);
}

/** The two or three sides you can see, with how much light falls on each. */
export function sidesOf(size: number, angle: number) {
	const flat = (x: number, y: number, z: number): Point => [
		x,
		-y * DEPTH - z * UP,
	];
	const around = [0, 1, 2, 3].map((index) => angle + (index * Math.PI) / 2);
	const corner = (at: number, z: number) =>
		flat(
			Math.SQRT2 * size * Math.cos(at + Math.PI / 4),
			Math.SQRT2 * size * Math.sin(at + Math.PI / 4),
			z,
		);
	const sides = [
		{ light: 0.74, corners: around.map((at) => corner(at, size)) },
		...around
			// Only the ones that look toward you.
			.filter((at) => Math.sin(at) < -0.02)
			.map((at) => ({
				light: 0.2 + 0.36 * Math.max(0, -Math.cos(at - Math.PI / 4)),
				corners: [
					corner(at - Math.PI / 2, size),
					corner(at, size),
					corner(at, -size),
					corner(at - Math.PI / 2, -size),
				],
			})),
	];
	return sides.map(({ light, corners }) => {
		const middle = [0, 1].map(
			(axis) => corners.reduce((sum, point) => sum + (point[axis] ?? 0), 0) / 4,
		);
		const [mx = 0, my = 0] = middle;
		return {
			light,
			corners: corners.map(
				([x, y]): Point => [mx + (x - mx) * SHRINK, my + (y - my) * SHRINK],
			),
		};
	});
}

/** Draws the cubes into an empty picture of `w` × `h` cells. */
export function paintCubes(
	data: Uint8ClampedArray,
	w: number,
	h: number,
	time: number,
	cubes: PixelCube[],
) {
	data.fill(0);
	for (const { x, y, size, turn, speed, strength } of cubes) {
		const half = size / LIGHT_CELL;
		const float = Math.sin((time / 9 + turn) * 2 * Math.PI) * half * 0.22;
		const cx = x * w;
		const cy = y * h + float;
		// It sways around its corner. Turned all the way, it would look like a flat box in between.
		const sway = Math.sin((turn + (time * speed) / 24) * 2 * Math.PI);
		const sides = sidesOf(half, Math.PI / 4 + sway * MOST_SWAY);
		const reach = Math.ceil(half * 1.8);
		const fromX = Math.max(0, Math.floor(cx - reach));
		const toX = Math.min(w - 1, Math.ceil(cx + reach));
		const fromY = Math.max(0, Math.floor(cy - reach));
		const toY = Math.min(h - 1, Math.ceil(cy + reach));
		for (let row = fromY; row <= toY; row++) {
			for (let column = fromX; column <= toX; column++) {
				const side = sides.find(
					({ corners }) =>
						insideOf(corners, column + 0.5 - cx, row + 0.5 - cy) > 0,
				);
				if (!side || !isLitFine(side.light, column, row)) continue;
				const at = (row * w + column) * 4;
				data[at] = 214;
				data[at + 1] = 210;
				data[at + 2] = 232;
				data[at + 3] = 125 * strength;
			}
		}
	}
}
