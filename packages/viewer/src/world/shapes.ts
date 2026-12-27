// What the cubes of the welcome world can become. Each shape is a list of cubes, made from boxes, words and small pictures.

export type Color =
	| "ink"
	| "coal"
	| "stone"
	| "ash"
	| "cloud"
	| "white"
	| "grass"
	| "moss"
	| "earth"
	| "clay"
	| "sand"
	| "wood"
	| "sky"
	| "deep"
	| "gold"
	| "rose"
	| "red"
	| "violet"
	| "terra";

/** Calm versions of real colors. The light and the pixels make more out of them. */
export const colors: Record<Color, number> = {
	ink: 0x2a2830,
	coal: 0x3a3842,
	stone: 0x5d5a68,
	ash: 0x8d8999,
	cloud: 0xcfcbd8,
	white: 0xf7f5fb,
	grass: 0x7cc795,
	moss: 0x4f9a72,
	earth: 0x6e5a58,
	clay: 0x8f7468,
	sand: 0xe0cda6,
	wood: 0xa57f62,
	sky: 0x7fa8e0,
	deep: 0x4a6da8,
	gold: 0xeabf6c,
	rose: 0xe88fa2,
	red: 0xd8626b,
	violet: 0xa78bda,
	terra: 0xd98a6a,
};

export type Cube = {
	x: number;
	y: number;
	z: number;
	color: Color;
	/** Cubes of one part move together. */
	part?: string;
	/** How large it is. Most are 1. */
	size?: number;
};

/** Where a part is right now, on top of its place. `turn` is around its own middle, in radians. */
export type Pose = {
	x?: number;
	y?: number;
	z?: number;
	turn?: number;
	/** Around the axis that points to the right. */
	lean?: number;
	/** How large, around where it turns. */
	scale?: number;
};

export type Shape = {
	cubes: Cube[];
	/** What has to fit into the view, in cubes. */
	size: number;
	/** The middle of the view. */
	middle: [x: number, y: number, z: number];
	/** Around what a part turns. */
	pivots?: Record<string, [x: number, y: number, z: number]>;
	/** Shapes of one family go on moving while one becomes the other. */
	family?: string;
	/** Its parts move from the start, not only once they're complete. */
	isAwake?: boolean;
	/** How each part moves. `time` is in seconds since the shape is there. */
	move?: (part: string, time: number) => Pose | undefined;
	/** Where the viewer stands: around it and above it, in radians. A word is seen from the front. */
	from?: { around: number; above: number };
};

type Box = [
	x: number,
	y: number,
	z: number,
	w: number,
	h: number,
	d: number,
	color: Color,
	part?: string,
];

export const boxes = (all: Box[]): Cube[] =>
	all.flatMap(([x, y, z, w, h, d, color, part]) => {
		const cubes: Cube[] = [];
		for (let i = 0; i < w; i++)
			for (let j = 0; j < h; j++)
				for (let k = 0; k < d; k++) {
					// What nobody can see isn't worth a cube.
					const isInside =
						i > 0 && i < w - 1 && j > 0 && j < h - 1 && k > 0 && k < d - 1;
					if (!isInside)
						cubes.push({ x: x + i, y: y + j, z: z + k, color, part });
				}
		return cubes;
	});

/** The last cube at a place wins, so details can be put on top. */
export function whole(...parts: Cube[][]): Cube[] {
	const all = new Map<string, Cube>();
	for (const cube of parts.flat()) {
		all.set(`${cube.x},${cube.y},${cube.z},${cube.part ?? ""}`, cube);
	}
	return [...all.values()];
}

export const at = (
	cubes: Cube[],
	x: number,
	y: number,
	z: number,
	part?: string,
) =>
	cubes.map((cube) => ({
		...cube,
		x: cube.x + x,
		y: cube.y + y,
		z: cube.z + z,
		...(part && { part }),
	}));

/** The same number for the same place, every time. */
export const chance = (x: number, z: number, seed = 1) => {
	const value = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453;
	return value - Math.floor(value);
};

// ---- The island a game stands on

const RADIUS = 13;
export function ground(radius = RADIUS, seed = 1): Cube[] {
	const cubes: Cube[] = [];
	for (let x = -radius - 1; x <= radius + 1; x++) {
		for (let z = -radius - 1; z <= radius + 1; z++) {
			const far = Math.hypot(x, z) + (chance(x, z, seed) - 0.5) * 1.4;
			if (far > radius) continue;
			cubes.push({
				x,
				y: 0,
				z,
				color: chance(x, z, seed + 4) > 0.8 ? "moss" : "grass",
			});
			// It gets narrower toward the bottom, like a piece of land that was lifted out.
			const deep = Math.round((1 - far / radius) * 5 + chance(x, z, 9) * 1.5);
			const isEdge = far > radius - 2.6;
			for (let y = 1; y <= deep + 1; y++) {
				const isSeen = isEdge || y > deep - 1;
				if (isSeen)
					cubes.push({ x, y: -y, z, color: y < 2 ? "clay" : "earth" });
			}
		}
	}
	return cubes;
}

