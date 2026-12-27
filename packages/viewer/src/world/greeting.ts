import {
	at,
	boxes,
	type Color,
	type Cube,
	chance,
	ground,
	hop,
	type Pose,
	type Shape,
	small,
	tree,
	whole,
} from "./shapes";

// The first thing anyone sees: a word that is a small world of its own, and pieces of games that fly around it.

const TALL = 14;
const DEEP = 5;

const letters: Record<string, string[]> = {
	H: [
		"###.....###",
		"###.....###",
		"###.....###",
		"###.....###",
		"###.....###",
		"###########",
		"###########",
		"###########",
		"###.....###",
		"###.....###",
		"###.....###",
		"###.....###",
		"###.....###",
		"###.....###",
	],
	e: [
		"..######..",
		".########.",
		"###....###",
		"###....###",
		"##########",
		"##########",
		"###.......",
		"###....###",
		".########.",
		"..######..",
	],
	l: Array.from({ length: TALL }, () => "###"),
	o: [
		"..######..",
		".########.",
		"###....###",
		"###....###",
		"###....###",
		"###....###",
		"###....###",
		"###....###",
		".########.",
		"..######..",
	],
	O: [
		"..########..",
		".##########.",
		"####....####",
		"###......###",
		"###......###",
		"###......###",
		"###......###",
		"###......###",
		"###......###",
		"###......###",
		"###......###",
		"####....####",
		".##########.",
		"..########..",
	],
	á: [
		"..#######.",
		".#########",
		".......###",
		"..########",
		".#########",
		"###....###",
		"###....###",
		"##########",
		".#########",
		"..####.###",
	],
};

/** One letter. Its top is overgrown, and earth still hangs from below. */
function letter(name: string, left: number, part: string): Cube[] {
	const rows = letters[name] ?? [];
	const has = (x: number, y: number) => rows[rows.length - 1 - y]?.[x] === "#";
	const cubes: Cube[] = [];
	const add = (x: number, y: number, z: number, color: Color, size = 1) =>
		cubes.push({ x: left + x, y, z, color, part, size });
	for (let y = 0; y < rows.length; y++) {
		for (let x = 0; x < (rows[0]?.length ?? 0); x++) {
			if (!has(x, y)) continue;
			const luck = chance(left + x, y, 3);
			const isTop = !has(x, y + 1);
			// Only what's open to the sky is overgrown, so the holes of a letter stay easy to see.
			const isOpen =
				isTop && !rows.some((_, above) => above > y && has(x, above));
			const isInside =
				!isTop && has(x, y - 1) && has(x - 1, y) && has(x + 1, y);
			// Grass hangs over the edge, longer in some places.
			const isUnderGrass = (down: number) =>
				!rows.some((_, above) => above > y + down && has(x, above));
			const hangs = isOpen
				? 1
				: isUnderGrass(1) && luck > 0.42
					? 1
					: isUnderGrass(2) && luck > 0.8
						? 1
						: 0;
			for (let z = 0; z < DEEP; z++) {
				const isFront = z === DEEP - 1;
				if (isInside && z > 0 && !isFront) continue;
				const green = chance(left + x, z, 7) > 0.68 ? "moss" : "grass";
				const isGreen = isOpen || (isFront && hangs);
				// The light fades toward the ground, one cube at a time.
				const fades = luck > 0.62 + (y / TALL) * 0.9;
				add(
					x,
					y,
					z,
					isGreen ? green : isFront ? (fades ? "cloud" : "white") : "ash",
				);
			}
			if (isOpen) {
				for (let z = 0; z < DEEP; z++) {
					const grows = chance(left + x, z, 11);
					if (grows > 0.9)
						add(x, y + 0.75, z, grows > 0.95 ? "rose" : "gold", 0.45);
					else if (grows > 0.72) add(x, y + 0.7, z, "grass", 0.4);
				}
			}
			if (y === 0) {
				const long = Math.round(luck * 2.6);
				for (let step = 1; step <= long; step++)
					for (let z = 1; z < DEEP - 1; z++)
						if (chance(left + x + z * 9, step, 5) > step * 0.27)
							add(x, -step, z, step === 1 ? "clay" : "earth");
			}
		}
	}
	return cubes;
}

