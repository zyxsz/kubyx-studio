import { sidesOfBlock } from "@kubyx-studio/ui/lib/pixel-blocks";
import { insideOf } from "@kubyx-studio/ui/lib/pixel-cubes";
import { isLitFine } from "@kubyx-studio/ui/lib/pixels";

// The steps of an agent, scattered over the background beside its conversation. Each is a cube of pixels, and a dotted
// path leads from one to the next, behind the text. How a cube looks is the state of its step.

/** `paused`: its agent stopped in the middle of it. */
export type TrailLook =
	"todo" | "planning" | "working" | "waiting" | "needs-you" | "paused" | "done";

/** The size of its pixels. Finer than the light around it, as the cubes are small. */
export const TRAIL_CELL = 2;

export type TrailSpot = {
	/** The middle of its cube, in pixels. */
	x: number;
	y: number;
	/** How far it leans, in degrees. Its words lean along. */
	tilt: number;
	/** Where its words are. */
	label: {
		left: number;
		top: number;
		width: number;
		align: "left" | "center" | "right";
	};
};

/** Half of a cube's edge. */
const SIZE = 9.5;
/** Room for a cube from its middle to its words. */
const REACH = 21;
/** The title above, and the message box below. */
const TOP = 70;
const BOTTOM = 96;
/** From the edges of a margin. */
const PAD = 22;
/** How tall words are at most. */
const TALL = 52;
const WIDE = 138;
/** Beside a cube, or with less room below it. */
const BESIDE = { margin: 212, apart: 66 };
const BELOW = { margin: 112, apart: 92 };
/** Text begins right at the left margin, and rarely reaches the right one. So the left side keeps more distance to it. */
const AWAY = 64;
/** A short trail doesn't stretch over the whole height. */
const MOST_APART = 170;

function random(seed: number) {
	const value = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
	return value - Math.floor(value);
}

/** The same words always give the same number, so a Thread keeps its places. */
export function seedOf(words: string) {
	let seed = 7;
	for (const letter of words) seed = (seed * 31 + letter.charCodeAt(0)) % 9973;
	return seed;
}

/**
 * Scatters the steps over both margins of a conversation. Only their height follows the order, everything else is chance,
 * and `name` decides about it. Returns null when there isn't enough room.
 */
export function placeTrail(
	count: number,
	{
		width,
		height,
		column,
		name = "",
	}: { width: number; height: number; column: number; name?: string },
): TrailSpot[] | null {
	const margin = (width - column) / 2;
	const isBeside = margin >= BESIDE.margin;
	const { apart } = isBeside ? BESIDE : BELOW;
	const room = height - TOP - BOTTOM;
	const step = Math.min(MOST_APART, room / count);
	if (margin < BELOW.margin || step * 2 < apart || room <= 0) return null;
	const seed = seedOf(name);
	const chance = (index: number, what: number) =>
		random(seed + index * 17.3 + what * 101.7);
	const first = TOP + (room - step * count) * (0.25 + chance(0, 9) * 0.5);

	let isLeft = chance(0, 1) < 0.5;
	let streak = 0;
	let lastY = Number.NEGATIVE_INFINITY;
	/** Where the last one on each side is, so none lies on another. */
	const lowest = { left: lastY, right: lastY };
	return Array.from({ length: count }, (_, index) => {
		const stays = chance(index, 2) < 0.36 && streak < 1 && step >= apart;
		if (index > 0 && !stays) isLeft = !isLeft;
		streak = stays ? streak + 1 : 0;
		const side = isLeft ? "left" : "right";
		const wanted =
			first + step * (index + 0.5) + (chance(index, 3) - 0.5) * step * 0.7;
		const y = Math.min(
			Math.max(wanted, lastY + 14, lowest[side] + apart),
			height - BOTTOM,
		);
		lastY = y;
		lowest[side] = y;
		const start = isLeft ? 0 : width - margin;
		const lean = chance(index, 4) - 0.5;
		const tilt = lean * 13 + Math.sign(lean) * 1.5;
		if (!isBeside) {
			const wide = margin - (isLeft ? 36 : 14);
			return {
				x: start + 7 + wide / 2 + (chance(index, 5) - 0.5) * (wide - 56),
				y: y - 12,
				tilt: tilt * 0.6,
				label: {
					left: start + 7,
					top: y + 8,
					width: wide,
					align: "center" as const,
				},
			};
		}
		const free = margin - PAD * 2 - REACH * 2 - WIDE;
		const x =
			start +
			PAD +
			REACH +
			WIDE / 2 +
			chance(index, 5) * (isLeft ? Math.max(0, free - AWAY) : free);
		const isAfter = chance(index, 6) < 0.5;
		return {
			x: x + (isAfter ? -1 : 1) * (WIDE / 2),
			y,
			tilt,
			label: {
				left: isAfter ? x - WIDE / 2 + REACH : x + WIDE / 2 - REACH - WIDE,
				top: y - 9,
				width: WIDE,
				align: isAfter ? ("left" as const) : ("right" as const),
			},
		};
	});
}

