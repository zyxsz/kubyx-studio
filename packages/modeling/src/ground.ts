import {
	type Fill,
	lerp,
	lighten,
	mix,
	type Paint,
	paintAt,
	type Rgb,
} from "./color";
import { type Area, curve, type Flat, polygon } from "./plan";
import { type Dice, fractal } from "./random";
import { type Point, Shape, surface } from "./shape";

type Layer = {
	/** Where it lies. The later ones lie on the earlier ones. */
	where: Area;
	material?: string;
	color: Fill;
	/** How much higher or lower it is than the ground, such as -0.15 for a path. A step gets a small wall. */
	step?: number;
	wall?: { material?: string; color: Fill };
};

/** The corners in the order that has them look this way. */
function facing(points: Point[], [x, y, z]: Point) {
	const [a, b, c] = points as [Point, Point, Point];
	const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
	const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
	const looks =
		(uy * vz - uz * vy) * x + (uz * vx - ux * vz) * y + (ux * vy - uy * vx) * z;
	return looks < 0 ? points.toReversed() : points;
}

/** Colors that change over an area like patches of grass. Two or three nearly the same look best. */
export const patches =
	(colors: Paint[], size = 11, seed = 0): Fill =>
	({ x, z }) => {
		const field = fractal(x / size + seed * 5.3, seed, z / size) * 0.5 + 0.5;
		const at =
			Math.min(0.999, Math.max(0, (field - 0.25) * 2)) * (colors.length - 1);
		const index = Math.floor(at);
		const color = mix(
			colors[index] as Paint,
			colors[index + 1] ?? (colors[index] as Paint),
			at - index,
		);
		return lighten(color, fractal(x * 0.9, 3 + seed, z * 0.9, 1) * 0.05);
	};