/** Makes something smaller or larger, around where it begins. */
const scaled = (cubes: Cube[], by: number): Cube[] =>
	cubes.map((cube) => ({
		...cube,
		x: cube.x * by,
		y: cube.y * by,
		z: cube.z * by,
		size: (cube.size ?? 1) * by,
	}));

const VIEW = { around: 0.3, above: 0.27 };
const MIDDLE: [number, number, number] = [0, 6, 2];

/** Where something has to be, to be seen this far to the right of the word, above it, and closer to the viewer. */
function spot(right: number, up: number, near: number) {
	const [sa, ca] = [Math.sin(VIEW.around), Math.cos(VIEW.around)];
	const [sb, cb] = [Math.sin(VIEW.above), Math.cos(VIEW.above)];
	return [
		MIDDLE[0] + right * ca - up * sa * sb + near * sa * cb,
		MIDDLE[1] + up * cb + near * sb,
		MIDDLE[2] - right * sa - up * ca * sb + near * ca * cb,
	] as const;
}

// ---- What flies around it. Each is made around its own middle.

/** An agent, on its way with a cube. */
const robot = (body: Color, face: Color, eye: Color, cargo: Color) =>
	boxes([
		[-2, -8, -1, 2, 2, 3, body],
		[1, -8, -1, 2, 2, 3, body],
		[-2, -9, 0, 2, 1, 1, "gold"],
		[1, -9, 0, 2, 1, 1, "gold"],
		[-3, -6, -1, 7, 5, 4, body],
		[-5, -4, 0, 2, 2, 5, body],
		[4, -4, 0, 2, 2, 5, body],
		[-1, -4, 3, 3, 2, 1, face],
		[-3, 0, -2, 7, 6, 6, body],
		[-2, 1, 4, 5, 4, 1, face],
		[-1, 2, 5, 1, 2, 1, eye],
		[1, 2, 5, 1, 2, 1, eye],
		[0, 6, 0, 1, 2, 1, "ash"],
		[0, 8, 0, 1, 1, 1, "gold"],
		[-2, -4, 5, 5, 5, 5, cargo],
	]);

const land: Cube[] = whole(
	ground(7, 3),
	tree(-4, -3),
	tree(4, 3, 2),
	boxes([
		[0, 1, -5, 5, 4, 4, "cloud"],
		[-1, 5, -6, 7, 1, 6, "rose"],
		[0, 6, -5, 5, 1, 4, "rose"],
		[2, 1, -1, 1, 3, 1, "wood"],
		[0, 0, 0, 4, 1, 1, "sand"],
		[1, 0, 1, 3, 1, 4, "sand"],
		[-4, 1, 3, 1, 1, 1, "rose"],
		[-2, 1, 5, 1, 1, 1, "gold"],
	]),
);

const picture = (rows: string[], colors: Record<string, Color>, z = 0) =>
	rows.flatMap((row, line) =>
		[...row].flatMap((dot, column) => {
			const color = colors[dot];
			return color
				? [
						{
							x: column - (row.length - 1) / 2,
							y: (rows.length - 1) / 2 - line,
							z,
							color,
						},
					]
				: [];
		}),
	);