type Color = readonly [red: number, green: number, blue: number];
const GREY: Color = [196, 193, 208];
const GREEN: Color = [142, 184, 156];
const BLUE: Color = [146, 174, 212];
const YELLOW: Color = [214, 191, 134];
const AMBER: Color = [228, 188, 114];

/** What a cube looks like. Everything is a number, so one look melts into the next. */
type Skin = {
	/** 1 is its usual size. */
	size: number;
	/** From an outline of dots to a whole cube. */
	solid: number;
	strength: number;
	/** The part that's drawn again and again from the bottom up. */
	drawn: number;
	/** The comet around it. */
	orbit: number;
	/** Calm versions of green, blue and yellow, so nothing calls for attention but the one that needs it. */
	color: Color;
	/** How much it breathes. */
	pulse: number;
	pace: number;
};

const still = { drawn: 0, orbit: 0, color: GREY, pulse: 0 };
const skins: Record<TrailLook, Skin> = {
	todo: { ...still, size: 0.9, solid: 0, strength: 0.4, pace: 0.6 },
	planning: {
		...still,
		size: 1.12,
		solid: 0,
		color: BLUE,
		strength: 0.75,
		drawn: 1,
		pace: 1.2,
	},
	working: {
		...still,
		size: 1.12,
		solid: 1,
		color: BLUE,
		strength: 0.85,
		orbit: 1,
		pace: 4,
	},
	waiting: {
		...still,
		size: 1.12,
		solid: 0.8,
		color: YELLOW,
		strength: 0.75,
		pulse: 1,
		pace: 0,
	},
	"needs-you": {
		...still,
		size: 1.12,
		solid: 1,
		strength: 0.95,
		color: AMBER,
		pulse: 1,
		pace: 0,
	},
	paused: { ...still, size: 1, solid: 0.55, strength: 0.5, pace: 0 },
	done: {
		...still,
		size: 0.95,
		solid: 1,
		color: GREEN,
		strength: 0.52,
		pace: 0.6,
	},
};

export type TrailCube = Skin & {
	look: TrailLook;
	x: number;
	y: number;
	tilt: number;
	/** Its words, which the path goes around. */
	label: TrailSpot["label"];
	/** How far it swayed. */
	turn: number;
	/** How much of the path to it is lit. */
	path: number;
	/** The pointer is on it, so it and its paths stand out. */
	glow: number;
};

const born = (
	look: TrailLook,
	{ x, y, tilt, label }: TrailSpot,
	index: number,
) => ({
	...skins[look],
	strength: 0,
	look,
	x,
	y,
	tilt,
	label,
	turn: random(index + 60),
	path: 0,
	glow: 0,
});

const isBehind = (look: TrailLook) => look !== "todo";