export const tree = (x: number, z: number, tall = 3): Cube[] =>
	whole(
		boxes([
			[x, 1, z, 1, tall, 1, "wood"],
			[x - 2, tall + 1, z - 1, 5, 2, 3, "moss"],
			[x - 1, tall + 1, z - 2, 3, 2, 5, "moss"],
			[x - 1, tall + 3, z - 1, 3, 2, 3, "grass"],
		]),
	);

const path: Cube[] = [
	...Array.from({ length: 13 }, (_, step) => step).flatMap((step) =>
		[0, 1, 2].map((side) => ({
			x: side - 1 + Math.round(Math.sin(step * 0.5) * 1.4),
			y: 0,
			z: step - 1,
			color: "sand" as const,
		})),
	),
];

const shop: Cube[] = whole(
	boxes([
		[-6, 1, -9, 13, 6, 6, "cloud"],
		[-1, 1, -4, 3, 4, 1, "wood"],
		[-5, 3, -4, 3, 2, 1, "sky"],
		[3, 3, -4, 3, 2, 1, "sky"],
		[-7, 7, -10, 15, 1, 8, "stone"],
		[-6, 8, -9, 13, 1, 6, "stone"],
	]),
	// A striped awning
	Array.from({ length: 15 }, (_, x) => x).flatMap((x) =>
		[0, 1].map((step) => ({
			x: x - 7,
			y: 6 - step,
			z: -3 + step,
			color: x % 4 < 2 ? ("rose" as const) : ("white" as const),
		})),
	),
	// Its sign is a paw.
	boxes([
		[-1, 9, -5, 3, 2, 1, "gold"],
		[-2, 11, -5, 1, 1, 1, "gold"],
		[0, 12, -5, 1, 1, 1, "gold"],
		[2, 11, -5, 1, 1, 1, "gold"],
	]),
);

// ---- Someone small

/** A pet on the island. */
export const small = (body: Color = "wood", light: Color = "sand"): Cube[] =>
	whole(
		boxes([
			[-2, 1, 0, 4, 2, 2, body],
			[-2, 0, 0, 1, 1, 1, body],
			[-2, 0, 1, 1, 1, 1, body],
			[1, 0, 0, 1, 1, 1, body],
			[1, 0, 1, 1, 1, 1, body],
			[1, 3, 0, 3, 2, 2, body],
			[4, 3, 0, 1, 1, 2, light],
			[1, 5, 0, 1, 1, 1, "earth"],
			[1, 5, 1, 1, 1, 1, "earth"],
			[-3, 3, 0, 1, 1, 1, body],
		]),
	);

const person = (shirt: Color = "sky"): Cube[] =>
	whole(
		boxes([
			[0, 0, 0, 1, 2, 1, "deep"],
			[2, 0, 0, 1, 2, 1, "deep"],
			[0, 2, 0, 3, 3, 1, shirt],
			[-1, 2, 0, 1, 3, 1, "sand"],
			[3, 2, 0, 1, 3, 1, "sand"],
			[0, 5, 0, 3, 3, 1, "sand"],
			[0, 7, 0, 3, 1, 1, "earth"],
		]),
	);

export const hop = (time: number, speed: number, height: number) =>
	Math.abs(Math.sin(time * speed)) * height;

const pets = [
	...at(small(), -8, 1, 4, "dog"),
	...at(small("gold", "white"), 6, 1, 6, "puppy"),
];

const island = (stage: 0 | 1 | 2 | 3): Shape => ({
	cubes: whole(
		ground(),
		stage > 0 ? path : [],
		stage > 0 ? [...tree(-10, -4), ...tree(10, -3, 4)] : [],
		stage > 1 ? shop : [],
		stage > 2 ? pets : [],
	),
	size: 34,
	middle: [0, 2.5, 0],
	pivots: { dog: [-7.5, 1, 4.5], puppy: [6.5, 1, 6.5] },
	move: (part, time) => {
		if (part === "dog") {
			return { y: hop(time, 3, 1.6), turn: -0.9 + Math.sin(time * 0.7) * 0.5 };
		}
		if (part === "puppy") {
			return { y: hop(time + 0.6, 4, 1), turn: -1 + Math.sin(time) * 0.5 };
		}
		return undefined;
	},
});