const heart = ["..", ""].flatMap((_, z) =>
	picture(
		[
			".##..##.",
			"#w######",
			"#w#####d",
			"#######d",
			".#####d.",
			"..###d..",
			"...#d...",
		],
		{ "#": "rose", w: "white", d: "red" },
		z,
	),
);
const coin = [0, 1].flatMap((z) =>
	picture(
		[
			"..####..",
			".######.",
			"###ww###",
			"##w#####",
			"##w#####",
			"###ww###",
			".######.",
			"..####..",
		],
		{ "#": "gold", w: "white" },
		z,
	),
);
const gem = whole(
	...[1, 2, 3, 4, 3, 2, 1, 0].map((wide, row) => {
		const y = 4 - row;
		const cubes: Cube[] = [];
		for (let x = -wide; x <= wide; x++)
			for (let z = -wide; z <= wide; z++) {
				const far = Math.abs(x) + Math.abs(z);
				if (far > wide + 0.5 || (far < wide - 1 && row > 0)) continue;
				cubes.push({ x, y, z, color: x + y > 1 ? "white" : "violet" });
			}
		return cubes;
	}),
);
const sword = [0, 1].flatMap((z) =>
	picture(
		[
			"..........ww",
			".........wcw",
			"........wcs.",
			".......wcs..",
			"......wcs...",
			".....wcs....",
			"g...wcs.....",
			"gg.wcs......",
			".ggcs.......",
			"..gg........",
			".b.gg.......",
			"b...........",
		],
		{ w: "white", c: "cloud", s: "ash", g: "gold", b: "wood" },
		z,
	),
);
const pad: Cube[] = whole(
	boxes([
		[-8, -2, 0, 17, 6, 3, "cloud"],
		[-9, -5, 0, 5, 7, 3, "cloud"],
		[5, -5, 0, 5, 7, 3, "cloud"],
		[-7, 4, 0, 4, 1, 2, "ash"],
		[4, 4, 0, 4, 1, 2, "ash"],
		[-6, 0, 3, 3, 1, 1, "coal"],
		[-5, -1, 3, 1, 3, 1, "coal"],
		[5, 0, 3, 1, 1, 1, "sky"],
		[7, 0, 3, 1, 1, 1, "red"],
		[6, 1, 3, 1, 1, 1, "gold"],
		[6, -1, 3, 1, 1, 1, "grass"],
		[-3, -2, 3, 2, 2, 2, "stone"],
		[2, -2, 3, 2, 2, 2, "stone"],
		[0, 2, 3, 1, 1, 1, "violet"],
	]),
);
const chest: Cube[] = whole(
	boxes([
		[-5, -4, -3, 11, 5, 7, "wood"],
		[-5, 1, -4, 11, 5, 2, "wood"],
		[-5, 6, -4, 11, 1, 2, "clay"],
		[-5, -4, 4, 1, 5, 1, "earth"],
		[5, -4, 4, 1, 5, 1, "earth"],
		[-1, -2, 4, 3, 3, 1, "gold"],
		[0, -1, 5, 1, 1, 1, "ink"],
		[-4, 1, -2, 9, 1, 5, "gold"],
		[-3, 2, -1, 3, 1, 2, "gold"],
		[1, 2, 0, 2, 1, 2, "white"],
		[2, 2, -2, 2, 2, 1, "violet"],
	]),
);
const panel: Cube[] = whole(
	boxes([
		[-9, -6, 0, 19, 13, 1, "coal"],
		[-9, 4, 1, 19, 3, 1, "deep"],
		[-7, 5, 2, 6, 1, 1, "white"],
		[7, 5, 2, 1, 1, 1, "red"],
		[-8, -5, 1, 5, 8, 1, "stone"],
		[-2, -5, 1, 5, 8, 1, "stone"],
		[4, -5, 1, 5, 8, 1, "stone"],
		[-7, -1, 2, 3, 3, 1, "gold"],
		[-1, -1, 2, 3, 3, 1, "rose"],
		[5, -1, 2, 3, 3, 1, "sky"],
		[-7, -4, 2, 3, 1, 1, "grass"],
		[-1, -4, 2, 3, 1, 1, "grass"],
		[5, -4, 2, 3, 1, 1, "grass"],
	]),
);
const cloud = boxes([
	[-6, 0, -2, 12, 2, 4, "white"],
	[-4, 2, -1, 6, 2, 3, "white"],
	[2, 2, -1, 2, 1, 2, "cloud"],
	[-5, -1, -1, 9, 1, 3, "cloud"],
]);
const rocket = boxes([
	[-5, -1, -1, 9, 3, 3, "white"],
	[4, 0, 0, 3, 1, 1, "red"],
	[4, -1, -1, 1, 3, 3, "red"],
	[0, 0, 2, 2, 1, 1, "sky"],
	[0, 0, -2, 2, 1, 1, "sky"],
	[-5, 2, 0, 3, 2, 1, "red"],
	[-5, -1, 2, 3, 1, 2, "red"],
	[-5, -1, -3, 3, 1, 2, "red"],
	[-6, 0, 0, 1, 1, 1, "stone"],
]);

