import { noise } from "./random";

// Drawing on the ground: places are [x, z], and an area says how far away its edge is. Below 0 is inside.

export type Flat = [x: number, z: number];
export type Area = (x: number, z: number) => number;

/** A smooth line through all points. Closed, it comes back to the first. */
export function curve<Point extends number[]>(
	points: Point[],
	steps = 8,
	isClosed = false,
): Point[] {
	const count = points.length;
	const at = (index: number) =>
		points[
			isClosed
				? (index + count) % count
				: Math.max(0, Math.min(count - 1, index))
		] as Point;
	const line: Point[] = [];
	for (let index = 0; index < (isClosed ? count : count - 1); index++) {
		const [a, b, c, d] = [-1, 0, 1, 2].map((by) => at(index + by)) as [
			Point,
			Point,
			Point,
			Point,
		];
		for (let step = 0; step < steps; step++) {
			const t = step / steps;
			line.push(
				b.map((_, axis) => {
					const [p, q, r, s] = [a, b, c, d].map((one) => one[axis] ?? 0) as [
						number,
						number,
						number,
						number,
					];
					return (
						0.5 *
						(2 * q +
							(r - p) * t +
							(2 * p - 5 * q + 4 * r - s) * t * t +
							(3 * q - p - 3 * r + s) * t * t * t)
					);
				}) as Point,
			);
		}
	}
	if (!isClosed) line.push([...at(count - 1)] as Point);
	return line;
}

const toSegment = (x: number, z: number, [ax, az]: Flat, [bx, bz]: Flat) => {
	const [dx, dz] = [bx - ax, bz - az];
	const long = dx * dx + dz * dz;
	const t = long
		? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / long))
		: 0;
	return Math.hypot(x - ax - dx * t, z - az - dz * t);
};

export const circle =
	([cx, cz]: Flat, radius: number): Area =>
	(x, z) =>
		Math.hypot(x - cx, z - cz) - radius;
export const rectangle =
	([cx, cz]: Flat, [width, depth]: Flat, round = 0): Area =>
	(x, z) => {
		const dx = Math.abs(x - cx) - width / 2 + round;
		const dz = Math.abs(z - cz) - depth / 2 + round;
		return (
			Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) +
			Math.min(Math.max(dx, dz), 0) -
			round
		);
	};
/** A path or a river of this width along points. Use `curve` first to have it bend. */
export const path =
	(points: Flat[], width: number): Area =>
	(x, z) => {
		let nearest = Number.POSITIVE_INFINITY;
		for (let index = 1; index < points.length; index++) {
			nearest = Math.min(
				nearest,
				toSegment(x, z, points[index - 1] as Flat, points[index] as Flat),
			);
		}
		return nearest - width / 2;
	};
export const polygon =
	(points: Flat[]): Area =>
	(x, z) => {
		let nearest = Number.POSITIVE_INFINITY;
		let isInside = false;
		for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
			const [a, b] = [points[i] as Flat, points[j] as Flat];
			nearest = Math.min(nearest, toSegment(x, z, a, b));
			if (
				a[1] > z !== b[1] > z &&
				x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]
			) {
				isInside = !isInside;
			}
		}
		return isInside ? -nearest : nearest;
	};
export const together =
	(...areas: Area[]): Area =>
	(x, z) =>
		Math.min(...areas.map((area) => area(x, z)));
export const without =
	(area: Area, ...holes: Area[]): Area =>
	(x, z) =>
		Math.max(area(x, z), ...holes.map((hole) => -hole(x, z)));
export const overlap =
	(...areas: Area[]): Area =>
	(x, z) =>
		Math.max(...areas.map((area) => area(x, z)));
export const grow =
	(area: Area, by: number): Area =>
	(x, z) =>
		area(x, z) - by;
/** An edge as if drawn by hand. `size` is how long its waves are. */
export const rough =
	(area: Area, by: number, size = 5, seed = 0): Area =>
	(x, z) =>
		area(x, z) + by * noise(x / size + seed * 9.7, seed, z / size);

/** Places along a line, `every` studs, `aside` to its left. `turn` is the way it goes, in degrees. */
export function along(line: Flat[], every: number, aside = 0) {
	const found: { x: number; z: number; turn: number }[] = [];
	let left = every / 2;
	for (let index = 1; index < line.length; index++) {
		const [[ax, az], [bx, bz]] = [line[index - 1] as Flat, line[index] as Flat];
		const long = Math.hypot(bx - ax, bz - az);
		if (!long) continue;
		const [dx, dz] = [(bx - ax) / long, (bz - az) / long];
		for (; left <= long; left += every) {
			found.push({
				x: ax + dx * left + dz * aside,
				z: az + dz * left - dx * aside,
				turn: (Math.atan2(-dx, -dz) * 180) / Math.PI,
			});
		}
		left -= long;
	}
	return found;
}
