import {
	BufferAttribute,
	BufferGeometry,
	Euler,
	IcosahedronGeometry,
	Matrix4,
	Quaternion,
	ShapeUtils,
	Vector2,
	Vector3,
} from "three";
import {
	ADDITION,
	Brush,
	Evaluator,
	INTERSECTION,
	SUBTRACTION,
} from "three-bvh-csg";
import { clamp, type Fill, lerp, paintAt, type Rgb } from "./color";
import { isMaterial } from "./materials";
import { fractal } from "./random";

export type Point = [x: number, y: number, z: number];
export type Place = {
	at?: Point;
	/** In degrees, around X, Y and Z. */
	turn?: Point;
	/** One number, or one for each axis. */
	scale?: number | Point;
};
/** Triangles of one material: nine numbers each for places and colors, and which ones share a smooth surface. */
export type Triangles = {
	places: number[];
	colors: number[];
	smooth: number[];
};

type Looks = {
	/** A Roblox material, or Water, Foam, Smoke, Glow. SmoothPlastic if left out. */
	material?: string;
	color?: Fill;
};
type Turned = Looks & { at?: Point; turn?: Point };

const D = Math.PI / 180;
export const toMatrix = ({
	at = [0, 0, 0],
	turn = [0, 0, 0],
	scale = 1,
}: Place) =>
	new Matrix4().compose(
		new Vector3(...at),
		new Quaternion().setFromEuler(
			new Euler(turn[0] * D, turn[1] * D, turn[2] * D, "YXZ"),
		),
		typeof scale === "number"
			? new Vector3(scale, scale, scale)
			: new Vector3(...scale),
	);

let surfaces = 1;
/** The number of a new smooth surface. */
export const surface = () => surfaces++;

/** Points around [x, z] or [x, y], against the clock. */
export const ring = (
	radius: number | [number, number],
	sides = 12,
	turn = 0,
): [number, number][] => {
	const [a, b] = typeof radius === "number" ? [radius, radius] : radius;
	return Array.from({ length: sides }, (_, index) => {
		const angle = (index / sides) * Math.PI * 2 + turn * D;
		return [Math.cos(angle) * a, Math.sin(angle) * b];
	});
};
/** A rectangle with cut corners, as an outline. */
export const cutRectangle = (
	width: number,
	depth: number,
	cut = Math.min(width, depth) * 0.15,
): [number, number][] => {
	const [w, d] = [width / 2, depth / 2];
	return [
		[w, -d + cut],
		[w, d - cut],
		[w - cut, d],
		[-w + cut, d],
		[-w, d - cut],
		[-w, -d + cut],
		[-w + cut, -d],
		[w - cut, -d],
	];
};

const cross = (a: Point, b: Point, c: Point): Point => {
	const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
	const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
	return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
};

/**
 * Something made of simple forms, each with a color and a Roblox material. Every method adds to it and gives it back, so they
 * can be written one after another. X is right, Y is up, and the front looks along -Z, all in studs.
 */
export class Shape {
	readonly groups = new Map<string, Triangles>();
	#matrix: Matrix4 | null = null;
	#isFlipped = false;

	get triangles() {
		let sum = 0;
		for (const { smooth } of this.groups.values()) sum += smooth.length;
		return sum;
	}

	group(material = "SmoothPlastic") {
		if (!isMaterial(material)) {
			throw new Error(
				`“${material}” isn't a material. Use a name of Enum.Material, such as Wood or Slate, or Water, Foam, Smoke or Glow.`,
			);
		}
		let group = this.groups.get(material);
		if (!group) {
			group = { places: [], colors: [], smooth: [] };
			this.groups.set(material, group);
		}
		return group;
	}