// ---- A menu, as a Design

const pictures = {
	paw: ["#.#.#", "#.#.#", ".....", ".###.", "#####"],
	bone: ["##.##", "#####", ".###.", "#####", "##.##"],
	heart: [".#.#.", "#####", "#####", ".###.", "..#.."],
};

function menu(accent: Color, button: Color): Shape {
	const picture = (rows: string[], x: number, y: number, color: Color) =>
		rows.flatMap((row, line) =>
			[...row].flatMap((dot, column) =>
				dot === "#" ? [{ x: x + column, y: y - line, z: 2, color }] : [],
			),
		);
	const tile = (x: number, rows: string[], color: Color): Cube[] => [
		...boxes([[x, -4, 1, 9, 10, 1, "stone"]]),
		...picture(rows, x + 2, 4, color),
		...boxes([[x + 1, -3, 2, 7, 2, 1, button]]),
	];
	const cubes = whole(
		boxes([
			[-17, -9, -1, 34, 21, 1, "ink"],
			[-17, -9, 0, 34, 21, 1, "coal"],
			[-17, 8, 1, 34, 4, 1, accent],
			[-14, 9, 2, 9, 2, 1, "white"],
			[12, 9, 2, 2, 2, 1, "red"],
			[-10, -8, 1, 20, 2, 1, "stone"],
			[-10, -8, 2, 12, 2, 1, accent],
		]),
		tile(-15, pictures.paw, "gold"),
		tile(-4, pictures.heart, "rose"),
		tile(7, pictures.bone, "sky"),
	);
	return {
		cubes: cubes.map((cube) => ({ ...cube, part: "menu" })),
		size: 42,
		middle: [0, 1.5, 0],
		pivots: { menu: [0, 1.5, 0] },
		from: { around: 0.5, above: 0.24 },
		move: (_, time) => ({
			turn: Math.sin(time * 0.6) * 0.16,
			y: Math.sin(time * 1.1) * 0.5,
		}),
	};
}

// ---- A 3D model on its stand

export type PetLook = {
	hasBigEars?: boolean;
	hasCollar?: boolean;
	isGrey?: boolean;
};

/** The pet, as someone wants it. */
export function pet({ hasBigEars, hasCollar, isGrey }: PetLook = {}): Shape {
	const [body, dark, light] = (
		isGrey ? ["ash", "stone", "white"] : ["wood", "earth", "sand"]
	) as [Color, Color, Color];
	const ears: Box[] = hasBigEars
		? [
				// They hang down at both sides.
				[4, 12, -5, 4, 2, 3, dark, "dog"],
				[4, 12, 3, 4, 2, 3, dark, "dog"],
				[4, 5, -6, 4, 8, 2, dark, "dog"],
				[4, 5, 5, 4, 8, 2, dark, "dog"],
				[5, 6, -6, 3, 5, 1, "rose", "dog"],
				[5, 6, 6, 3, 5, 1, "rose", "dog"],
			]
		: [
				[5, 13, -3, 2, 2, 2, dark, "dog"],
				[5, 13, 2, 2, 2, 2, dark, "dog"],
				[5, 15, -3, 2, 1, 1, dark, "dog"],
				[5, 15, 3, 2, 1, 1, dark, "dog"],
			];
	return {
		cubes: whole(
			boxes([
				[-9, -3, -6, 19, 1, 13, "ink"],
				[-8, -2, -5, 17, 1, 11, "stone"],
				[-7, -1, -4, 15, 1, 9, "cloud"],
			]),
			// Twice as fine as the small one, so there's something to look at.
			boxes([
				[-5, 3, -2, 9, 6, 5, body, "dog"],
				[-5, 0, -2, 2, 3, 2, body, "dog"],
				[-5, 0, 1, 2, 3, 2, body, "dog"],
				[2, 0, -2, 2, 3, 2, body, "dog"],
				[2, 0, 1, 2, 3, 2, body, "dog"],
				[-4, 3, -1, 7, 1, 3, light, "dog"],
				[3, 6, -3, 7, 7, 7, body, "dog"],
				[10, 6, -1, 2, 3, 3, light, "dog"],
				[11, 8, 0, 1, 1, 1, "ink", "dog"],
				...ears,
				[9, 10, -2, 1, 2, 1, "ink", "dog"],
				[9, 10, 2, 1, 2, 1, "ink", "dog"],
				...(hasCollar
					? ([
							[3, 5, -3, 7, 1, 7, "deep", "dog"],
							[9, 3, 0, 1, 2, 1, "gold", "dog"],
						] satisfies Box[])
					: []),
				[-7, 7, 0, 2, 4, 1, dark, "tail"],
			]),
		),
		size: 36,
		middle: [1, 6.5, 0],
		pivots: { dog: [1, 0, 0.5], tail: [1, 0, 0.5] },
		move: (part, time) => {
			const turn = Math.sin(time * 0.6) * 0.5 - 1;
			const y = Math.max(0, Math.sin(time * 1.6)) ** 6 * 3;
			return part === "tail"
				? { turn, y, lean: Math.sin(time * 9) * 0.09 }
				: part === "dog"
					? { turn, y }
					: undefined;
		},
	};
}