/** One moment later: every cube is a bit closer to where it belongs and to what it looks like. */
export function moveTrail(
	cubes: TrailCube[],
	steps: { look: TrailLook; spot: TrailSpot }[],
	seconds: number,
	/** The one under the pointer. */
	pointed: number | null = null,
): TrailCube[] {
	const near = 1 - Math.exp(-seconds * 6);
	const soon = 1 - Math.exp(-seconds * 14);
	const toward = (from: number, to: number) => from + (to - from) * near;
	return steps.map(({ look, spot }, index) => {
		const cube = cubes[index] ?? born(look, spot, index);
		const skin = skins[look];
		return {
			look,
			x: toward(cube.x, spot.x),
			y: toward(cube.y, spot.y),
			tilt: toward(cube.tilt, spot.tilt),
			label: spot.label,
			size: toward(cube.size, skin.size),
			solid: toward(cube.solid, skin.solid),
			strength: toward(cube.strength, skin.strength),
			drawn: toward(cube.drawn, skin.drawn),
			orbit: toward(cube.orbit, skin.orbit),
			color: [0, 1, 2].map((part) =>
				toward(cube.color[part] ?? 0, skin.color[part] ?? 0),
			) as unknown as Color,
			pulse: toward(cube.pulse, skin.pulse),
			pace: toward(cube.pace, skin.pace),
			turn: cube.turn + (seconds * cube.pace) / 24,
			path: toward(cube.path, isBehind(look) ? 1 : 0),
			glow: cube.glow + ((index === pointed ? 1 : 0) - cube.glow) * soon,
		};
	});
}

const LAVENDER: Color = [214, 210, 232];

