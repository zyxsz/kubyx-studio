// The dithered pixel style: shared by agent icons, usage meters and background light.

const BAYER_4 = [
	[0, 8, 2, 10],
	[12, 4, 14, 6],
	[3, 11, 1, 9],
	[15, 7, 13, 5],
] as const;

const BAYER_8 = Array.from({ length: 64 }, (_, i) => {
	const x = i & 7;
	const y = i >> 3;
	let value = 0;
	for (let bit = 0; bit < 3; bit++) {
		const xb = (x >> bit) & 1;
		const yb = (y >> bit) & 1;
		value |= ((xb ^ yb) << (2 * (2 - bit) + 1)) | (yb << (2 * (2 - bit)));
	}
	return (value + 0.5) / 64;
});

/** Is this pixel on, at a light level from 0 to 1? */
export function isLit(level: number, x: number, y: number) {
	return level > ((BAYER_4[y & 3]?.[x & 3] ?? 0) + 0.5) / 16;
}

/** The finer version, for large soft areas of light. */
export function isLitFine(level: number, x: number, y: number) {
	return level > (BAYER_8[((y & 7) << 3) | (x & 7)] ?? 1);
}

export function smoothstep(from: number, to: number, value: number) {
	const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
	return t * t * (3 - 2 * t);
}

export function gaussian(distance: number, width: number) {
	return Math.exp(-((distance / width) ** 2));
}

export const PIXEL_ICON_SIZE = 16;
const MIDDLE = (PIXEL_ICON_SIZE - 1) / 2;

type Pixel = (x: number, y: number) => boolean;

/** A bright head that circles, with a fading trail. */
function comet(progress: number): Pixel {
	const head = progress * 2 * Math.PI;
	const trail = Array.from({ length: 40 }, (_, i) => {
		const age = i / 40;
		const angle = head - age * 4.2;
		return {
			age,
			x: 0.66 * Math.cos(angle),
			y: 0.66 * Math.sin(angle),
			width: 0.34 * (1 - age * 0.75),
		};
	});
	return (x, y) => {
		const u = (x - MIDDLE) / 8;
		const v = (y - MIDDLE) / 8;
		let level = 0;
		for (const dot of trail) {
			const distance = Math.hypot(u - dot.x, v - dot.y);
			if (distance < dot.width) {
				level = Math.max(
					level,
					(1.2 - dot.age * 1.15) * (1 - (distance / dot.width) ** 2 * 0.3),
				);
			}
		}
		return isLit(level, x, y);
	};
}

/** A warning triangle. A ripple crosses it, then it rests. */
function triangle(progress: number): Pixel {
	const ripple = progress < 0.46 ? -1.3 + (2.6 * progress) / 0.46 : 9;
	return (x, y) => {
		const inside =
			y >= 1 && y <= 14 && Math.abs(x - MIDDLE) <= 1.01 + (y - 1) * 0.5;
		if (!inside || (y === 14 && (x === 0 || x === 15))) return false;
		const mark =
			(x === 7 || x === 8) && ((y >= 5 && y <= 9) || y === 11 || y === 12);
		if (mark) return false;
		// Pixels beside the "!" stay solid, so it can always be read.
		if ((x === 6 || x === 9) && y >= 5 && y <= 12) return true;
		const position = ((x - MIDDLE) / 8 + (y - MIDDLE) / 8) / 2;
		return isLit(1.15 - 0.85 * gaussian(position - ripple, 0.24), x, y);
	};
}

const GLASS_WIDTH = [
	6.5, 5.5, 4.5, 4.5, 4.5, 3.5, 2.5, 1.5, 1.5, 2.5, 3.5, 4.5, 4.5, 4.5, 5.5,
	6.5,
];

function sand(rows: number[], fromMiddle: boolean) {
	const cells: { x: number; y: number }[] = [];
	for (const y of rows) {
		for (let x = 0; x < PIXEL_ICON_SIZE; x++) {
			if (Math.abs(x - MIDDLE) < (GLASS_WIDTH[y] ?? 0)) cells.push({ x, y });
		}
	}
	const side = fromMiddle ? 1 : -1;
	return cells
		.sort(
			(a, b) =>
				b.y - a.y || side * (Math.abs(a.x - MIDDLE) - Math.abs(b.x - MIDDLE)),
		)
		.map(({ x, y }) => y * PIXEL_ICON_SIZE + x);
}

const SAND_ABOVE = sand([7, 6, 5, 4, 3], false);
const SAND_BELOW = sand([13, 12, 11, 10, 9], true);