const members = {
	claude: ["terra", "sand"],
	codex: ["white", "ink"],
	gemini: ["violet", "white"],
	studio: ["sky", "white"],
} satisfies Record<string, [Color, Color]>;

/** Who works on a game: the agents and Studio. Whoever isn't there yet stands still and grey. */
export function team(there: Record<keyof typeof members, boolean>): Shape {
	const names = Object.keys(members) as (keyof typeof members)[];
	const looks = names.map((name) => members[name]);
	const isThere = names.map((name) => there[name]);
	const APART = 12;
	const placeOf = (index: number) => (index - (names.length - 1) / 2) * APART;
	return {
		cubes: whole(
			...looks.map(([color, face], index) => {
				const is = isThere[index];
				const part = `one-${index}`;
				const [body, light, eye] = is
					? [color, face, "ink" as const]
					: (["coal", "coal", "stone"] as const);
				return at(
					whole(
						boxes([[-4, -2, -4, 9, 1, 9, is ? "stone" : "ink"]]),
						at(
							boxes([
								[-2, 0, -1, 2, 2, 3, body],
								[1, 0, -1, 2, 2, 3, body],
								[-3, 2, -1, 7, 5, 4, body],
								[-3, 8, -2, 7, 6, 6, body],
								[-2, 9, 4, 5, 4, 1, light],
								[-1, 10, 5, 1, 2, 1, index === 1 && is ? "white" : eye],
								[1, 10, 5, 1, 2, 1, index === 1 && is ? "white" : eye],
								[0, 14, 0, 1, 2, 1, "ash"],
								[0, 16, 0, 1, 1, 1, is ? "gold" : "stone"],
							]),
							0,
							0,
							0,
							part,
						),
					),
					placeOf(index),
					0,
					0,
				);
			}),
		),
		size: 57,
		middle: [0, 6, 0],
		from: { around: 0.42, above: 0.34 },
		pivots: Object.fromEntries(
			names.map((_, index) => [`one-${index}`, [placeOf(index), 0, 0]]),
		),
		move: (part, time) => {
			const index = Number(part.slice(4));
			return isThere[index]
				? {
						y: hop(time + index * 0.55, 2.6, 1.7),
						turn: Math.sin(time * 0.9 + index) * 0.3,
					}
				: undefined;
		},
	};
}

// ---- A playtest: over the platforms to the flag

const stops = [
	{ x: -14, y: 0, z: 6 },
	{ x: -6, y: 2, z: 1 },
	{ x: 2, y: 5, z: 4 },
	{ x: 9, y: 8, z: -2 },
];
const platform = (index: number, color: Color): Box => {
	const { x = 0, y = 0, z = 0 } = stops[index] ?? {};
	return [x - 3, y - 2, z - 3, 7, 2, 7, color];
};
const play: Shape = {
	cubes: whole(
		boxes([
			platform(0, "stone"),
			platform(1, "sky"),
			platform(2, "violet"),
			platform(3, "grass"),
			[12, 8, -5, 1, 11, 1, "cloud"],
			[7, 15, -5, 5, 4, 1, "red"],
			// What was written down on the way
			[-10, 13, 0, 9, 5, 1, "white", "note"],
			[-7, 12, 0, 2, 1, 1, "white", "note"],
			[-8, 15, 1, 5, 1, 1, "ash", "note"],
		]),
		person("gold").map((cube) => ({ ...cube, part: "player" })),
	),
	size: 38,
	middle: [-1, 6.5, 1],
	pivots: { player: [1, 0, 0], note: [-6, 14, 0] },
	move: (part, time) => {
		if (part === "note") return { y: Math.sin(time * 1.4) * 0.6 };
		if (part !== "player") return undefined;
		const beat = 1.15;
		const step = Math.floor(time / beat) % (stops.length + 1);
		const along = Math.min(1, ((time / beat) % 1) / 0.62);
		const from = stops[Math.min(step, stops.length - 1)] ?? stops[0];
		const to = stops[Math.min(step + 1, stops.length - 1)] ?? stops[0];
		if (!from || !to) return undefined;
		const isJump = step < stops.length - 1;
		const go = isJump ? along : 0;
		return {
			x: from.x - 1 + (to.x - from.x) * go,
			z: from.z + (to.z - from.z) * go,
			y:
				from.y +
				(to.y - from.y) * go +
				Math.sin(Math.PI * go) * 4 +
				(isJump ? 0 : hop(time, 5, 1.6)),
			turn: isJump ? 0 : time * 3,
		};
	},
};

