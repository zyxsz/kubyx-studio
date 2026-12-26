// Small solid shapes, drawn in pixels like the cubes in the background. Every step of a trail gets another one.

type Point = readonly [x: number, y: number];
type Corner = readonly [x: number, y: number, z: number];
/** Without dents, or its sides would cover each other wrongly. */
type Solid = { corners: Corner[]; sides: number[][] };

/** Seen a little from above. */
const UP = Math.cos(Math.PI / 6);
const DEPTH = Math.sin(Math.PI / 6);
/** Sides are a bit smaller than the shape, so a thin gap shows its edges. */
const SHRINK = 0.93;

/** A flat shape pulled up: `points` corners around the middle, from `low` to `high`. The top can be smaller. */
function prism(
	points: number,
	wide: number,
	low: number,
	high: number,
	{ top = 1, x = 0, y = 0 } = {},
): Solid {
	const ring = (z: number, scale: number) =>
		Array.from({ length: points }, (_, index): Corner => {
			const at = ((index + 0.5) / points) * Math.PI * 2;
			return [
				x + Math.cos(at) * wide * scale,
				y + Math.sin(at) * wide * scale,
				z,
			];
		});
	const around = Array.from({ length: points }, (_, index) => index);
	const next = (index: number) => (index + 1) % points;
	if (top === 0) {
		return {
			corners: [...ring(low, 1), [x, y, high]],
			sides: around.map((index) => [index, next(index), points]),
		};
	}
	return {
		corners: [...ring(low, 1), ...ring(high, top)],
		sides: [
			around.map((index) => points + index),
			...around.map((index) => [
				index,
				next(index),
				points + next(index),
				points + index,
			]),
		],
	};
}

const SQUARE = Math.SQRT2;

/** Each is made of one solid or more, the one in front first. */
const BLOCKS: Solid[][] = [
	// A cube
	[prism(4, SQUARE, -1, 1)],
	// A gem
	[
		{
			corners: [
				...prism(4, 1.45, 0, 1).corners.slice(0, 4),
				[0, 0, 1.55],
				[0, 0, -1.55],
			],
			sides: [0, 1, 2, 3].flatMap((index) => [
				[index, (index + 1) % 4, 4],
				[(index + 1) % 4, index, 5],
			]),
		},
	],
	// A small block on a large, flat one
	[prism(4, SQUARE * 0.6, 0, 1.15), prism(4, SQUARE * 1.05, -1, -0.08)],
	// A pillar with six sides
	[prism(6, 1.12, -1.15, 1.15)],
	// A pyramid
	[prism(4, SQUARE * 1.12, -1, 1.35, { top: 0 })],
	// Two slabs
	[prism(4, SQUARE * 1.02, 0.28, 1), prism(4, SQUARE * 1.02, -1, -0.28)],
	// A low drum
	[prism(10, 1.3, -0.72, 0.72)],
	// A block that gets narrower
	[prism(4, SQUARE * 1.1, -1, 1, { top: 0.55 })],
];

export type BlockSide = { corners: Point[]; light: number };

/** The sides of a shape you can see when it's turned by `angle`, with how much light falls on each. The front comes first. */
export function sidesOfBlock(
	block: number,
	size: number,
	angle: number,
): BlockSide[] {
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	return (BLOCKS[block % BLOCKS.length] ?? []).flatMap(({ corners, sides }) => {
		const turned = corners.map(
			([x, y, z]): Corner => [x * cos - y * sin, x * sin + y * cos, z],
		);
		const middle = [0, 1, 2].map(
			(axis) =>
				turned.reduce((sum, one) => sum + (one[axis] ?? 0), 0) / turned.length,
		);
		return sides.flatMap((side): BlockSide[] => {
			const points = side.map((index) => turned[index] as Corner);
			const [a, b, c] = points as [Corner, Corner, Corner];
			const [u, v] = [b, c].map((one) =>
				one.map((value, axis) => value - (a[axis] ?? 0)),
			) as [number[], number[]];
			const cross = [
				(u[1] ?? 0) * (v[2] ?? 0) - (u[2] ?? 0) * (v[1] ?? 0),
				(u[2] ?? 0) * (v[0] ?? 0) - (u[0] ?? 0) * (v[2] ?? 0),
				(u[0] ?? 0) * (v[1] ?? 0) - (u[1] ?? 0) * (v[0] ?? 0),
			];
			// Away from the middle, whichever way its corners go around.
			const out = cross.reduce(
				(sum, value, axis) =>
					sum + value * ((a[axis] ?? 0) - (middle[axis] ?? 0)),
				0,
			);
			const length = Math.hypot(...cross) * (out < 0 ? -1 : 1) || 1;
			const [nx = 0, ny = 0, nz = 0] = cross.map((value) => value / length);
			// Only the ones that look toward you.
			if (nz * DEPTH - ny * UP < 0.02) return [];
			const flat = points.map(
				([x, y, z]): Point => [x * size, (-y * DEPTH - z * UP) * size],
			);
			const [mx, my] = [0, 1].map(
				(axis) =>
					flat.reduce((sum, one) => sum + (one[axis] ?? 0), 0) / flat.length,
			) as [number, number];
			const toLight = Math.max(0, -Math.cos(Math.atan2(ny, nx) - Math.PI / 4));
			return [
				{
					light:
						0.24 + 0.5 * Math.max(0, nz) + 0.36 * (1 - Math.abs(nz)) * toLight,
					corners: flat.map(
						([x, y]): Point => [mx + (x - mx) * SHRINK, my + (y - my) * SHRINK],
					),
				},
			];
		});
	});
}