	/** Everything `draw` adds is moved, turned and scaled. */
	put(place: Place, draw: (shape: this) => unknown) {
		const [before, wasFlipped] = [this.#matrix, this.#isFlipped];
		const own = toMatrix(place);
		this.#matrix = before ? before.clone().multiply(own) : own;
		this.#isFlipped = this.#matrix.determinant() < 0;
		draw(this);
		this.#matrix = before;
		this.#isFlipped = wasFlipped;
		return this;
	}

	/** Draws the same on both sides of the middle. */
	mirror(draw: (shape: this) => unknown, axis: "x" | "z" = "x") {
		draw(this);
		return this.put({ scale: axis === "x" ? [-1, 1, 1] : [1, 1, -1] }, draw);
	}

	/** Draws it `count` times around the middle. */
	around(
		count: number,
		draw: (shape: this, index: number) => unknown,
		from = 0,
	) {
		for (let index = 0; index < count; index++) {
			this.put({ turn: [0, from + (index / count) * 360, 0] }, () =>
				draw(this, index),
			);
		}
		return this;
	}

	/** One triangle, its corners against the clock when seen from outside. `smooth` is from `surface()`, 0 for a hard edge. */
	triangle(
		a: Point,
		b: Point,
		c: Point,
		colors: Rgb | [Rgb, Rgb, Rgb],
		material?: string,
		smooth = 0,
	) {
		const { places, colors: paints, smooth: group } = this.group(material);
		const all = Array.isArray(colors[0])
			? (colors as [Rgb, Rgb, Rgb])
			: ([colors, colors, colors] as [Rgb, Rgb, Rgb]);
		const corners: [Point, Rgb][] = [
			[a, all[0]],
			[b, all[1]],
			[c, all[2]],
		];
		if (this.#isFlipped) corners.reverse();
		for (const [corner, paint] of corners) {
			if (this.#matrix) {
				const point = new Vector3(...corner).applyMatrix4(this.#matrix);
				places.push(point.x, point.y, point.z);
			} else places.push(...corner);
			paints.push(...paint);
		}
		group.push(smooth);
		return this;
	}

	/** A flat surface with any number of corners, without a dent in its outline. */
	face(
		corners: Point[],
		color: Fill = "#b8b8c0",
		material?: string,
		smooth = 0,
	) {
		const paints = this.#paints(corners, color);
		for (let index = 2; index < corners.length; index++) {
			this.triangle(
				corners[0] as Point,
				corners[index - 1] as Point,
				corners[index] as Point,
				[paints[0], paints[index - 1], paints[index]] as [Rgb, Rgb, Rgb],
				material,
				smooth,
			);
		}
		return this;
	}

	#paints(points: Point[], color: Fill, low?: number, high?: number) {
		const [from, to] = [
			low ?? Math.min(...points.map(([, y]) => y)),
			high ?? Math.max(...points.map(([, y]) => y)),
		];
		return points.map(([x, y, z]) =>
			paintAt(color, { x, y, z, up: to > from ? (y - from) / (to - from) : 1 }),
		);
	}

	/** A box around `at`, its middle. Its edges are cut a little, because that's what catches the light. */
	box(
		[width, height, depth]: Point,
		{
			at = [0, 0, 0],
			turn,
			material,
			color = "#b8b8c0",
			cut,
			top = [1, 1],
			uneven = 0,
		}: Turned & {
			/** How much of each edge is cut off. 0 leaves it sharp. */
			cut?: number;
			/** How wide and deep the top is, as a share of the bottom. */
			top?: [number, number];
			/** Moves every corner by up to this much, as if made by hand. */
			uneven?: number;
		} = {},
	) {
		const size = [width / 2, height / 2, depth / 2] as Point;
		const least = Math.min(width, height, depth);
		const edge = Math.min(
			cut ?? (least > 0.16 ? least * 0.12 : 0),
			least * 0.45,
		);
		return this.put({ at, turn }, () => {
			/** Each corner has three points, one for each side it belongs to. */
			const corners = new Map<string, [Point, Point, Point]>();
			for (const x of [-1, 1]) {
				for (const y of [-1, 1]) {
					for (const z of [-1, 1]) {
						const [wide, deep] = y > 0 ? top : [1, 1];
						const off = (salt: number) =>
							uneven
								? uneven *
									fractal(
										at[0] * 3.7 + x * 5 + salt,
										at[1] * 2.9 + y * 7,
										at[2] * 4.3 + z * 11,
										1,
									)
								: 0;
						const p: Point = [
							x * size[0] * wide + off(1),
							y * size[1] + off(23),
							z * size[2] * deep + off(51),
						];
						corners.set(`${x}${y}${z}`, [
							[p[0], p[1] - y * edge, p[2] - z * edge],
							[p[0] - x * edge, p[1], p[2] - z * edge],
							[p[0] - x * edge, p[1] - y * edge, p[2]],
						]);
					}
				}
			}
			const v = (x: number, y: number, z: number, side: 0 | 1 | 2) =>
				(corners.get(`${x}${y}${z}`) as [Point, Point, Point])[side];
			const add = (points: Point[], outward: Point) => {
				const n = cross(
					points[0] as Point,
					points[1] as Point,
					points[2] as Point,
				);
				const faces = n[0] * outward[0] + n[1] * outward[1] + n[2] * outward[2];
				const list = faces < 0 ? points.toReversed() : points;
				const paints = this.#paints(list, color, -size[1], size[1]);
				for (let index = 2; index < list.length; index++) {
					this.triangle(
						list[0] as Point,
						list[index - 1] as Point,
						list[index] as Point,
						[paints[0], paints[index - 1], paints[index]] as [Rgb, Rgb, Rgb],
						material,
					);
				}
			};
			for (const s of [-1, 1]) {
				add(
					[v(s, -1, -1, 0), v(s, 1, -1, 0), v(s, 1, 1, 0), v(s, -1, 1, 0)],
					[s, 0, 0],
				);
				add(
					[v(-1, s, -1, 1), v(1, s, -1, 1), v(1, s, 1, 1), v(-1, s, 1, 1)],
					[0, s, 0],
				);
				add(
					[v(-1, -1, s, 2), v(1, -1, s, 2), v(1, 1, s, 2), v(-1, 1, s, 2)],
					[0, 0, s],
				);
			}
			if (!edge) return;
			for (const a of [-1, 1]) {
				for (const b of [-1, 1]) {
					add(
						[v(a, b, -1, 0), v(a, b, -1, 1), v(a, b, 1, 1), v(a, b, 1, 0)],
						[a, b, 0],
					);
					add(
						[v(a, -1, b, 0), v(a, -1, b, 2), v(a, 1, b, 2), v(a, 1, b, 0)],
						[a, 0, b],
					);
					add(
						[v(-1, a, b, 1), v(-1, a, b, 2), v(1, a, b, 2), v(1, a, b, 1)],
						[0, a, b],
					);
					for (const c of [-1, 1]) {
						add([v(a, b, c, 0), v(a, b, c, 1), v(a, b, c, 2)], [a, b, c]);
					}
				}
			}
		});
	}

	/** A plank or a beam from one point to another. */
	beam(
		from: Point,
		to: Point,
		[width, height]: [number, number],
		looks: Looks & { cut?: number; uneven?: number } = {},
	) {
		const [a, b] = [new Vector3(...from), new Vector3(...to)];
		const way = b.clone().sub(a);
		const flat = Math.hypot(way.x, way.z);
		return this.put(
			{
				at: a.add(b).multiplyScalar(0.5).toArray() as Point,
				turn: [
					Math.atan2(way.y, flat) / D,
					flat ? Math.atan2(-way.x, -way.z) / D : 0,
					0,
				],
			},
			() => this.box([width, height, way.length()], looks),
		);
	}

	/** A round post, a cone or a pipe piece from one point to another. */
	cylinder(
		from: Point,
		to: Point,
		radius: number | [from: number, to: number],
		{
			sides = 14,
			color = "#b8b8c0",
			material,
			soft = sides > 8,
			ends = true,
		}: Looks & {
			sides?: number;
			/** Round instead of with visible edges. */
			soft?: boolean;
			ends?: boolean;
		} = {},
	) {
		return this.tube(
			[from, to],
			typeof radius === "number"
				? radius
				: (t) => lerp(radius[0], radius[1], t),
			{
				sides,
				color,
				material,
				soft,
				ends,
			},
		);
	}

	/** A pipe along points, such as a branch, a rope or a tail. Its radius may change on the way, from 0 to 1. */
	tube(
		points: Point[],
		radius: number | ((along: number) => number),
		{
			sides = 8,
			color = "#b8b8c0",
			material,
			soft = true,
			ends = true,
		}: Looks & {
			sides?: number;
			soft?: boolean;
			ends?: boolean;
		} = {},
	) {
		if (points.length < 2) throw new Error("A tube needs at least two points.");
		const group = soft ? surface() : 0;
		const line = points.map((point) => new Vector3(...point));
		const side = new Vector3();
		const rings = line.map((point, index) => {
			const way = (line[Math.min(line.length - 1, index + 1)] as Vector3)
				.clone()
				.sub(line[Math.max(0, index - 1)] as Vector3)
				.normalize();
			// The next ring turns as little as possible, so the pipe never twists.
			if (index === 0)
				side
					.set(...((Math.abs(way.y) > 0.9 ? [1, 0, 0] : [0, 1, 0]) as Point))
					.cross(way);
			side.addScaledVector(way, -side.dot(way)).normalize();
			const other = way.clone().cross(side);
			const along = index / (line.length - 1);
			const size = Math.max(
				0,
				typeof radius === "number" ? radius : radius(along),
			);
			return Array.from({ length: sides }, (_, corner) => {
				const angle = (corner / sides) * Math.PI * 2;
				return point
					.clone()
					.addScaledVector(side, Math.cos(angle) * size)
					.addScaledVector(other, Math.sin(angle) * size)
					.toArray() as Point;
			});
		});
		const heights = rings.flat().map(([, y]) => y);
		const [low, high] = [Math.min(...heights), Math.max(...heights)];
		const paints = rings.map((one) => this.#paints(one, color, low, high));
		const quad = (
			a: [number, number],
			b: [number, number],
			c: [number, number],
		) => {
			const at = ([one, corner]: [number, number]) =>
				(rings[one] as Point[])[corner % sides] as Point;
			const paint = ([one, corner]: [number, number]) =>
				(paints[one] as Rgb[])[corner % sides] as Rgb;
			const n = cross(at(a), at(b), at(c));
			if (Math.hypot(...n) < 1e-9) return;
			this.triangle(
				at(a),
				at(b),
				at(c),
				[paint(a), paint(b), paint(c)],
				material,
				group,
			);
		};
		for (let one = 0; one + 1 < rings.length; one++) {
			for (let corner = 0; corner < sides; corner++) {
				quad([one, corner], [one, corner + 1], [one + 1, corner + 1]);
				quad([one, corner], [one + 1, corner + 1], [one + 1, corner]);
			}
		}
		if (ends) {
			const last = rings.length - 1;
			for (let corner = 1; corner + 1 < sides; corner++) {
				const cap = (one: number, order: number[]) => {
					const p = order.map(
						(index) => (rings[one] as Point[])[index] as Point,
					) as [Point, Point, Point];
					if (Math.hypot(...cross(...p)) < 1e-9) return;
					this.triangle(
						...p,
						order.map((index) => (paints[one] as Rgb[])[index]) as [
							Rgb,
							Rgb,
							Rgb,
						],
						material,
					);
				};
				cap(0, [0, corner + 1, corner]);
				cap(last, [0, corner, corner + 1]);
			}
		}
		return this;
	}

	/** Turned on a lathe, such as a vase, a tower or a wheel: [radius, height] from the bottom to the top. */
	lathe(
		profile: [radius: number, height: number][],
		{
			sides = 16,
			color = "#b8b8c0",
			material,
			soft = false,
			at,
			turn,
		}: Turned & {
			sides?: number;
			soft?: boolean;
		} = {},
	) {
		const heights = profile.map(([, y]) => y);
		const [low, high] = [Math.min(...heights), Math.max(...heights)];
		const group = soft ? surface() : 0;
		return this.put({ at, turn }, () => {
			const point = (row: number, side: number): Point => {
				const [radius, y] = profile[row] as [number, number];
				const angle = (side / sides) * Math.PI * 2;
				return [Math.cos(angle) * radius, y, -Math.sin(angle) * radius];
			};
			const add = (points: Point[]) => {
				if (
					Math.hypot(
						...cross(
							points[0] as Point,
							points[1] as Point,
							points[2] as Point,
						),
					) < 1e-9
				)
					return;
				this.triangle(
					points[0] as Point,
					points[1] as Point,
					points[2] as Point,
					this.#paints(points, color, low, high) as [Rgb, Rgb, Rgb],
					material,
					group,
				);
			};
			for (let row = 0; row + 1 < profile.length; row++) {
				for (let side = 0; side < sides; side++) {
					add([
						point(row, side),
						point(row, side + 1),
						point(row + 1, side + 1),
					]);
					add([
						point(row, side),
						point(row + 1, side + 1),
						point(row + 1, side),
					]);
				}
			}
		});
	}

	/** A ball, an egg, a stone or a treetop. `rough` makes it uneven, and `cuts` slice it flat, as rocks are. */
	ball(
		radius: number | Point,
		{
			at,
			turn,
			color = "#b8b8c0",
			material,
			detail = 2,
			rough = 0,
			waves = 1.5,
			seed = 0,
			soft = rough === 0,
			cuts = [],
			floor,
		}: Turned & {
			/** 1 is 80 triangles, 2 is 320, 3 is 1280. */
			detail?: number;
			rough?: number;
			/** How many bumps there are. */
			waves?: number;
			seed?: number;
			soft?: boolean;
			/** The way each cut looks, and how much of the radius it leaves, from 0 to 1. */
			cuts?: [...Point, number][];
			/** Nothing goes deeper than this. */
			floor?: number;
		} = {},
	) {
		const size =
			typeof radius === "number" ? ([radius, radius, radius] as Point) : radius;
		// Each step makes four triangles out of one.
		const form = new IcosahedronGeometry(
			1,
			2 ** Math.min(4, Math.max(0, detail)) - 1,
		);
		const spots = form.getAttribute("position");
		const group = soft ? surface() : 0;
		const point = (index: number): Point => {
			const way: Point = [
				spots.getX(index),
				spots.getY(index),
				spots.getZ(index),
			];
			let far =
				1 +
				(rough
					? rough *
						fractal(
							way[0] * waves + seed * 3.1,
							way[1] * waves + seed * 1.7,
							way[2] * waves - seed,
							2,
						)
					: 0);
			for (const [x, y, z, most] of cuts) {
				const long = Math.hypot(x, y, z) || 1;
				const out = ((way[0] * x + way[1] * y + way[2] * z) / long) * far;
				if (out > most) far *= most / out;
			}
			const y = way[1] * size[1] * far;
			return [
				way[0] * size[0] * far,
				floor === undefined ? y : Math.max(floor, y),
				way[2] * size[2] * far,
			];
		};
		return this.put({ at, turn }, () => {
			for (let index = 0; index < spots.count; index += 3) {
				const points = [point(index), point(index + 1), point(index + 2)] as [
					Point,
					Point,
					Point,
				];
				if (Math.hypot(...cross(...points)) < 1e-9) continue;
				this.triangle(
					...points,
					this.#paints(points, color, -size[1], size[1]) as [Rgb, Rgb, Rgb],
					material,
					group,
				);
			}
		});
	}

	/** A form between outlines: each is its height and its points [x, z], all with the same number of points. */
	loft(
		sections: [height: number, outline: [number, number][]][],
		{
			at,
			turn,
			color = "#b8b8c0",
			material,
			soft = false,
			ends = true,
		}: Turned & { soft?: boolean; ends?: boolean } = {},
	) {
		const [first] = sections;
		if (!first || sections.length < 2)
			throw new Error("A loft needs at least two outlines.");
		const many = first[1].length;
		if (sections.some(([, outline]) => outline.length !== many)) {
			throw new Error("All outlines of a loft need the same number of points.");
		}
		const heights = sections.map(([y]) => y);
		const [low, high] = [Math.min(...heights), Math.max(...heights)];
		const isUp = (sections.at(-1)?.[0] ?? 0) >= first[0];
		const around =
			ShapeUtils.area(first[1].map(([x, z]) => new Vector2(x, -z))) > 0;
		const isRight = isUp === around;
		const group = soft ? surface() : 0;
		const add = (points: [Point, Point, Point], smooth: number) => {
			if (Math.hypot(...cross(...points)) < 1e-9) return;
			const list = (isRight ? points : points.toReversed()) as [
				Point,
				Point,
				Point,
			];
			this.triangle(
				...list,
				this.#paints(list, color, low, high) as [Rgb, Rgb, Rgb],
				material,
				smooth,
			);
		};
		const spot = (row: number, index: number): Point => {
			const [y, outline] = sections[row] as [number, [number, number][]];
			const [x, z] = outline[index % many] as [number, number];
			return [x, y, z];
		};
		return this.put({ at, turn }, () => {
			for (let row = 0; row + 1 < sections.length; row++) {
				for (let index = 0; index < many; index++) {
					add(
						[spot(row, index), spot(row, index + 1), spot(row + 1, index + 1)],
						group,
					);
					add(
						[spot(row, index), spot(row + 1, index + 1), spot(row + 1, index)],
						group,
					);
				}
			}
			if (!ends) return;
			for (const [row, isTop] of [
				[0, false],
				[sections.length - 1, true],
			] as const) {
				const flat = (sections[row]?.[1] ?? []).map(
					([x, z]) => new Vector2(x, z),
				);
				for (const corners of ShapeUtils.triangulateShape(flat, [])) {
					const [a, b, c] = corners.map((index) => spot(row, index)) as [
						Point,
						Point,
						Point,
					];
					const looksUp = cross(a, b, c)[1] > 0;
					const list = looksUp === (isTop === isUp) ? [a, b, c] : [a, c, b];
					if (Math.hypot(...cross(a, b, c)) < 1e-9) continue;
					this.triangle(
						...(list as [Point, Point, Point]),
						this.#paints(list, color, low, high) as [Rgb, Rgb, Rgb],
						material,
					);
				}
			}
		});
	}

	/** Any outline [x, y], seen from the front, with a thickness along Z. Its edges are cut by `cut`. */
	plate(
		outline: [number, number][],
		thick: number,
		{ cut = 0, ...looks }: Turned & { cut?: number; soft?: boolean } = {},
	) {
		const { at, turn, color, ...rest } = looks;
		const middle = [0, 1].map(
			(axis) =>
				outline.reduce((sum, one) => sum + (one[axis] ?? 0), 0) /
				outline.length,
		) as [number, number];
		const small = outline.map(([x, y]) => {
			const [dx, dy] = [x - middle[0], y - middle[1]];
			const k = 1 - cut / (Math.hypot(dx, dy) || 1);
			return [middle[0] + dx * k, middle[1] + dy * k] as [number, number];
		});
		const highs = outline.map(([, y]) => y);
		const [low, high] = [Math.min(...highs), Math.max(...highs)];
		// The loft stands, so it's laid down: its height becomes the depth, and its Z the height.
		const turned: Fill | undefined =
			typeof color === "function"
				? ({ x, y, z }) =>
						color({
							x,
							y: -z,
							z: y,
							up: high > low ? clamp((-z - low) / (high - low)) : 1,
						})
				: color;
		const flip = (points: [number, number][]) =>
			points.map(([x, y]) => [x, -y] as [number, number]);
		const half = thick / 2;
		return this.put({ at, turn }, () =>
			this.put({ turn: [90, 0, 0] }, () =>
				this.loft(
					cut
						? [
								[-half, flip(small)],
								[-half + cut, flip(outline)],
								[half - cut, flip(outline)],
								[half, flip(small)],
							]
						: [
								[-half, flip(outline)],
								[half, flip(outline)],
							],
					{ ...rest, color: turned },
				),
			),
		);
	}

	/** Anything three.js can make. Colors of its own are kept when no color is given. */
	mesh(
		geometry: BufferGeometry,
		{
			color,
			material,
			at,
			turn,
			scale,
			soft = true,
		}: Place & Looks & { soft?: boolean } = {},
	) {
		const flat = geometry.index ? geometry.toNonIndexed() : geometry;
		const spots = flat.getAttribute("position");
		const own = flat.getAttribute("color");
		const group = soft ? surface() : 0;
		let [low, high] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
		for (let index = 0; index < spots.count; index++) {
			low = Math.min(low, spots.getY(index));
			high = Math.max(high, spots.getY(index));
		}
		return this.put({ at, turn, scale }, () => {
			for (let index = 0; index + 2 < spots.count; index += 3) {
				const each = [index, index + 1, index + 2];
				const points = each.map((one) => [
					spots.getX(one),
					spots.getY(one),
					spots.getZ(one),
				]) as [Point, Point, Point];
				const paints =
					!color && own
						? (each.map((one) =>
								[own.getX(one), own.getY(one), own.getZ(one)].map(toSrgb),
							) as [Rgb, Rgb, Rgb])
						: (this.#paints(points, color ?? "#b8b8c0", low, high) as [
								Rgb,
								Rgb,
								Rgb,
							]);
				this.triangle(...points, paints, material, group);
			}
		});
	}

	/** Another shape, as it is or somewhere else. */
	add(other: Shape, place: Place = {}) {
		return this.put(place, () => {
			for (const [material, { places, colors, smooth }] of other.groups) {
				const fresh = new Map<number, number>();
				smooth.forEach((group, index) => {
					if (group && !fresh.has(group)) fresh.set(group, surface());
					const p = places.slice(index * 9, index * 9 + 9);
					const c = colors.slice(index * 9, index * 9 + 9);
					this.triangle(
						p.slice(0, 3) as Point,
						p.slice(3, 6) as Point,
						p.slice(6) as Point,
						[c.slice(0, 3), c.slice(3, 6), c.slice(6)] as [Rgb, Rgb, Rgb],
						material,
						fresh.get(group) ?? 0,
					);
				});
			}
		});
	}

	/** Cuts another shape out of this one, such as a door out of a wall. Both have to be closed forms. */
	cut(hole: Shape) {
		return this.#combine(hole, SUBTRACTION);
	}
	/** Keeps only what lies in both. */
	keep(inside: Shape) {
		return this.#combine(inside, INTERSECTION);
	}
	/** Melts another shape into this one, so nothing is left inside. */
	melt(other: Shape) {
		return this.#combine(other, ADDITION);
	}

	#combine(
		other: Shape,
		operation: typeof ADDITION | typeof SUBTRACTION | typeof INTERSECTION,
	) {
		const names = [...new Set([...this.groups.keys(), ...other.groups.keys()])];
		const evaluator = new Evaluator();
		evaluator.attributes = ["position", "normal", "color", "mark"];
		evaluator.useGroups = false;
		const brush = (shape: Shape) => {
			const places: number[] = [];
			const colors: number[] = [];
			const marks: number[] = [];
			for (const [name, group] of shape.groups) {
				places.push(...group.places);
				colors.push(...group.colors);
				for (const smooth of group.smooth) {
					for (let corner = 0; corner < 3; corner++)
						marks.push(names.indexOf(name), smooth);
				}
			}
			const form = new BufferGeometry();
			form.setAttribute(
				"position",
				new BufferAttribute(new Float32Array(places), 3),
			);
			form.setAttribute(
				"color",
				new BufferAttribute(new Float32Array(colors), 3),
			);
			form.setAttribute(
				"mark",
				new BufferAttribute(new Float32Array(marks), 2),
			);
			form.computeVertexNormals();
			const made = new Brush(form);
			made.updateMatrixWorld();
			return made;
		};
		const result = evaluator.evaluate(brush(this), brush(other), operation);
		const flat = result.geometry.index
			? result.geometry.toNonIndexed()
			: result.geometry;
		const [p, c, m] = ["position", "color", "mark"].map((name) =>
			flat.getAttribute(name),
		) as [BufferAttribute, BufferAttribute, BufferAttribute];
		this.groups.clear();
		const end = Math.min(p.count, flat.drawRange.count);
		for (let index = 0; index + 2 < end; index += 3) {
			const each = [index, index + 1, index + 2];
			const points = each.map((one) => [
				p.getX(one),
				p.getY(one),
				p.getZ(one),
			]) as [Point, Point, Point];
			if (Math.hypot(...cross(...points)) < 1e-10) continue;
			this.triangle(
				...points,
				each.map((one) => [c.getX(one), c.getY(one), c.getZ(one)]) as [
					Rgb,
					Rgb,
					Rgb,
				],
				names[Math.round(m.getX(index))],
				Math.round(m.getY(index)),
			);
		}
		return this;
	}

	/** Moves every point, such as to bend or twist it. */
	bend(move: (point: Point) => Point) {
		for (const { places } of this.groups.values()) {
			for (let index = 0; index < places.length; index += 3) {
				const next = move(places.slice(index, index + 3) as Point);
				for (let axis = 0; axis < 3; axis++)
					places[index + axis] = next[axis] ?? 0;
			}
		}
		return this;
	}

	/** Changes every color, such as to put snow on what looks up. */
	paint(change: (color: Rgb, at: Point, normal: Point) => Rgb) {
		for (const { places, colors } of this.groups.values()) {
			for (let start = 0; start < places.length; start += 9) {
				const [a, b, c] = [0, 3, 6].map((by) =>
					places.slice(start + by, start + by + 3),
				) as [Point, Point, Point];
				const n = cross(a, b, c);
				const long = Math.hypot(...n) || 1;
				for (let corner = 0; corner < 9; corner += 3) {
					const at = start + corner;
					const next = change(
						colors.slice(at, at + 3) as Rgb,
						places.slice(at, at + 3) as Point,
						n.map((one) => one / long) as Point,
					);
					for (let axis = 0; axis < 3; axis++)
						colors[at + axis] = clamp(next[axis] ?? 0);
				}
			}
		}
		return this;
	}

	copy() {
		const next = new Shape();
		for (const [name, { places, colors, smooth }] of this.groups) {
			next.groups.set(name, {
				places: [...places],
				colors: [...colors],
				smooth: [...smooth],
			});
		}
		return next;
	}
}

const toSrgb = (value: number) =>
	value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;

/** Triangles that another generator made, by their material: nine numbers for each triangle, its corners against the clock. */
export function fromTriangles(
	groups: Record<
		string,
		{
			places: ArrayLike<number>;
			colors: ArrayLike<number>;
			smooth?: ArrayLike<number>;
		}
	>,
) {
	const shape = new Shape();
	for (const [material, { places, colors, smooth }] of Object.entries(groups)) {
		if (places.length !== colors.length || places.length % 9 !== 0) {
			throw new Error(
				`${material}: it needs nine numbers for each triangle, and as many for the colors.`,
			);
		}
		const group = shape.group(material);
		const fresh = new Map<number, number>();
		for (let index = 0; index < places.length; index++) {
			group.places.push(places[index] ?? 0);
			group.colors.push(clamp(colors[index] ?? 0));
		}
		for (let index = 0; index < places.length / 9; index++) {
			const own = smooth?.[index] ?? 0;
			if (own && !fresh.has(own)) fresh.set(own, surface());
			group.smooth.push(fresh.get(own) ?? 0);
		}
	}
	return shape;
}