// ---- The box a game comes out of

const project: Shape = {
	cubes: whole(
		boxes([
			[-10, -8, -8, 20, 1, 16, "earth"],
			[-10, -7, -8, 1, 8, 16, "clay"],
			[9, -7, -8, 1, 8, 16, "clay"],
			[-10, -7, -8, 20, 8, 1, "clay"],
			[-10, -7, 7, 20, 8, 1, "wood"],
			[-14, 0, -8, 4, 1, 16, "wood"],
			[10, 0, -8, 4, 1, 16, "wood"],
			[-10, 1, -12, 20, 1, 4, "wood"],
			[-3, -6, 8, 6, 3, 1, "sand"],
		]),
		at(
			whole(
				ground(8, 3),
				tree(-4, -2),
				boxes([
					[1, 1, -4, 5, 4, 4, "cloud"],
					[0, 5, -5, 7, 1, 6, "rose"],
					[3, 1, 0, 1, 2, 1, "wood"],
				]),
			),
			0,
			8,
			0,
			"game",
		),
	),
	size: 42,
	middle: [0, 3, 0],
	pivots: { game: [0, 8, 0] },
	move: (part, time) =>
		part === "game"
			? { y: Math.sin(time * 1.2) * 0.9, turn: Math.sin(time * 0.5) * 0.35 }
			: undefined,
};

// ---- For the other pages

/** One PC with three Studios: one works, and two sleep. */
const studios: Shape = {
	cubes: whole(
		...[-15, 0, 15].map((x, index) => {
			const isAwake = index === 1;
			return [
				...boxes([
					[x - 6, 0, 0, 13, 9, 1, "ink"],
					[x - 5, 1, 1, 11, 7, 1, isAwake ? "sky" : "coal"],
					[x - 1, -2, 0, 3, 2, 1, "stone"],
					[x - 3, -3, -1, 7, 1, 4, "stone"],
				]),
				...(isAwake
					? boxes([
							[x - 4, 1, 2, 9, 2, 1, "grass"],
							[x - 2, 3, 2, 2, 3, 1, "gold", "builder"],
							[x + 2, 3, 2, 2, 2, 1, "rose"],
						])
					: boxes([
							[x + 1, 11, 1, 4, 1, 1, "cloud", `sleep-${index}`],
							[x + 2, 12, 1, 1, 1, 1, "cloud", `sleep-${index}`],
							[x + 3, 13, 1, 1, 1, 1, "cloud", `sleep-${index}`],
							[x + 1, 14, 1, 4, 1, 1, "cloud", `sleep-${index}`],
						])),
			];
		}),
	),
	size: 42,
	middle: [0, 5, 0],
	from: { around: 0.4, above: 0.32 },
	move: (part, time) =>
		part === "builder"
			? { y: hop(time, 3.2, 1.6), x: Math.sin(time * 0.9) * 1.6 }
			: part.startsWith("sleep")
				? { y: ((time * 0.8 + (part.endsWith("0") ? 0 : 1)) % 2) * 1.2 }
				: undefined,
};

/** Work on a board. One tile after the other is done. */
const issues: Shape = {
	cubes: whole(
		boxes([[-17, -8, 0, 34, 22, 1, "ink"]]),
		...[0, 1, 2].map((column) =>
			[0, 1, 2]
				.filter((row) => row <= 2 - (column === 1 ? 1 : 0))
				.flatMap((row) => {
					const [x, y] = [-15 + column * 11, 7 - row * 7];
					const color = (["ash", "sky", "grass"] as const)[column] ?? "ash";
					return boxes([
						[x, y, 1, 9, 5, 1, "stone"],
						[x + 1, y + 1, 2, 2, 2, 1, color],
						[x + 4, y + 3, 2, 4, 1, 1, "cloud"],
						[x + 4, y + 1, 2, 3, 1, 1, "ash"],
					]);
				}),
		),
		boxes([
			[-4, -7, 3, 9, 5, 1, "stone", "moving"],
			[-3, -6, 4, 2, 2, 1, "gold", "moving"],
			[0, -4, 4, 4, 1, 1, "white", "moving"],
			[0, -6, 4, 3, 1, 1, "cloud", "moving"],
		]),
	),
	size: 44,
	middle: [0, 3, 0],
	from: { around: 0.42, above: 0.26 },
	move: (part, time) => {
		if (part !== "moving") return undefined;
		const along = (Math.sin(time * 0.9) + 1) / 2;
		return { x: along * 11, z: Math.sin(along * Math.PI) * 4 };
	},
};