type Flyer = {
	cubes: Cube[];
	/** To the right of the word, above it, and toward the viewer. */
	spot: [right: number, up: number, near: number];
	size: number;
	/** How it's turned, and whether it goes around or only sways. */
	turn?: number;
	spins?: number;
	sways?: number;
};

const flyers: Record<string, Flyer> = {
	claude: {
		cubes: robot("terra", "sand", "ink", "gold"),
		spot: [-33, 7, -12],
		size: 0.62,
		turn: 0.9,
	},
	codex: {
		cubes: robot("cloud", "ink", "white", "sky"),
		spot: [31, 11, -4],
		size: 0.56,
		turn: -0.5,
	},
	gemini: {
		cubes: robot("violet", "white", "ink", "rose"),
		spot: [-26, -14, 0],
		size: 0.44,
		turn: 0.6,
	},
	land: { cubes: land, spot: [35, -9, 8], size: 0.66, sways: 0.5 },
	panel: { cubes: panel, spot: [-34, -12, 8], size: 0.56, turn: 0.55 },
	pad: { cubes: pad, spot: [-26, -27, 14], size: 0.66, turn: 0.5, sways: 0.3 },
	chest: { cubes: chest, spot: [27, -27, 14], size: 0.7, turn: -0.2 },
	coin: { cubes: coin, spot: [-15, 16.5, 2], size: 0.5, spins: 1.8 },
	heart: { cubes: heart, spot: [15.5, 17, -2], size: 0.5, sways: 0.9 },
	gem: { cubes: gem, spot: [41, 3, 0], size: 0.55, spins: 0.9 },
	sword: { cubes: sword, spot: [-37.5, 17, -14], size: 0.42, sways: 0.7 },
	cloudA: { cubes: cloud, spot: [2, 18.5, -40], size: 0.7, turn: 0.3 },
	cloudB: { cubes: cloud, spot: [-45, -1, -40], size: 0.8, turn: 0.3 },
	cloudC: { cubes: cloud, spot: [40, 18, -44], size: 0.8, turn: 0.3 },
};
const names = Object.keys(flyers);

/** Small cubes everywhere, in a few rings that turn slowly. */
const loose: Cube[] = Array.from({ length: 84 }, (_, index) => {
	const angle = index * 2.399;
	const far = 34 + (index % 9) * 3.4;
	const colors: Color[] = ["cloud", "stone", "ash", "violet", "white", "gold"];
	return {
		x: Math.cos(angle) * far,
		y: 3 + chance(index, 3) * 27,
		z: Math.sin(angle) * far,
		color: colors[index % colors.length] ?? "ash",
		size: 0.35 + chance(index, 8) * 0.75,
		part: `loose-${index % 3}`,
	};
});

const TRAIL = 9;
/** The way around the word: in front of it above, and behind it below. */
function lap(time: number): Required<Pick<Pose, "x" | "y" | "z" | "turn">> {
	const angle = time * 0.55;
	const [x, z] = [Math.cos(angle) * 31, Math.sin(angle) * 20];
	const [dx, dz] = [-Math.sin(angle) * 31, Math.cos(angle) * 20];
	return {
		x,
		z,
		y: 11 + Math.sin(angle) * 11 + Math.sin(angle * 3) * 1.2,
		turn: Math.atan2(-dz, dx),
	};
}

const DROPS = 7;