/** Uneven land with paths, beaches and rivers in it, whose edges are as sharp as they are drawn. */
export function ground({
	from,
	to,
	every = 1.6,
	height = () => 0,
	inside,
	material = "Grass",
	color,
	layers = [],
	dark,
	soft = true,
}: {
	from: Flat;
	to: Flat;
	/** How large its squares are, in studs. */
	every?: number;
	height?: (x: number, z: number) => number;
	/** Nothing is made outside of it. */
	inside?: Area;
	material?: string;
	color: Fill;
	layers?: Layer[];
	/** How dark it is under things, from 0 to 1. A Layout has it as `dark`. */
	dark?: (x: number, z: number) => number;
	soft?: boolean;
}) {
	const shape = new Shape();
	const [wide, deep] = [
		Math.ceil((to[0] - from[0]) / every),
		Math.ceil((to[1] - from[1]) / every),
	];
	if (wide * deep > 200_000)
		throw new Error("The ground has too many squares. Make `every` larger.");
	const group = soft ? surface() : 0;
	const lift = (x: number, z: number, layer?: Layer) =>
		height(x, z) + (layer?.step ?? 0);
	const tint = (fill: Fill, [x, y, z]: Point): Rgb => {
		const paint = paintAt(fill, { x, y, z, up: 1 });
		const shadow = dark?.(x, z) ?? 0;
		return shadow ? mix(paint, lighten(paint, -0.75), shadow) : paint;
	};
	const lay = (outline: Flat[], layer?: Layer) => {
		const points = outline.map(([x, z]): Point => [x, lift(x, z, layer), z]);
		const paints = points.map((point) => tint(layer?.color ?? color, point));
		for (let index = 2; index < points.length; index++) {
			const [a, b, c] = [points[0], points[index - 1], points[index]] as [
				Point,
				Point,
				Point,
			];
			if (
				Math.abs(
					(b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]),
				) < 1e-6
			)
				continue;
			const looksUp =
				(b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0;
			const [pa, pb, pc] = [paints[0], paints[index - 1], paints[index]] as [
				Rgb,
				Rgb,
				Rgb,
			];
			if (looksUp)
				shape.triangle(
					a,
					b,
					c,
					[pa, pb, pc],
					layer?.material ?? material,
					group,
				);
			else
				shape.triangle(
					a,
					c,
					b,
					[pa, pc, pb],
					layer?.material ?? material,
					group,
				);
		}
	};
	/** Cuts an outline where an area ends: what's inside, the rest, and the cut itself. */
	const split = (outline: Flat[], area: Area) => {
		const far = outline.map(([x, z]) => area(x, z));
		if (far.every((one) => one <= 0))
			return { within: outline, rest: [], edge: [] };
		if (far.every((one) => one > 0))
			return { within: [], rest: outline, edge: [] };
		const [within, rest, edge]: Flat[][] = [[], [], []];
		outline.forEach((point, index) => {
			const next = (index + 1) % outline.length;
			const [a, b] = [far[index] ?? 0, far[next] ?? 0];
			(a <= 0 ? within : rest)?.push(point);
			if (a <= 0 === b <= 0) return;
			const t = a / (a - b);
			const other = outline[next] as Flat;
			const cut: Flat = [
				lerp(point[0], other[0], t),
				lerp(point[1], other[1], t),
			];
			within?.push(cut);
			rest?.push(cut);
			edge?.push(cut);
		});
		return { within: within ?? [], rest: rest ?? [], edge: edge ?? [] };
	};
	const walls: { edge: Flat[]; layer: Layer; below?: Layer }[] = [];
	const fill = (outline: Flat[], from: number) => {
		let left = outline;
		for (let index = from; index >= 0 && left.length > 2; index--) {
			const layer = layers[index] as Layer;
			const { within, rest, edge } = split(left, layer.where);
			if (within.length > 2) lay(within, layer);
			if (edge.length === 2 && layer.step) walls.push({ edge, layer });
			left = rest;
		}
		if (left.length > 2) lay(left);
	};
	for (let i = 0; i < wide; i++) {
		for (let j = 0; j < deep; j++) {
			const [x, z] = [from[0] + i * every, from[1] + j * every];
			// Every other square is halved the other way, so no lines run over the land.
			const corners: Flat[] = [
				[x, z],
				[x, z + every],
				[x + every, z + every],
				[x + every, z],
			];
			const halves =
				(i + j) % 2
					? [
							[0, 1, 2],
							[0, 2, 3],
						]
					: [
							[0, 1, 3],
							[1, 2, 3],
						];
			for (const half of halves) {
				const outline = half.map((index) => corners[index] as Flat);
				const kept = inside ? split(outline, inside).within : outline;
				if (kept.length > 2) fill(kept, layers.length - 1);
			}
		}
	}
	for (const { edge, layer } of walls) {
		const [a, b] = edge as [Flat, Flat];
		const step = layer.step ?? 0;
		const [ga, gb] = [height(...a), height(...b)];
		const wall = layer.wall ?? { material: "Ground", color: "#6b4d35" };
		const points: Point[] = [
			[a[0], ga, a[1]],
			[b[0], gb, b[1]],
			[b[0], gb + step, b[1]],
			[a[0], ga + step, a[1]],
		];
		// The wall looks to its lower side.
		const [mx, mz] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
		const [nx, nz] = [-(b[1] - a[1]), b[0] - a[0]];
		const long = Math.hypot(nx, nz) || 1;
		const isIn =
			layer.where(mx + (nx / long) * 0.05, mz + (nz / long) * 0.05) < 0;
		const way = isIn === step < 0 ? 1 : -1;
		shape.face(
			facing(points, [nx * way, 0, nz * way]),
			wall.color,
			wall.material ?? "Ground",
		);
	}
	return shape;
}