/** Steps that follow each other, every time in the same way. */
const workflows: Shape = {
	cubes: whole(
		...([-16, -3, 10] as const).map((x, index) =>
			boxes([
				[x, 0, 0, 7, 7, 7, (["sky", "gold", "grass"] as const)[index] ?? "sky"],
				[x + 2, 2, 7, 3, 3, 1, "white"],
			]),
		),
		boxes([
			[-9, 3, 3, 6, 1, 1, "cloud"],
			[4, 3, 3, 6, 1, 1, "cloud"],
			[-20, 9, 2, 3, 3, 3, "white", "ball"],
		]),
	),
	size: 42,
	middle: [0, 4, 3],
	move: (part, time) => {
		if (part !== "ball") return undefined;
		const along = (time * 0.42) % 1;
		return { x: along * 36, y: Math.abs(Math.sin(along * Math.PI * 3)) * 5 };
	},
};

/** Two places of one game, and the way between them. */
const places: Shape = {
	cubes: whole(
		at([...ground(8, 2), ...tree(-3, -2), ...tree(3, 2, 2)], -12, 0, 0),
		at(
			whole(
				ground(7, 5).map((cube) =>
					cube.y === 0 ? { ...cube, color: "sand" as const } : cube,
				),
				boxes([
					[-3, 1, -3, 5, 6, 5, "violet"],
					[-1, 1, 2, 1, 3, 1, "ink"],
				]),
			),
			12,
			4,
			0,
		),
		Array.from({ length: 11 }, (_, step) => step).flatMap((step) =>
			[-1, 0, 1].map((z) => ({
				x: step - 5,
				y: Math.round(step * 0.4),
				z,
				color: step % 2 ? ("wood" as const) : ("sand" as const),
			})),
		),
		at(person("rose"), 0, 1, 0, "player"),
	),
	size: 46,
	middle: [0, 3, 0],
	pivots: { player: [1, 1, 0] },
	move: (part, time) => {
		if (part !== "player") return undefined;
		const along = (Math.sin(time * 0.7) + 1) / 2;
		return { x: -9 + along * 18, y: along * 4 + hop(time, 7, 0.8) };
	},
};

/** Notes that know each other. */
const memory: Shape = (() => {
	const notes: [number, number, number, Color][] = [
		[-14, 9, 0, "gold"],
		[-2, 12, -3, "sky"],
		[11, 9, 1, "rose"],
		[-9, -1, 2, "grass"],
		[4, 1, 4, "white"],
		[15, -2, -2, "violet"],
	];
	const links: [number, number][] = [
		[0, 1],
		[1, 2],
		[0, 3],
		[1, 4],
		[3, 4],
		[4, 5],
		[2, 5],
	];
	return {
		cubes: whole(
			links.flatMap(([from, to]) => {
				const [a, b] = [notes[from], notes[to]];
				if (!a || !b) return [];
				return Array.from({ length: 13 }, (_, step) => {
					const share = (step + 1) / 14;
					const along = (axis: 0 | 1 | 2) =>
						Math.round(a[axis] + 2 + (b[axis] - a[axis]) * share);
					return {
						x: along(0),
						y: along(1),
						z: along(2) - 1,
						color: "stone" as const,
					};
				});
			}),
			...notes.map(([x, y, z, color], index) =>
				boxes([
					[x, y, z, 5, 5, 2, color, `note-${index}`],
					[x + 1, y + 3, z + 2, 3, 1, 1, "ink", `note-${index}`],
					[x + 1, y + 1, z + 2, 2, 1, 1, "ink", `note-${index}`],
				]),
			),
		),
		size: 44,
		middle: [2, 6, 0],
		from: { around: 0.45, above: 0.26 },
		move: (part: string, time: number) => ({
			y: part ? Math.sin(time * 1.1 + Number(part.slice(5)) * 1.7) * 0.7 : 0,
		}),
	};
})();