/** The word as a world. What's the same in two of them stays where it is when one becomes the other. */
function greeting(text: string, waterOn: number): Shape {
	const cubes: Cube[] = [];
	const pivots: Shape["pivots"] = {};
	const widths = [...text].map((name) => letters[name]?.[0]?.length ?? 0);
	const width =
		widths.reduce((all, wide) => all + wide, 0) + (widths.length - 1) * 2;
	let left = -Math.floor(width / 2);
	const lefts = widths.map((wide) => {
		const own = left;
		left += wide + 2;
		return own;
	});
	[...text].forEach((name, index) => {
		const part = `w${index}`;
		cubes.push(...letter(name, lefts[index] ?? 0, part));
	});

	// Water that falls down the front of a letter
	const water = (lefts[waterOn] ?? 0) + 1;
	cubes.push(
		...Array.from({ length: TALL }, (_, y) => ({
			x: water,
			y,
			z: DEEP,
			color: y % 5 === 2 ? ("deep" as const) : ("sky" as const),
			part: `w${waterOn}`,
		})),
		...[0, 1, 2, 3].map((z) => ({
			x: water,
			y: TALL - 0.9,
			z: z + 1,
			color: "sky" as const,
			part: `w${waterOn}`,
		})),
		...Array.from({ length: DROPS }, (_, index) => ({
			x: water + (index % 2 ? 0.25 : -0.25),
			y: TALL - 1,
			z: DEEP + 0.4,
			color: "white" as const,
			size: 0.5,
			part: `w${waterOn}.drop${index}`,
		})),
	);

	// Who lives there
	const first = lefts[0] ?? 0;
	const isHigh = text[0] === "H";
	const last = widths.length - 1;
	const lastLeft = lefts[last] ?? 0;
	const lastTop = letters[text[last] ?? ""]?.length ?? 0;
	const pet = isHigh
		? ([first + 5, 9, 1.5] as const)
		: ([lastLeft + 4, lastTop, 1.5] as const);
	const player = isHigh
		? ([lastLeft + 4, lastTop, 2] as const)
		: ([first + 7.5, TALL, 2] as const);
	cubes.push(
		...at(
			scaled(tree(0, 0, 3), 0.85),
			first + (isHigh ? 1 : 3),
			TALL - 1,
			2,
			"w0",
		),
		...at(
			scaled(small("gold", "white"), 0.8),
			...pet,
			`w${isHigh ? 0 : last}.dog`,
		),
		...at(
			whole(
				boxes([
					[-2, 0, 0, 2, 4, 2, "deep"],
					[1, 0, 0, 2, 4, 2, "deep"],
					[-2, 4, 0, 5, 5, 2, "sky"],
					[-3, 5, 0, 1, 4, 2, "sand"],
					[3, 5, 0, 1, 4, 2, "sand"],
					[-2, 9, -1, 5, 5, 4, "sand"],
					[-2, 13, -1, 5, 2, 4, "earth"],
					[-2, 10, -2, 5, 5, 1, "earth"],
					[-1, 10, 3, 1, 2, 1, "ink"],
					[1, 10, 3, 1, 2, 1, "ink"],
				]),
			).map((cube) => ({
				...cube,
				x: cube.x * 0.55,
				y: cube.y * 0.55,
				z: cube.z * 0.55,
				size: 0.55,
			})),
			...player,
			`w${isHigh ? last : 0}.player`,
		),
		...at(
			boxes([
				[0, 0, 0, 1, 6, 1, "cloud"],
				[1, 4, 0, 4, 2, 1, "red"],
			]),
			(lefts[last - 1] ?? 0) + 1,
			(letters[text[last - 1] ?? ""]?.length ?? 0) - 0.5,
			last - 1 === waterOn ? 0 : 2,
			`w${last - 1}`,
		),
	);
	if (text.includes("á")) {
		// The accent is the brightest thing on it.
		cubes.push(
			...[0, 1, 2].flatMap((step) =>
				[0, 1, 2].flatMap((wide) =>
					[1, 2, 3].map((z) => ({
						x: lastLeft + 4.5 + step + wide,
						y: lastTop + 8.5 + step,
						z,
						color: "gold" as const,
						part: `w${last}.accent`,
					})),
				),
			),
		);
	}

	for (const [name, { cubes: own, spot: place, size }] of Object.entries(
		flyers,
	)) {
		const [x, y, z] = spot(...place);
		pivots[name] = [x, y, z];
		cubes.push(...at(scaled(own, size), x, y, z, name));
	}
	cubes.push(...loose);
	cubes.push(
		...scaled(rocket, 0.55).map((cube) => ({ ...cube, part: "rocket" })),
	);
	for (let index = 0; index < TRAIL; index++)
		cubes.push({
			x: 0,
			y: 0,
			z: 0,
			size: 1.15 - index * 0.1,
			color: index < 2 ? "white" : index < 5 ? "gold" : "terra",
			part: `trail-${index}`,
		});

	return {
		cubes,
		family: "greeting",
		size: 57,
		middle: MIDDLE,
		pivots: {
			...pivots,
			[`w${isHigh ? 0 : last}.dog`]: [pet[0] + 0.4, 0, 2],
			[`w${isHigh ? last : 0}.player`]: [player[0] + 0.3, 0, 2],
		},
		from: VIEW,
		move: (part, time) => {
			if (part[0] === "w") {
				const [own = "", who = ""] = part.split(".");
				const y = Math.sin(time * 1.2 - Number(own.slice(1)) * 0.7) * 0.55;
				if (who === "dog")
					return {
						y: y + hop(time, 3.4, 1.2),
						turn: Math.sin(time * 0.8) * 0.8 - 0.7,
					};
				if (who === "player")
					return {
						y: y + hop(time + 0.4, 2.7, 2.6),
						turn: Math.sin(time * 1.1) * 0.5,
					};
				if (who === "accent") return { y: y + Math.sin(time * 2.2) * 0.4 };
				if (who.startsWith("drop")) {
					const fall = (time * 0.75 + Number(who.slice(4)) / DROPS) % 1;
					return { y: y - fall ** 1.5 * TALL };
				}
				return { y };
			}
			if (part.startsWith("loose"))
				return { turn: time * 0.03 * (1 + Number(part.slice(6)) * 0.6) };
			if (part === "rocket") return lap(time);
			if (part.startsWith("trail")) {
				const { x, y, z } = lap(time - 0.17 - Number(part.slice(6)) * 0.075);
				return { x, y, z };
			}
			const flyer = flyers[part];
			if (!flyer) return undefined;
			const own = names.indexOf(part) * 1.9;
			return {
				x: Math.sin(time * 0.45 + own) * 0.9,
				y: Math.sin(time * 0.8 + own * 1.3) * 1.3,
				lean: Math.sin(time * 0.6 + own) * 0.12,
				turn:
					(flyer.turn ?? 0) +
					(flyer.spins
						? time * flyer.spins
						: Math.sin(time * 0.55 + own) * (flyer.sways ?? 0.25)),
			};
		},
	};
}

export const greetings = {
	en: greeting("Hello", 3),
	"pt-BR": greeting("Olá", 1),
} satisfies Record<string, Shape>;

/** The sign of the app. Everything begins with it. */
export const sign: Shape = (() => {
	const wide = 11;
	const cubes = boxes([[0, 0, 0, wide, wide, wide, "white"]]).map((cube) => {
		const { x, y, z } = cube;
		const isTop = y === wide - 1;
		const isRight = x === wide - 1;
		const lit = isRight ? (z + y) % 2 === 0 && z % 2 === 0 : (x + y) % 2 === 0;
		const color: Color = isTop ? "white" : lit ? "cloud" : "coal";
		return { ...cube, x: x - 5, y: y - 5, z: z - 5, color, part: "sign" };
	});
	return {
		cubes,
		isAwake: true,
		size: 44,
		middle: [0, 0, 0],
		from: { around: Math.PI / 4, above: 0.6 },
		pivots: { sign: [0, 0, 0] },
		move: (_, time) => ({
			turn: Math.max(0, time - 0.75) ** 2.4 * 22,
			scale: 1 - Math.max(0, time - 0.95) ** 1.5 * 1.7,
		}),
	};
})();