/** An island or a plateau: rock around it, and grass on top that hangs over the edge a little. */
export function cliff({
	outline,
	bottom,
	top,
	material = "Slate",
	color = "#6e6470",
	grass = { material: "Grass", color: "#5f9a3c" },
	out = 1.6,
	uneven = 0.8,
	rows,
	every = 1.8,
	seed = 0,
	lip = 0.55,
}: {
	outline: Flat[];
	bottom: number;
	top: number;
	material?: string;
	color?: Fill;
	/** Nothing puts bare rock on top. */
	grass?: { material?: string; color: Fill } | null;
	/** How much wider it is at the bottom. */
	out?: number;
	uneven?: number;
	/** Layers of rock, one over the other. */
	rows?: number;
	/** How wide each block of rock is, in studs. */
	every?: number;
	seed?: number;
	lip?: number;
}) {
	const shape = new Shape();
	const area = outline.reduce((sum, [x, z], index) => {
		const [nx, nz] = outline[(index + 1) % outline.length] as Flat;
		return sum + x * nz - nx * z;
	}, 0);
	// One way around for all of them.
	const round = curve(area > 0 ? outline.toReversed() : outline, 10, true);
	const lengths = round.map(([x, z], index) => {
		const [nx, nz] = round[(index + 1) % round.length] as Flat;
		return Math.hypot(nx - x, nz - z);
	});
	const total = lengths.reduce((sum, one) => sum + one, 0);
	const many = Math.max(8, Math.round(total / every));
	const edge: Flat[] = [];
	let [index, gone] = [0, 0];
	for (let one = 0; one < many; one++) {
		const goal = (one / many) * total;
		while (gone + (lengths[index] ?? 0) < goal) gone += lengths[index++] ?? 0;
		const t = (goal - gone) / (lengths[index] || 1);
		const [a, b] = [
			round[index] as Flat,
			round[(index + 1) % round.length] as Flat,
		];
		edge.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]);
	}
	const normals = edge.map((_, one): Flat => {
		const [a, b] = [
			edge[(one + many - 1) % many] as Flat,
			edge[(one + 1) % many] as Flat,
		];
		const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
		return [-(b[1] - a[1]) / long, (b[0] - a[0]) / long];
	});
	const isOut =
		polygon(edge)(
			(edge[0]?.[0] ?? 0) + (normals[0]?.[0] ?? 0) * 0.1,
			(edge[0]?.[1] ?? 0) + (normals[0]?.[1] ?? 0) * 0.1,
		) > 0;
	const side = isOut ? 1 : -1;
	const layers =
		rows ?? Math.max(2, Math.round((top - bottom) / (every * 1.1)));
	const point = (row: number, one: number): Point => {
		const spot = one % many;
		const [x, z] = edge[spot] as Flat;
		const [nx, nz] = normals[spot] as Flat;
		const t = row / layers;
		const bump =
			uneven * fractal(x * 0.35 + seed * 3.3, row * 1.9, z * 0.35, 2);
		const push = side * (out * (1 - t) + bump * (row === layers ? 0.35 : 1));
		return [
			x + nx * push,
			lerp(bottom, top, t) + (row > 0 && row < layers ? bump * 0.35 : 0),
			z + nz * push,
		];
	};
	for (let row = 0; row < layers; row++) {
		for (let one = 0; one < many; one++) {
			const corners = [
				point(row, one),
				point(row, one + 1),
				point(row + 1, one + 1),
				point(row + 1, one),
			];
			const [nx, nz] = normals[one] as Flat;
			const [cx, cy, cz] = corners[0] as Point;
			const tone = fractal(one * 1.7 + seed, row * 2.3, seed * 1.1, 1) * 0.12;
			shape.face(
				facing(corners, [nx * side, 0.01, nz * side]),
				({ y }) => {
					const up = (y - bottom) / (top - bottom);
					return lighten(
						paintAt(color, { x: cx, y: cy, z: cz, up }),
						tone + lerp(-0.2, 0.04, up),
					);
				},
				material,
			);
		}
	}
	const rim = edge.map((_, one) => point(layers, one));
	const surfaceArea = polygon(rim.map(([x, , z]) => [x, z]));
	const xs = rim.map(([x]) => x);
	const zs = rim.map(([, , z]) => z);
	const cover = grass ?? { material, color };
	shape.add(
		ground({
			from: [Math.min(...xs) - 1, Math.min(...zs) - 1],
			to: [Math.max(...xs) + 1, Math.max(...zs) + 1],
			every,
			height: () => top,
			inside: surfaceArea,
			material: cover.material,
			color: cover.color,
			soft: false,
		}),
	);
	if (grass && lip) {
		for (let one = 0; one < many; one++) {
			const hang = (spot: number, isLow: boolean): Point => {
				const [x, y, z] = rim[spot % many] as Point;
				const [nx, nz] = normals[spot % many] as Flat;
				const long =
					lip * (0.75 + 0.6 * Math.abs(fractal(x * 0.8, seed, z * 0.8, 1)));
				return isLow
					? [x + nx * side * lip * 0.55, y - long, z + nz * side * lip * 0.55]
					: [x + nx * side * lip * 0.35, y + 0.04, z + nz * side * lip * 0.35];
			};
			const [a, b] = [rim[one] as Point, rim[(one + 1) % many] as Point];
			const [nx, nz] = normals[one] as Flat;
			shape.face(
				facing(
					[
						[a[0], top, a[2]],
						hang(one, false),
						hang(one + 1, false),
						[b[0], top, b[2]],
					],
					[0, 1, 0],
				),
				grass.color,
				grass.material,
			);
			shape.face(
				facing(
					[
						hang(one, false),
						hang(one, true),
						hang(one + 1, true),
						hang(one + 1, false),
					],
					[nx * side, 0.2, nz * side],
				),
				({ x, y, z, up }) =>
					lighten(paintAt(grass.color, { x, y, z, up }), lerp(-0.28, 0, up)),
				grass.material,
			);
		}
	}
	return shape;
}