/** Everything there is, on one island. */
const ready: Shape = (() => {
	const base = island(3);
	return {
		...base,
		cubes: whole(
			base.cubes,
			at(person("gold"), 0, 1, 8, "player"),
			boxes([
				[11, 1, 5, 1, 9, 1, "cloud"],
				[12, 7, 5, 4, 3, 1, "red", "flag"],
			]),
		),
		size: 37,
		pivots: { ...base.pivots, player: [1, 1, 8] },
		move: (part, time) =>
			part === "player"
				? { y: hop(time, 2.6, 2.4), turn: Math.sin(time * 1.3) * 0.5 }
				: part === "flag"
					? { z: Math.sin(time * 3) * 0.35 }
					: base.move?.(part, time),
	};
})();

// ---- How 3D models are made

const stand = (x: number, wide: number): Cube[] =>
	boxes([
		[x - wide - 1, -3, -wide - 1, wide * 2 + 3, 1, wide * 2 + 3, "ink"],
		[x - wide, -2, -wide, wide * 2 + 1, 1, wide * 2 + 1, "stone"],
		[x - wide + 1, -1, -wide + 1, wide * 2 - 1, 1, wide * 2 - 1, "cloud"],
	]);

/** A soft, round character, as someone would model it. Its cubes are small, so it has real curves. */
function softPet(scale: number, part: string): Cube[] {
	const cubes: Cube[] = [];
	const wide = 13;
	const isIn = (x: number, y: number, z: number) => {
		const head = Math.hypot(x / 13, (y - 13) / 11.6, z / 12) <= 1;
		// Two ears, each a small egg that leans outward.
		const ear = [-1, 1].some(
			(side) =>
				Math.hypot(
					(x - side * (8 + (y - 22) * 0.18)) / 3.6,
					(y - 23.5) / 5.4,
					z / 2.8,
				) <= 1,
		);
		return head || ear;
	};
	for (let x = -wide; x <= wide; x++) {
		for (let y = 0; y <= 30; y++) {
			for (let z = -wide; z <= wide; z++) {
				if (!isIn(x, y, z)) continue;
				const isHidden =
					isIn(x + 1, y, z) &&
					isIn(x - 1, y, z) &&
					isIn(x, y + 1, z) &&
					isIn(x, y - 1, z) &&
					isIn(x, y, z + 1) &&
					isIn(x, y, z - 1);
				if (isHidden) continue;
				const isFace = z > 5;
				const side = Math.abs(x);
				const isEye =
					isFace &&
					side >= 4 &&
					side <= 6 &&
					y >= 12 &&
					y <= 16 &&
					!(side !== 5 && (y === 12 || y === 16));
				const isGlint = isEye && y >= 14 && y <= 15 && x === (x > 0 ? 6 : -4);
				const isCheek = isFace && side >= 8 && side <= 10 && y >= 9 && y <= 10;
				const isMouth = isFace && y === 9 && side <= 1;
				const isNose = isFace && (y === 11 || y === 12) && side <= 1;
				const isMuzzle = isFace && Math.hypot(x / 4.4, (y - 9.6) / 3) <= 1;
				const isEar = y > 21 && side > 4 && z > 0.5 && y < 28;
				cubes.push({
					x: x * scale,
					y: y * scale,
					z: z * scale,
					size: scale,
					part,
					color: isGlint
						? "white"
						: isEye || isMouth
							? "ink"
							: isCheek || isNose || isEar
								? "rose"
								: isMuzzle || y < 4
									? "cloud"
									: "violet",
				});
			}
		}
	}
	return cubes;
}

/** Lines of a script, in the air. */
const script = (x: number, y: number, z: number): Cube[] => {
	const lines: [indent: number, words: [wide: number, color: Color][]][] = [
		[
			0,
			[
				[3, "violet"],
				[5, "cloud"],
			],
		],
		[
			2,
			[
				[4, "sky"],
				[2, "gold"],
				[3, "ash"],
			],
		],
		[
			2,
			[
				[2, "violet"],
				[6, "cloud"],
			],
		],
		[
			4,
			[
				[5, "grass"],
				[2, "gold"],
			],
		],
		[
			4,
			[
				[3, "sky"],
				[4, "cloud"],
			],
		],
		[2, [[4, "rose"]]],
		[0, [[2, "violet"]]],
	];
	return lines.flatMap(([indent, words], line) => {
		let at = indent;
		return words.flatMap(([wide, color]) => {
			const start = at;
			at += wide + 1;
			return Array.from({ length: wide }, (_, index) => ({
				x: x + (start + index) * 0.8,
				y: y - line * 1.5,
				z,
				size: 0.8,
				color,
				part: `line-${line}`,
			}));
		});
	});
};