/** Paints the whole trail into an empty picture of `w` × `h` cells. `quiet` is where the text is, in cells. */
export function paintTrail(
	data: Uint8ClampedArray,
	w: number,
	h: number,
	time: number,
	cubes: TrailCube[],
	quiet: { from: number; to: number },
	/** Which shape comes first. */
	from = 0,
) {
	data.fill(0);
	const set = (x: number, y: number, alpha: number, color = LAVENDER) => {
		if (x < 0 || y < 0 || x >= w || y >= h) return;
		const at = (y * w + x) * 4;
		if (alpha <= (data[at + 3] ?? 0)) return;
		for (let part = 0; part < 3; part++) data[at + part] = color[part] ?? 0;
		data[at + 3] = alpha;
	};
	/** The path nearly fades as it goes behind the text, but never gets lost. */
	const shown = (x: number, glow: number) => {
		const inside = Math.min(x - quiet.from, quiet.to - x);
		return inside <= 0 ? 1 : Math.max(0.2 + glow * 0.35, 1 - inside / 36);
	};

	const isOnWords = (x: number, y: number) =>
		cubes.some(
			({ label: { left, top, width } }) =>
				x > left - 6 && x < left + width + 6 && y > top - 5 && y < top + TALL,
		);

	for (let index = 1; index < cubes.length; index++) {
		const last = cubes[index - 1] as TrailCube;
		const to = cubes[index] as TrailCube;
		const [x0, y0] = [last.x / TRAIL_CELL, last.y / TRAIL_CELL];
		const [x1, y1] = [to.x / TRAIL_CELL, to.y / TRAIL_CELL];
		const length = Math.hypot(x1 - x0, y1 - y0);
		const dots = Math.max(2, Math.round(length / 4.5));
		// It wanders a little, and each one in its own way.
		const wander = (random(index + last.label.width + 3) - 0.5) * 2;
		const bend = Math.min(26, length * 0.16) * (wander + Math.sign(wander));
		const both = Math.min(last.strength / 0.5, to.strength / 0.5, 1);
		const glow = Math.max(last.glow, to.glow);
		const isMoving = to.look === "working" || to.look === "planning";
		for (let dot = 0; dot <= dots; dot++) {
			const along = dot / dots;
			const aside =
				(Math.sin(along * Math.PI) + 0.55 * Math.sin(along * Math.PI * 2)) *
				bend *
				0.5;
			const x = x0 + (x1 - x0) * along - ((y1 - y0) / length) * aside;
			const y = y0 + (y1 - y0) * along + ((x1 - x0) / length) * aside;
			const gap = Math.min(along, 1 - along) * length;
			if (gap < 11 || isOnWords(x * TRAIL_CELL, y * TRAIL_CELL)) continue;
			const isLit = along <= to.path + 0.001;
			if (!isLit && dot % 2 === 1) continue;
			const run = isMoving ? (((time * 0.55 - along) % 1) + 1) % 1 : 1;
			const light =
				(isLit ? 72 + 130 * Math.max(0, 1 - run * 6) : 46) + glow * 110;
			set(
				Math.round(x),
				Math.round(y),
				light *
					Math.max(both, glow) *
					shown(x, glow) *
					Math.min(1, (gap - 10) / 5),
			);
		}
	}

	for (const [index, cube] of cubes.entries()) {
		const half = (SIZE * cube.size) / TRAIL_CELL;
		const lean = (cube.tilt * Math.PI) / 180;
		const [cos, sin] = [Math.cos(lean * 1.8), Math.sin(lean * 1.8)];
		const strength = cube.strength + (1 - cube.strength) * cube.glow * 0.7;
		const breath = 1 - cube.pulse * (0.17 + 0.17 * Math.sin(time * 2.4));
		const cx = cube.x / TRAIL_CELL;
		const cy =
			cube.y / TRAIL_CELL +
			Math.sin((time / 9 + random(index + 80)) * 2 * Math.PI) * half * 0.16;
		const sway = (Math.sin(cube.turn * 2 * Math.PI) * Math.PI) / 15;
		const sides = sidesOfBlock(index + from, half, Math.PI / 4 + sway);
		const reach = Math.ceil(half * 1.9);
		// It's drawn up to here, and then once more from the bottom.
		const pen = ((time * 0.42 + index * 0.3) % 1) * 1.35;
		for (let row = Math.floor(cy - reach); row <= cy + reach; row++) {
			for (
				let column = Math.floor(cx - reach);
				column <= cx + reach;
				column++
			) {
				const right = column + 0.5 - cx;
				const down = row + 0.5 - cy;
				const x = right * cos + down * sin;
				const y = down * cos - right * sin;
				let inside = 0;
				const side = sides.find(({ corners }) => {
					inside = insideOf(corners, x, y);
					return inside > 0;
				});
				if (!side) continue;
				const height = (reach - y) / (reach * 2);
				const isDrawn = height < pen;
				const isPen = Math.abs(height - pen) < 0.07;
				const body = Math.max(
					cube.solid,
					cube.drawn * (isPen ? 1.6 : isDrawn ? 0.62 : 0),
				);
				const isOutline = inside < 1.02;
				if (
					isLitFine(
						Math.max(side.light, 0.3) * body * (1 + cube.orbit * 0.28),
						column,
						row,
					)
				) {
					set(
						column,
						row,
						(isPen && cube.drawn > 0.5 ? 235 : 205) * strength * breath,
						cube.color,
					);
				} else if (isOutline) {
					set(
						column,
						row,
						128 * strength * breath * (1 - cube.solid),
						cube.color,
					);
				}
			}
		}
		if (cube.orbit < 0.05) continue;
		const wide = half * 2.15;
		const plot = (angle: number, alpha: number) => {
			const down = Math.sin(angle);
			const x = Math.round(cx + Math.cos(angle) * wide);
			const y = Math.round(cy + down * wide * 0.36 + Math.cos(angle) * 1.6);
			if (x < 0 || y < 0 || x >= w || y >= h) return;
			// Behind the cube it can't be seen.
			if (down < 0 && (data[(y * w + x) * 4 + 3] ?? 0) > 0) return;
			set(x, y, alpha * cube.orbit, cube.color);
		};
		const round = 26;
		for (let dot = 0; dot < round; dot++) {
			if (dot % 2 === 0) plot((dot / round) * Math.PI * 2, 40);
		}
		const head = time * 2.3;
		for (let tail = 0; tail < 11; tail++) {
			plot(head - tail * 0.16, 225 * (1 - tail / 11) ** 1.4);
		}
	}
}