type Taken = { x: number; z: number; radius: number; dark: number };
export type Spot = { x: number; z: number; turn: number; scale: number };

/** Remembers what stands where on a map, so nothing grows through a house and everything has a shadow under it. */
export class Layout {
	readonly #taken: Taken[] = [];
	readonly #squares = new Map<string, number[]>();
	#largest = 1;

	/** Something of this radius stands here. `dark` is how much it darkens the ground, from 0 to 1. */
	block(x: number, z: number, radius: number, dark = 0.45) {
		const index = this.#taken.push({ x, z, radius, dark }) - 1;
		const reach = radius * 1.5;
		this.#largest = Math.max(this.#largest, reach);
		for (
			let i = Math.floor((x - reach) / 6);
			i <= Math.floor((x + reach) / 6);
			i++
		) {
			for (
				let j = Math.floor((z - reach) / 6);
				j <= Math.floor((z + reach) / 6);
				j++
			) {
				const key = `${i} ${j}`;
				const list = this.#squares.get(key);
				if (list) list.push(index);
				else this.#squares.set(key, [index]);
			}
		}
		return this;
	}

	#near(x: number, z: number, radius: number) {
		const found = new Set<number>();
		for (
			let i = Math.floor((x - radius) / 6);
			i <= Math.floor((x + radius) / 6);
			i++
		) {
			for (
				let j = Math.floor((z - radius) / 6);
				j <= Math.floor((z + radius) / 6);
				j++
			) {
				for (const index of this.#squares.get(`${i} ${j}`) ?? [])
					found.add(index);
			}
		}
		return [...found].map((index) => this.#taken[index] as Taken);
	}

	isFree(x: number, z: number, radius: number) {
		return this.#near(x, z, radius).every(
			(one) => Math.hypot(one.x - x, one.z - z) >= one.radius + radius,
		);
	}

	/** For `ground`: how dark it is under what stands here. */
	readonly dark = (x: number, z: number) => {
		let most = 0;
		for (const one of this.#near(x, z, 0.01)) {
			const far = Math.hypot(one.x - x, one.z - z) / one.radius;
			if (far < 1.5)
				most = Math.max(most, one.dark * Math.min(1, (1.5 - far) / 0.9));
		}
		return most;
	};

	/** Finds places for many of something. `where` is an area it stays in, and `away` one it keeps out of. */
	scatter(
		dice: Dice,
		count: number,
		{
			from,
			to,
			where,
			away,
			radius = 0.6,
			scale = [0.8, 1.25],
			dark = 0.4,
			clump,
		}: {
			from: Flat;
			to: Flat;
			where?: Area;
			away?: Area;
			/** How much room each needs, at its normal size. */
			radius?: number;
			scale?: [number, number];
			dark?: number;
			/** Stands together in groups about this large, in studs. */
			clump?: number;
		},
	): Spot[] {
		const found: Spot[] = [];
		for (let tries = 0; tries < count * 14 && found.length < count; tries++) {
			const [x, z] = [
				dice.between(from[0], to[0]),
				dice.between(from[1], to[1]),
			];
			const size = dice.between(...scale);
			const room = radius * size;
			if (where && where(x, z) > -room) continue;
			if (away && away(x, z) < room) continue;
			if (clump && fractal(x / clump, 7, z / clump, 2) < 0.04) continue;
			if (!this.isFree(x, z, room)) continue;
			this.block(x, z, room, dark);
			found.push({ x, z, turn: dice.between(0, 360), scale: size });
		}
		return found;
	}
}