/** A tree of whole blocks, and what a script draws best: the same thing many times. */
const blockTree = (x: number, tall: number, part?: string): Cube[] =>
	boxes([
		[x - 1, 0, -1, 3, 4, 3, "wood", part],
		[x - 5, 4, -5, 11, 3, 11, "moss", part],
		[x - 4, 7, -4, 9, 3, 9, "grass", part],
		[x - 3, 10, -3, 7, 3, 7, "moss", part],
		...(tall > 3
			? ([
					[x - 2, 13, -2, 5, 3, 5, "grass", part],
					[x, 16, 0, 1, 2, 1, "gold", part],
				] satisfies Box[])
			: []),
	]);

const float = (time: number, late = 0) => Math.sin(time * 1.3 + late) * 0.45;

/** Blender: a soft character that looks around. */
const blender: Shape = {
	cubes: [...stand(0, 9), ...softPet(0.66, "pet")],
	size: 31,
	middle: [0, 7.5, 0],
	from: { around: 0.45, above: 0.3 },
	pivots: { pet: [0, 0, 0] },
	move: (part, time) =>
		part === "pet"
			? {
					turn: Math.sin(time * 0.7) * 0.55 + 0.25,
					y: Math.max(0, Math.sin(time * 1.7)) ** 6 * 1.6,
				}
			: undefined,
};

/** Native code: a script writes, and what it says stands beside it. */
const code: Shape = {
	cubes: [...stand(6, 8), ...blockTree(6, 4, "tree"), ...script(-18, 13, 3)],
	size: 35,
	middle: [-1, 6.5, 0],
	from: { around: 0.45, above: 0.3 },
	pivots: { tree: [6.5, 0, 0.5] },
	move: (part, time) => {
		if (part === "tree") return { turn: Math.sin(time * 0.5) * 0.4 };
		const line = Number(part.slice(5));
		return {
			y: float(time, line * 0.5) * 0.6,
			// The line that's being written comes a little closer.
			z: Math.floor(time * 1.6) % 7 === line ? 1.2 : 0,
		};
	},
};

/** Both beside each other, as long as nobody chose. */
const either: Shape = {
	cubes: [
		...stand(-10, 7),
		...at(softPet(0.5, "pet"), -9.5, 0, 0.5),
		...stand(10, 7),
		...blockTree(10, 4, "tree"),
	],
	size: 37,
	middle: [0, 7, 0],
	from: { around: 0.42, above: 0.3 },
	pivots: { pet: [-9.5, 0, 0.5], tree: [10.5, 0, 0.5] },
	move: (part, time) =>
		part === "pet"
			? { turn: Math.sin(time * 0.7) * 0.4 + 0.2 }
			: part === "tree"
				? { turn: Math.sin(time * 0.5) * 0.35 }
				: undefined,
};

/** A folder with a game that looks out of it. */
const folder: Shape = {
	cubes: whole(
		boxes([
			[-12, -7, -3, 24, 16, 1, "clay"],
			[-12, 9, -3, 9, 2, 1, "clay"],
			[-12, -8, -3, 24, 1, 7, "earth"],
			[-12, -7, 3, 24, 11, 1, "sand"],
			[-10, -5, 4, 7, 2, 1, "white"],
			[-9, -4, -1, 16, 16, 1, "white", "sheet"],
			[-7, 8, 0, 9, 1, 1, "ash", "sheet"],
			[-7, 6, 0, 12, 1, 1, "cloud", "sheet"],
		]),
		at(
			whole(ground(4, 3), tree(-1, -1, 2)).map((cube) => cube),
			5,
			9,
			1,
			"game",
		),
	),
	size: 38,
	middle: [0, 3, 0],
	from: { around: 0.5, above: 0.3 },
	pivots: { game: [5, 9, 1], sheet: [0, 0, 0] },
	move: (part, time) =>
		part === "game"
			? { y: float(time) * 1.6 + 1, turn: time * 0.4 }
			: part === "sheet"
				? { y: float(time, 1) }
				: undefined,
};

export const shapes = {
	blender,
	code,
	either,
	folder,
	land: island(0),
	garden: island(1),
	shop: island(2),
	pets: island(3),
	menu: menu("deep", "grass"),
	menuGold: menu("gold", "red"),
	menuViolet: menu("violet", "sky"),
	model: pet(),
	modelEars: pet({ hasBigEars: true, hasCollar: true }),
	play,
	project,
	ready,
	studios,
	issues,
	workflows,
	places,
	memory,
} satisfies Record<string, Shape>;

export type ShapeName = keyof typeof shapes;