function glassAt(fallen: number): Pixel {
	const filled = new Set([
		...SAND_ABOVE.slice(0, Math.round(SAND_ABOVE.length * (1 - fallen))),
		...SAND_BELOW.slice(0, Math.round(SAND_BELOW.length * fallen)),
	]);
	return (x, y) => {
		const distance = Math.abs(x - MIDDLE);
		const width = GLASS_WIDTH[y] ?? 0;
		if (distance > width) return false;
		if (y < 2 || y > 13 || distance === width) return true;
		if (filled.has(y * PIXEL_ICON_SIZE + x)) return isLit(0.7, x, y);
		const falling = fallen > 0 && fallen < 1;
		return (
			falling &&
			x === 7 &&
			y >= 7 &&
			y <= 12 &&
			(y + Math.round(fallen * 60)) % 2 === 1
		);
	};
}

/** Sand falls through, then the glass flips and starts again. */
function hourglass(progress: number): Pixel {
	const flipAt = 0.79;
	if (progress < flipAt) return glassAt(progress / flipAt);
	const angle = smoothstep(flipAt, 1, progress) * Math.PI;
	const cos = Math.cos(angle);
	const sin = Math.sin(angle);
	const full = glassAt(1);
	return (x, y) => {
		const dx = x - MIDDLE;
		const dy = y - MIDDLE;
		const sourceX = Math.round(cos * dx + sin * dy + MIDDLE);
		const sourceY = Math.round(-sin * dx + cos * dy + MIDDLE);
		const outside = sourceX < 0 || sourceX > 15 || sourceY < 0 || sourceY > 15;
		return !outside && full(sourceX, sourceY);
	};
}

/** A ring with gaps, not filled yet. */
function ring(): Pixel {
	return (x, y) => {
		const u = Math.abs(x - MIDDLE);
		const v = Math.abs(y - MIDDLE);
		const distance = Math.hypot(u, v);
		if (distance < 5.6 || distance > 7.1) return false;
		// Eight dashes, the same on every side.
		const [long, short] = u > v ? [u, v] : [v, u];
		const angle = Math.atan2(short, long);
		return angle < 0.26 || angle > 0.5;
	};
}

/** A full disc with a check cut out of it. Its light comes from the top left. */
function disc(): Pixel {
	/** How far below the check a pixel is. The check itself is 0 and 1. */
	const below = (x: number, y: number) => y - (x <= 6 ? x + 3 : 15 - x);
	return (x, y) => {
		if (Math.hypot(x - MIDDLE, y - MIDDLE) > 7.4) return false;
		const near = x >= 4 && x <= 11 ? below(x, y) : 9;
		if (near === 0 || near === 1) return false;
		// Pixels beside the check stay solid, so it can always be read.
		if (near >= -2 && near <= 3) return true;
		return isLit(1.15 - 0.6 * ((x + y - 2 * MIDDLE) / 10), x, y);
	};
}

/** Something that's drawn in pixels, and may move. */
export type PixelShape = {
	draw: (progress: number) => Pixel;
	/** Length of one loop. 0 means it never moves. */
	duration: number;
	/** The frame shown when motion is off. */
	rest: number;
};

export type PixelIconName =
	"todo" | "working" | "needs-you" | "waiting" | "done" | "stopped";

export const PIXEL_ICONS: Record<PixelIconName, PixelShape> = {
	todo: { draw: ring, duration: 0, rest: 0 },
	working: { draw: comet, duration: 1700, rest: 0.32 },
	"needs-you": { draw: triangle, duration: 3400, rest: 0.9 },
	waiting: { draw: hourglass, duration: 3400, rest: 0.35 },
	done: { draw: disc, duration: 0, rest: 0 },
	stopped: { draw: comet, duration: 0, rest: 0 },
};

const HALF_CUBE = 7;

/** A cube seen from a corner. Light goes around it, so one side after the other lights up. */
function cube(progress: number): Pixel {
	const light = (side: number) => {
		const turn = Math.cos((progress - side / 3) * 2 * Math.PI);
		return 0.22 + 0.83 * smoothstep(-0.35, 1, turn);
	};
	const [top, right, left] = [light(0), light(1), light(2)];
	return (x, y) => {
		const u = x - MIDDLE;
		const v = y - MIDDLE;
		const across = Math.abs(u) / HALF_CUBE;
		if (across > 1.05) return false;
		const slope = 0.5 * Math.abs(u);
		// The line where the top meets the sides, highest at the outer corners.
		const edge = -slope;
		if (v < edge - 0.25) {
			return v >= -HALF_CUBE + slope - 0.5 && isLit(top, x, y);
		}
		// A thin gap keeps the three sides apart.
		if (v < edge + 0.75 || Math.abs(u) < 0.4) return false;
		return v <= HALF_CUBE + 0.5 - slope && isLit(u > 0 ? right : left, x, y);
	};
}

/** The sign of Kubyx, the app's own agent. */
export const KUBYX_PIXELS: PixelShape = {
	draw: cube,
	duration: 2600,
	rest: 0.04,
};
