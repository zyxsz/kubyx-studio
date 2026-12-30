// Draws what the Luau side sends: one absolutely placed element for each Roblox object, inside its parent's. How exactly
// Roblox does each of these things was measured in Studio, see docs/adr/0013.
import {
	cssFont,
	type Font,
	fontOf,
	type Line,
	lay,
	runFont,
	widthOf,
} from "./text";

type Stop<Value> = [at: number, value: Value];
type Gradient = {
	c: Stop<string>[];
	a: Stop<number>[];
	r: number;
	o: [number, number];
	k: "Linear" | "Radial" | "Elliptical" | "Conical";
	s: number;
	m: string;
};
type Stroke = {
	w: number;
	c: string;
	a: number;
	/** How corners meet: Round, Miter or Bevel. */
	j: string;
	p: "Outer" | "Inner" | "Center";
	o: number;
	g?: Gradient;
};
type Shadow = {
	m: "Shape" | "Text";
	x: number;
	y: number;
	b: number;
	s: number;
	c: string;
	a: number;
	i?: boolean;
};
type Text = {
	t: string;
	f: string;
	s: number;
	c: string;
	a: number;
	x: string;
	y: string;
	w: boolean;
	lh: number;
	r: boolean;
	tr: string;
	p: [number, number, number, number];
	m: number;
	st: Stroke[];
};
type Image = {
	id: string;
	c: string;
	a: number;
	f: string;
	o: [number, number];
	z: [number, number];
	sc: [number, number, number, number];
	ss: number;
	t: [[number, number], [number, number]];
	px: boolean;
};
type Bar = {
	t: number;
	c: string;
	a: number;
	x: number;
	y: number;
	w: number;
	h: number;
};
/** What an object looks like. Where it is comes on its own, because that changes far more often. */
type Look = {
	bg?: [string, number];
	bd?: [number, string];
	rad?: [number, number][];
	st?: Stroke[];
	sh?: Shadow[];
	g?: Gradient;
	clip?: 1;
	img?: Image;
	tx?: Text;
	/** Only a CanvasGroup has these. They count for everything in it. */
	grp?: number;
	grc?: string;
	bar?: Bar;
	vp?: 1;
};
type Change = {
	i: number;
	p?: number;
	/** Its place among its siblings: the later one lies on top when both have the same ZIndex. */
	s?: number;
	x?: number;
	y?: number;
	w?: number;
	h?: number;
	z?: number;
	r?: number;
	v?: boolean;
	l?: Look;
};
export type Diff = { g: number[]; n: Change[] };

/** A text as it was laid out, to paint its letters anywhere. */
type Words = {
	text: Text;
	font: Font;
	stroke?: Stroke;
	lines: Line[];
	lefts: number[];
	top: number;
	/** Its letters are always painted, because a browser can't draw their outline. */
	isPainted: boolean;
	/** It has something only the browser draws, such as a gradient or a line under it. */
	isFancy: boolean;
	/** What it was laid out for. */
	look: Look;
	size: string;
};
/** What's on a canvas, in the monitor's pixels, so it can be moved and stretched without painting it again. */
type Carried = {
	/** Whatever else it shows has to be painted. */
	what: string;
	/** How large the picture or the letters are. */
	w: number;
	h: number;
	/** The canvas around that. */
	width: number;
	height: number;
	/** From the canvas's corner to where it begins. */
	x: number;
	y: number;
};
/** When it began to move, moved last, and was shown last. */
type Times = {
	since: number;
	movedAt: number;
	seenAt: number;
	/** It changes its size, so rounding its edges would change its shape. */
	isGrowing?: boolean;
};
/** In the monitor's pixels: where its first letter belongs, and how far from there it's shown. */
type Glide = Times & {
	x: number;
	y: number;
	offX: number;
	offY: number;
};

/** The four edges of a box that moves, in the monitor's pixels: where they belong, and how far from there they're shown. */
type Loose = Times & {
	/** Its size when it began. */
	first: [number, number];
	edges: number[];
	offs: number[];
};

type Layer = "box" | "img" | "tx" | "rings" | "bar" | "vp";
export type Node = {
	id: number;
	el: HTMLDivElement;
	/** As the layout has it, in parts of a pixel, inside its parent. */
	own: { x: number; y: number; w: number; h: number };
	/** The same on the screen. */
	at: { x: number; y: number };
	/** Where and how large it's drawn, see `#fit`. */
	x: number;
	y: number;
	w: number;
	h: number;
	/** Where the layout had it when it last lay on whole pixels, and where that put it. */
	rest?: { at: Node["at"]; own: Node["own"]; drawn: Node["own"] };
	/** How far its box is from there, to lie on the monitor's pixels. What's in it doesn't go along. */
	off?: { x: number; y: number };
	/** How often it moved by less than a pixel or two without being free to. */
	steps: number;
	words?: Words;
	/** Its letters, while the browser doesn't draw them. */
	letters?: CanvasRenderingContext2D;
	/** In the monitor's pixels: where its letters belong, and where they stand. */
	stood?: { x: number; y: number; restX: number; restY: number };
	glide?: Glide;
	loose?: Loose;
	/** Its own rotation, exactly as the game set it. */
	turn: number;
	/** It, or something around it, is turned at all, so it can stand between two pixels. */
	isFree: boolean;
	/** It was free before. Then it stays where it glided to, or rounding would take back up to half of a small move. */
	hasGlided?: boolean;
	/** It's turned so far that it no longer lies on the screen's pixels. */
	isTurned: boolean;
	z?: number;
	v?: boolean;
	up?: Node | null;
	kids: Set<Node>;
	look?: Look;
	layers: Partial<Record<Layer, HTMLDivElement>>;
	/** What's painted on its canvas right now. */
	painted?: string;
	pen?: CanvasRenderingContext2D;
	/** The picture and the letters as they were painted last. */
	picture?: Carried;
	lettering?: Carried;
	/** Exactly which letters are on their canvas, and where. */
	lettered?: string;
	/** It moves so fast that nobody sees whether its edges are exact. */
	isFast?: boolean;
	/** When something of it was last moved instead of painted. */
	carriedAt?: number;
	/** What its style says already. Writing the same again costs time, too. */
	placed: Styles;
	/** The same of the box it has while it moves. */
	boxed: Styles;
	movedAt?: number;
	/** Whether its canvases are the exact kind, see `canvasOf`. */
	fine: { pen?: boolean; letters?: boolean };
	/** Its text changed while its letters are painted, so the browser's own come once it lands. */
	isUnwritten?: boolean;
};
type Styled =
	| "left"
	| "top"
	| "width"
	| "height"
	| "transform"
	| "borderRadius"
	| "background"
	| "boxShadow"
	| "opacity"
	| "maskImage"
	| "filter"
	| "overflow";
type Styles = Partial<Record<Styled, string>>;

function put(
	style: CSSStyleDeclaration,
	known: Styles,
	name: Styled,
	value: string,
) {
	if ((known[name] ?? "") === value) return;
	known[name] = value;
	style[name] = value;
}

const px = (value: number) => `${Math.round(value * 1000) / 1000}px`;

// Pictures

type Picture = {
	url: string;
	/** The original's size. */
	w: number;
	h: number;
	/** The file's, which can be smaller. */
	nw: number;
	nh: number;
	/** It's a shape, so filling it gives it its color. */
	isWhite: boolean;
	bitmap: ImageBitmap;
	tints: Map<string, string>;
	/** Nobody knows how large the original is. */
	isGuessed: boolean;
};

const pictures = new Map<string, Picture | null>();
const waiting = new Map<string, Promise<Picture | null>>();
let base = "";

/** Where pictures come from. Another address forgets the ones that couldn't be loaded. */
export function setPictures(next: string) {
	// Files of the Project change while somebody draws them.
	for (const id of [...pictures.keys()].filter(isFile)) {
		pictures.delete(id);
		waiting.delete(id);
	}
	if (base === next) return;
	base = next;
	for (const [id, known] of pictures) {
		if (known) continue;
		pictures.delete(id);
		waiting.delete(id);
	}
}

/** Art that isn't uploaded yet, by its path in the Project. */
const isFile = (content: string) =>
	/\.(png|jpe?g|webp)$/i.test(content) && !/^[a-z]+:/i.test(content);
const idOf = (content: string) =>
	isFile(content)
		? content.replaceAll("\\", "/").replace(/^(\.?\/)+/, "")
		: (/(\d{5,})/.exec(content)?.[1] ?? "");

/**
 * The graphics card paints fast, but smooths a picture's edges a little differently than was compared with Studio. So it only
 * paints what moves, and what stands still is painted without it, which is `isFine`.
 */
function canvasOf(width: number, height: number, isFine = true) {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const pen = canvas.getContext("2d", { willReadFrequently: isFine });
	if (!pen) throw new Error("There's no canvas to paint on.");
	return { canvas, pen };
}

async function load(id: string): Promise<Picture | null> {
	const answer = await fetch(
		isFile(id)
			? `${base}image?path=${encodeURIComponent(id)}`
			: `${base}picture/${id}`,
	).catch(() => null);
	if (!answer?.ok) return null;
	const blob = await answer.blob();
	const bitmap = await createImageBitmap(blob);
	const [w = bitmap.width, h = bitmap.height] = (
		answer.headers.get("x-size") ?? `${bitmap.width}x${bitmap.height}`
	)
		.split("x")
		.map(Number);
	const { pen } = canvasOf(24, 24);
	pen.drawImage(bitmap, 0, 0, 24, 24);
	const { data } = pen.getImageData(0, 0, 24, 24);
	let isWhite = true;
	for (let i = 0; i < data.length && isWhite; i += 4) {
		const [r = 0, g = 0, b = 0, a = 0] = data.subarray(i, i + 4);
		if (a > 40 && Math.min(r, g, b) < 246) isWhite = false;
	}
	return {
		url: URL.createObjectURL(blob),
		w,
		h,
		nw: bitmap.width,
		nh: bitmap.height,
		isWhite,
		bitmap,
		tints: new Map(),
		isGuessed: answer.headers.has("x-guessed"),
	};
}

export function picture(content: string): Promise<Picture | null> {
	const id = idOf(content);
	if (!id) return Promise.resolve(null);
	const known = waiting.get(id);
	if (known) return known;
	const loading = load(id)
		.catch(() => null)
		.then((found) => {
			pictures.set(id, found);
			return found;
		});
	waiting.set(id, loading);
	return loading;
}

/** Pictures that are on their way. */
export const isLoadingPictures = () => waiting.size > pictures.size;

/** Pictures on screen that nobody could load, as the Design names them. */
export const lostPictures = ({ nodes }: Painter) => [
	...new Set(
		[...nodes.values()].flatMap(({ look }) => {
			const content = look?.img?.id;
			// Roblox's own textures are never here.
			if (!content || content.startsWith("rbxasset://")) return [];
			const id = idOf(content);
			return !id || pictures.get(id) === null ? [content] : [];
		}),
	),
];

/** Pictures whose size is a guess, and where that shows: cut from a sheet, or stretched from the middle. */
export const guessedPictures = ({ nodes }: Painter) => [
	...new Set(
		[...nodes.values()].flatMap(({ look }) => {
			const image = look?.img;
			if (!image || (image.f !== "Slice" && !image.z[0])) return [];
			const id = idOf(image.id);
			return pictures.get(id)?.isGuessed ? [id] : [];
		}),
	),
];

/** Gives what's on the canvas a color, as Roblox does: white becomes it, black stays. */
function tint(
	pen: CanvasRenderingContext2D,
	original: CanvasImageSource,
	color: string,
) {
	const { width, height } = pen.canvas;
	pen.globalCompositeOperation = "multiply";
	pen.fillStyle = `rgb(${color})`;
	pen.fillRect(0, 0, width, height);
	pen.globalCompositeOperation = "destination-in";
	pen.drawImage(original, 0, 0);
}

const WHITE = "255,255,255";

/** A gradient's colors over what's on the canvas. Its transparency is a mask, see `#image`. */
function shade(
	pen: CanvasRenderingContext2D,
	{ c, r, o, s }: Gradient,
	box: { left: number; top: number; width: number; height: number },
	isFine: boolean,
) {
	const { width, height } = pen.canvas;
	const under = canvasOf(width, height, isFine);
	under.pen.drawImage(pen.canvas, 0, 0);
	const angle = (r * Math.PI) / 180;
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	const half =
		((Math.abs(box.width * cos) + Math.abs(box.height * sin)) / 2) * s;
	const x = box.left + box.width * (0.5 + o[0]);
	const y = box.top + box.height * (0.5 + o[1]);
	const colors = pen.createLinearGradient(
		x - cos * half,
		y - sin * half,
		x + cos * half,
		y + sin * half,
	);
	for (const [at, color] of mixed(c)) colors.addColorStop(at, `rgb(${color})`);
	pen.globalCompositeOperation = "multiply";
	pen.fillStyle = colors;
	pen.fillRect(0, 0, width, height);
	pen.globalCompositeOperation = "destination-in";
	pen.drawImage(under.canvas, 0, 0);
	pen.globalCompositeOperation = "source-over";
}
/** Only what isn't white changes a picture. */
const isColored = (gradient: Gradient | undefined): gradient is Gradient =>
	gradient !== undefined && gradient.c.some(([, color]) => color !== WHITE);

function tinted(from: Picture, color: string) {
	if (color === WHITE) return from.url;
	let url = from.tints.get(color);
	if (!url) {
		const { canvas, pen } = canvasOf(from.nw, from.nh);
		pen.drawImage(from.bitmap, 0, 0);
		tint(pen, from.bitmap, color);
		url = canvas.toDataURL();
		from.tints.set(color, url);
	}
	return url;
}

// Gradients

/** The two stops around a moment, and how far it is between them. */
function between<Value>(
	stops: Stop<Value>[],
	at: number,
): [Value, Value, number] {
	let index = 0;
	while (index < stops.length - 2 && (stops[index + 1]?.[0] ?? 2) <= at) {
		index++;
	}
	const [from, first] = stops[index] as Stop<Value>;
	const [to, second] = stops[index + 1] ?? [from, first];
	const share =
		to > from ? Math.min(1, Math.max(0, (at - from) / (to - from))) : 0;
	return [first, second, share];
}

const rgbOf = (color: string) => color.split(",").map(Number);

/** How many colors stand for the way from one to the next. */
const BETWEEN = 12;

/**
 * Roblox doesn't mix two colors evenly, as a browser does. It mixes their squares, so the middle is brighter. A few colors on
 * the way make up for that. Measured in Studio.
 */
function mixed(stops: Stop<string>[]): Stop<number[]>[] {
	return stops.flatMap(([at, color], index): Stop<number[]>[] => {
		const from = rgbOf(color);
		const next = stops[index + 1];
		if (!next || next[1] === color || next[0] - at < 0.01) return [[at, from]];
		const to = rgbOf(next[1]);
		return Array.from({ length: BETWEEN }, (_, step) => {
			const share = step / BETWEEN;
			return [
				at + (next[0] - at) * share,
				from.map((value, channel) =>
					Math.sqrt(
						value ** 2 * (1 - share) + (to[channel] ?? value) ** 2 * share,
					),
				),
			];
		});
	});
}

function gradientCss(
	{ c, a, r, o, k, s, m }: Gradient,
	/** Multiplied with the gradient, or null for its transparency alone. */
	color: string | null,
	w: number,
	h: number,
	/** Of what has the gradient. Both count, one on top of the other. */
	strength = 1,
) {
	const colors = mixed(c);
	const times = rgbOf(color ?? WHITE).map((value) => value / 255);
	const moments = [...new Set([...colors, ...a].map(([at]) => at))].sort(
		(one, other) => one - other,
	);
	const angle = (r * Math.PI) / 180;
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	const length = Math.abs(w * cos) + Math.abs(h * sin) || 1;
	const shift = k === "Linear" ? (o[0] * w * cos + o[1] * h * sin) / length : 0;
	const stops = moments
		.map((at) => {
			const [from, to, share] = between(colors, at);
			const rgb = from.map((value, index) =>
				Math.round(
					(value + ((to[index] ?? value) - value) * share) *
						(times[index] ?? 1),
				),
			);
			const [thin, thick, part] = between(a, at);
			const alpha = (thin + (thick - thin) * part) * strength;
			const place = k === "Linear" ? 0.5 + (at - 0.5) * s + shift : at * s;
			return `rgba(${color === null ? "0,0,0" : rgb},${alpha}) ${k === "Conical" ? `${place * 360}deg` : `${place * 100}%`}`;
		})
		.join(",");
	const repeat = m === "Clamp" ? "" : "repeating-";
	const center = `${px(w * (0.5 + o[0]))} ${px(h * (0.5 + o[1]))}`;
	switch (k) {
		case "Radial":
			return `${repeat}radial-gradient(circle ${px((w + h) / 4)} at ${center}, ${stops})`;
		case "Elliptical":
			return `${repeat}radial-gradient(${px(w / 2)} ${px(h / 2)} at ${center}, ${stops})`;
		case "Conical":
			return `${repeat}conic-gradient(from ${r + 90}deg at ${center}, ${stops})`;
		default:
			return `${repeat}linear-gradient(${r + 90}deg, ${stops})`;
	}
}

/** Multiplies everything in an element with a color. CSS alone can't. */
const colorFilter = (color: string) => {
	const [r = 1, g = 1, b = 1] = rgbOf(color).map((value) => value / 255);
	return `data:image/svg+xml,${encodeURIComponent(
		`<svg xmlns="http://www.w3.org/2000/svg"><filter id="f" color-interpolation-filters="sRGB"><feColorMatrix values="${r} 0 0 0 0 0 ${g} 0 0 0 0 0 ${b} 0 0 0 0 0 1 0"/></filter></svg>`,
	)}#f`;
};

// Elements

/** A child with a negative ZIndex is still over its parent's own picture and text. */
const LIFT = 100_000;

/** Games turn things by a hundredth of a degree, so Roblox draws them between pixels. Nobody sees that turn. */
const TURNED = 0.02;

/**
 * Roblox draws what isn't turned on whole pixels: both edges go to the closest one. So something that moves slowly holds
 * still and then jumps. Turned by even 0.01, it's drawn exactly where it is. Measured in Studio at each eighth of a pixel.
 */
const snap = (value: number) => Math.floor(value + 0.5 + 1e-4);

const CSS = `
:host { all: initial; position: absolute; inset: 0; contain: strict; user-select: none; will-change: transform; }
.g, .img, .rings, .tx, .bar, .vp { position: absolute; }
.img, .rings, .bar, .vp { inset: 0; pointer-events: none; }
.box { position: absolute; left: 0; top: 0; z-index: -1; transform-origin: 0 0; pointer-events: none; }
.tx { left: 0; top: 0; paint-order: stroke fill; pointer-events: none; font-kerning: normal; }
.tx > div { position: absolute; white-space: pre; }
.bar i { position: absolute; border-radius: 9px; }
.vp { display: grid; place-items: center; color: #fff9; font: 14px sans-serif; background: repeating-linear-gradient(45deg, #fff1 0 8px, #0000 8px 16px); }
.solo .g { visibility: hidden; }
.solo .keep, .solo .keep .g { visibility: visible; }
`;

/**
 * A browser puts letters on whole pixels of the monitor, whatever moves them, so a button glides and its text hops after it.
 * Letters that move are painted here instead. More of them than this would cost more than they give.
 */
const MOST_GLIDING = 150;
/** In milliseconds without a move, until a text or a box is the browser's own again. */
const STILL = 90;
/** Whatever moves for longer than this goes on and on, such as a spinner. */
const LONG = 700;
/** How long something can hold still in between and still go on. */
const pauseOf = ({ since, movedAt, isGrowing }: Times) =>
	isGrowing ? 400 : movedAt - since > LONG ? 80 : 0;

/**
 * How far from its exact place something is shown in the next frame. It goes along exactly, and as it slows down it comes to
 * lie on whole pixels, so nothing jumps when it stops. What goes on and on only does that once it stands. It never goes
 * against the way it moves.
 */
function follow(
	from: number,
	off: number,
	exact: number,
	rest: number,
	times: Times,
	now: number,
) {
	const passed = Math.max(1, now - times.seenAt);
	const moved = exact - from;
	const speed = (Math.abs(moved) / passed) * (1000 / 60);
	const pause = pauseOf(times);
	const pull = pause
		? Number(moved === 0 && now - times.movedAt > pause)
		: Math.max(0, 1 - speed / 0.6);
	const goal = (rest - exact) * pull;
	const next = off + (goal - off) * (1 - Math.exp(-passed / 35));
	const isBack = (exact + next - (from + off)) * moved < 0;
	return isBack ? from + off - exact : next;
}

const hasStopped = (times: Times, now: number) =>
	now - times.movedAt >= pauseOf(times) + STILL;
/**
 * It rounds canvases too, each on its own, so a ring gets thick on one side because its fill went the other way. Pictures up
 * to this many of the monitor's pixels are painted again where they are in each frame. On larger ones it hardly shows.
 */
const REPAINTED = 250_000;

/** Fewer can be the end of a fast move, which nobody sees. */
const ENOUGH_STEPS = 5;
/** In pixels for one frame. Anything faster looks fluid on whole pixels too. */
const SLOW = 1.5;

function countStep(node: Node, next: Node["own"], turned: number) {
	const { own, turn, up } = node;
	if (turn !== 0 || turned !== 0 || up?.isFree || own.w === 0) return;
	const most = Math.max(
		Math.abs(next.x - own.x),
		Math.abs(next.y - own.y),
		Math.abs(next.w - own.w),
		Math.abs(next.h - own.h),
	);
	if (most > 0.001 && most <= SLOW) node.steps++;
}

/**
 * Painting takes far longer than moving what's painted. A window that opens moves everything in it, so all of it painted in
 * each frame leaves only a few frames. In one frame, no more than this is painted for the sake of exact edges.
 */
const MOST_MS = 4;
const MOST_PIXELS = 600_000;
/** What's painted can be stretched by this much until it shows. */
const STRETCHED = 1.3;
/** In milliseconds after it was moved, until it's painted where it stands. */
const RESTED = 40;

/** Where a shape is put together before it's laid between two pixels. */
const benches = new Map<boolean, CanvasRenderingContext2D>();
function benchOf(isFine: boolean) {
	const known = benches.get(isFine) ?? canvasOf(1, 1, isFine).pen;
	benches.set(isFine, known);
	return known;
}

type Draw = (
	pen: CanvasRenderingContext2D,
	left: number,
	top: number,
	width: number,
	height: number,
	isFine: boolean,
) => void;

/**
 * A canvas cuts the edges of a picture off at whole pixels, so an outline jumps by one while its shape glides. Put together
 * on whole pixels with nothing around it and laid down from there, its edges go along.
 */
const softly =
	(draw: Draw): Draw =>
	(pen, left, top, width, height, isFine) => {
		const isWhole = [left, top, width, height].every(
			(value) => Math.abs(value - Math.round(value)) < 0.02,
		);
		const [w, h] = [Math.ceil(width - 0.02), Math.ceil(height - 0.02)];
		if (isWhole || w < 1 || h < 1) {
			return draw(pen, left, top, width, height, isFine);
		}
		const bench = benchOf(isFine);
		bench.canvas.width = Math.max(bench.canvas.width, w + 2);
		bench.canvas.height = Math.max(bench.canvas.height, h + 2);
		bench.clearRect(0, 0, bench.canvas.width, bench.canvas.height);
		bench.imageSmoothingEnabled = pen.imageSmoothingEnabled;
		bench.imageSmoothingQuality = "high";
		draw(bench, 1, 1, w, h, isFine);
		const [sx, sy] = [width / w, height / h];
		pen.imageSmoothingQuality = "low";
		pen.drawImage(
			bench.canvas,
			0,
			0,
			w + 2,
			h + 2,
			left - sx,
			top - sy,
			(w + 2) * sx,
			(h + 2) * sy,
		);
	};

export class Painter {
	readonly nodes = new Map<number, Node>();
	/** Which place each element has among its siblings. */
	readonly #places = new WeakMap<globalThis.Element, number>();
	readonly #host: HTMLDivElement;
	readonly #stage: HTMLDivElement;
	/** Pixels of the monitor for one of the design's. */
	#scale = devicePixelRatio;
	#movedAt = 0;
	/** Boxes that move or change their size right now. */
	readonly #loose = new Set<Node>();
	/** Texts that move right now. */
	readonly #gliding = new Set<Node>();
	/** What was moved instead of painted, and isn't exact yet. */
	readonly #carried = new Set<Node>();
	/** What painting took in this frame. */
	#spent = { ms: 0, pixels: 0 };
	#frame = { at: 0, ms: 1000 / 60 };
	#now = 0;

	constructor(parent: HTMLElement) {
		// Apart from the page, so nothing of the app's own style reaches the game's interface.
		this.#host = document.createElement("div");
		const root = this.#host.attachShadow({ mode: "open" });
		const style = document.createElement("style");
		style.textContent = CSS;
		this.#stage = document.createElement("div");
		root.append(style, this.#stage);
		parent.replaceChildren(this.#host);
	}

	clear() {
		this.#host.remove();
		this.nodes.clear();
	}

	/** Shows only these elements and what's in them, or everything. */
	keep(ids: number[] | null) {
		for (const el of this.#stage.querySelectorAll(".keep")) {
			el.classList.remove("keep");
		}
		this.#stage.classList.toggle("solo", ids !== null);
		for (const id of ids ?? []) this.nodes.get(id)?.el.classList.add("keep");
	}

	/** Around these elements, in the window, with what sticks out of them. An empty one counts for what's in it. */
	boxOf(ids: number[]): DOMRect | null {
		const box = {
			l: Number.POSITIVE_INFINITY,
			t: Number.POSITIVE_INFINITY,
			r: Number.NEGATIVE_INFINITY,
			b: Number.NEGATIVE_INFINITY,
		};
		const add = (el: globalThis.Element, deep: number) => {
			const { width, height, left, top, right, bottom } =
				el.getBoundingClientRect();
			if (width > 1 && height > 1) {
				box.l = Math.min(box.l, left);
				box.t = Math.min(box.t, top);
				box.r = Math.max(box.r, right);
				box.b = Math.max(box.b, bottom);
			} else if (deep > 0)
				for (const child of el.children) add(child, deep - 1);
		};
		for (const id of ids) {
			const node = this.nodes.get(id);
			if (!node) continue;
			add(node.el, 4);
			const own = node.el.getBoundingClientRect();
			for (const child of node.el.querySelectorAll(":scope > .g")) {
				const { width, height } = child.getBoundingClientRect();
				// A layer over the whole screen isn't what anyone means.
				if (width < own.width * 4 && height < own.height * 4) add(child, 0);
			}
		}
		return box.r > box.l
			? new DOMRect(box.l, box.t, box.r - box.l, box.b - box.t)
			: null;
	}

	#node(id: number): Node {
		let node = this.nodes.get(id);
		if (!node) {
			const el = document.createElement("div");
			el.className = "g";
			node = {
				id,
				el,
				own: { x: 0, y: 0, w: 0, h: 0 },
				at: { x: 0, y: 0 },
				x: 0,
				y: 0,
				w: 0,
				h: 0,
				steps: 0,
				turn: 0,
				isFree: false,
				isTurned: false,
				kids: new Set(),
				layers: {},
				placed: {},
				boxed: {},
				fine: {},
			};
			this.nodes.set(id, node);
		}
		return node;
	}

	apply({ g: gone, n: changes }: Diff) {
		const now = performance.now();
		this.#now = now;
		this.#frame = {
			at: now,
			ms: Math.min(100, Math.max(1, now - this.#frame.at)),
		};
		for (const id of gone) {
			const node = this.nodes.get(id);
			node?.el.remove();
			node?.up?.kids.delete(node);
			if (node) {
				this.#gliding.delete(node);
				this.#loose.delete(node);
				this.#carried.delete(node);
			}
			this.nodes.delete(id);
		}
		for (const change of changes) {
			const node = this.#node(change.i);
			if (change.p !== undefined) this.#place(node, change);
			if (change.l) {
				node.look = change.l;
				this.#paint(node);
			}
		}
	}

	#place(
		node: Node,
		{ p, s = 0, x = 0, y = 0, w = 0, h = 0, z = 0, r = 0, v, l }: Change,
	) {
		const { style } = node.el;
		const up = p ? this.#node(p) : null;
		if (node.up !== up) {
			node.up?.kids.delete(node);
			up?.kids.add(node);
			node.up = up;
		}
		const parent = up?.el ?? this.#stage;
		this.#movedAt = performance.now();
		if (node.el.parentNode !== parent || this.#places.get(node.el) !== s) {
			this.#places.set(node.el, s);
			// Before the first one that came later. Most arrive in order, so it looks from the end.
			let later: globalThis.Element | null = null;
			let one = parent.lastElementChild;
			while (one && (one === node.el || (this.#places.get(one) ?? -1) > s)) {
				if (one !== node.el) later = one;
				one = one.previousElementSibling;
			}
			parent.insertBefore(node.el, later);
		}
		if (node.z !== z) style.zIndex = String(LIFT + z);
		if (node.v !== v) style.display = v ? "" : "none";
		if (node.look || node.kids.size > 0) countStep(node, { x, y, w, h }, r);
		Object.assign(node, { own: { x, y, w, h }, turn: r, z, v });
		this.#fit(node, l !== undefined);
	}

	/** Puts an element, and everything in it, where Roblox would draw it. */
	#fit(node: Node, isPaintedAnyway = false) {
		const { own, up, turn, w, h, isFree } = node;
		const { style } = node.el;
		node.isFree = turn !== 0 || Boolean(up?.isFree);
		const isTurned = Math.abs(turn) >= TURNED;
		node.isTurned = isTurned || Boolean(up?.isTurned);
		const at = {
			x: (up?.at.x ?? 0) + own.x,
			y: (up?.at.y ?? 0) + own.y,
		};
		node.hasGlided ||= node.isFree;
		const drawn = node.hasGlided
			? this.#between(node, at)
			: {
					x: snap(at.x),
					y: snap(at.y),
					// Nothing stays nothing.
					w: own.w && snap(at.x + own.w) - snap(at.x),
					h: own.h && snap(at.y + own.h) - snap(at.y),
				};
		if (!node.hasGlided) node.rest = { at, own, drawn };
		const place = (axis: "x" | "y", length: "w" | "h") =>
			this.#along(node, drawn, axis, length);
		const across = place("x", "w");
		const down = place("y", "h");
		put(style, node.placed, "left", px(across.start));
		put(style, node.placed, "top", px(down.start));
		const transform = [
			(across.rest > 1e-4 || down.rest > 1e-4) &&
				`translate(${px(across.rest)},${px(down.rest)})`,
			isTurned && `rotate(${turn}deg)`,
		]
			.filter(Boolean)
			.join(" ");
		put(style, node.placed, "transform", transform);
		put(style, node.placed, "width", px(across.length));
		put(style, node.placed, "height", px(down.length));
		node.off = { x: across.off, y: down.off };
		const isResized = drawn.w !== w || drawn.h !== h;
		const isMoved =
			at.x !== node.at.x ||
			at.y !== node.at.y ||
			drawn.x !== node.x ||
			drawn.y !== node.y;
		const isFreed = node.isFree !== isFree;
		const step = Math.max(
			Math.abs(at.x - node.at.x),
			Math.abs(at.y - node.at.y),
			Math.abs(drawn.w - w),
			Math.abs(drawn.h - h),
		);
		if (step > 0) node.movedAt = this.#now;
		node.isFast =
			w > 0 && (step * this.#scale * (1000 / 60)) / this.#frame.ms > SLOW;
		// What only just came has no size yet, and doesn't move.
		if (isMoved && w > 0) this.#glide(node);
		const isLoosened =
			(isMoved || isResized) && w > 0 && drawn.w > 0 && this.#loosen(node);
		Object.assign(node, { at, ...drawn });
		if (node.words && !node.glide) this.#pin(node, node.words);
		const isRepainted =
			isMoved &&
			node.isFree &&
			node.look?.img !== undefined &&
			node.w * node.h * this.#scale ** 2 <= REPAINTED;
		if (!isPaintedAnyway) {
			if (isResized || isFreed || isLoosened) this.#paint(node);
			// Only its picture depends on where it is.
			else if (isRepainted && node.look) this.#picture(node, node.look);
		}
		if (isMoved || isFreed) for (const kid of node.kids) this.#fit(kid);
	}

	/**
	 * Something that glides is drawn exactly where it is, but only in what really changes. A button that sinks keeps the sides
	 * it had on whole pixels, or its outline sticks out beside the parts that stand still.
	 */
	#between({ own, rest, isTurned }: Node, at: Node["at"]): Node["own"] {
		if (!rest || isTurned) return { ...at, w: own.w, h: own.h };
		const { drawn } = rest;
		const isSame = (one: number, other: number) => Math.abs(one - other) < 0.01;
		const isWide = isSame(own.w, rest.own.w);
		const isTall = isSame(own.h, rest.own.h);
		return {
			x: isWide && isSame(at.x, rest.at.x) ? drawn.x : at.x,
			y: isTall && isSame(at.y, rest.at.y) ? drawn.y : at.y,
			w: isWide ? drawn.w : own.w,
			h: isTall ? drawn.h : own.h,
		};
	}

	/**
	 * One direction of where an element goes: up to a whole pixel of the monitor, and the rest. A browser puts whatever has a
	 * transform on such a pixel first, so each piece of a button would be off by a different bit without that.
	 */
	#along(
		{ isFree, rest, look, up }: Node,
		drawn: Node["own"],
		axis: "x" | "y",
		length: "w" | "h",
	) {
		const at = drawn[axis];
		const size = drawn[length];
		const from = (up?.[axis] ?? 0) + (up?.off?.[axis] ?? 0);
		if (!isFree) return { start: at - from, rest: 0, length: size, off: 0 };
		const k = this.#scale;
		// In something that has a transform itself, pixels are counted from there.
		const zero = up?.isFree ? from : 0;
		const isStill =
			!look?.img && rest?.drawn[axis] === at && rest.drawn[length] === size;
		if (isStill) {
			// It moves the other way only, so its edges stay on the pixels where a browser puts them at rest.
			const [first, last] = [
				Math.round(at * k) / k,
				Math.round((at + size) * k) / k,
			];
			const start = Math.floor((first - zero) * k + 1e-3) / k + zero;
			return {
				start: start - from,
				rest: first - start,
				length: last - first,
				off: first - at,
			};
		}
		const start = Math.floor((at - zero) * k + 1e-3) / k + zero;
		return { start: start - from, rest: at - start, length: size, off: 0 };
	}

	/** In the monitor's pixels: where the first line's letters begin and stand, and where they do once it's still. */
	#lettersOf(node: Node, { text, font, lefts, top, isPainted }: Words) {
		const k = this.#scale;
		const [startX, startY] = this.#startOf(node) ?? [0, 0];
		// The line's baseline, where the browser would put it: whole pixels above and below it.
		const zoom = isPainted ? 1 : k;
		const size = ((text.s + 1) / font.ratio) * zoom;
		const above = Math.round((font.up ?? 0) * size);
		const below = Math.round((font.down ?? 0) * size);
		const base = above + Math.floor((text.s * zoom - above - below) / 2);
		const x = (startX + Math.min(...lefts)) * k;
		const y = (startY + top) * k + (isPainted ? base * k : base);
		if (node.isTurned) return { x, y, restX: x, restY: y };
		return { x, y, restX: isPainted ? Math.round(x) : x, restY: Math.round(y) };
	}

	/** The same as long as it doesn't move, or one that belongs halfway would stand here now and there later. */
	#standing(node: Node, words: Words) {
		const now = this.#lettersOf(node, words);
		const { stood } = node;
		const isSame =
			stood &&
			Math.abs(stood.x - now.x) < 0.1 &&
			Math.abs(stood.y - now.y) < 0.1;
		if (!isSame) node.stood = now;
		return isSame ? stood : now;
	}

	/** The browser's own letters stand on the pixel that was chosen, and not on the one it would round to. */
	#pin(node: Node, words: Words) {
		const { tx } = node.layers;
		if (!tx) return;
		const { y, restY } = node.isTurned
			? { y: 0, restY: 0 }
			: this.#standing(node, words);
		const { x: offX, y: offY } = node.off ?? { x: 0, y: 0 };
		tx.style.left = px(-offX);
		tx.style.top = px((restY - y) / this.#scale - offY);
	}

	/** From here on its letters are painted, starting where they stand. */
	#glide(node: Node) {
		const { words, isFree, isTurned, look, glide } = node;
		if (glide || !words || words.isFancy || !look?.tx) return;
		if (!isFree || isTurned || this.#gliding.size >= MOST_GLIDING) return;
		const { x, y, restX, restY } = this.#standing(node, words);
		const now = performance.now();
		node.glide = {
			x,
			y,
			offX: restX - x,
			offY: restY - y,
			since: now,
			movedAt: now,
			seenAt: now,
		};
		this.#gliding.add(node);
		if (node.layers.tx) node.layers.tx.style.visibility = "hidden";
	}

	/** One frame of a text that moves. */
	#slide(node: Node, now: number) {
		const { glide, words } = node;
		if (!glide || !words || words.isFancy || node.isTurned) {
			return this.#land(node);
		}
		const to = this.#lettersOf(node, words);
		const offX = follow(glide.x, glide.offX, to.x, to.restX, glide, now);
		const offY = follow(glide.y, glide.offY, to.y, to.restY, glide, now);
		const isMoved =
			Math.abs(to.x - glide.x) > 1e-3 || Math.abs(to.y - glide.y) > 1e-3;
		node.glide = {
			x: to.x,
			y: to.y,
			offX,
			offY,
			since: glide.since,
			movedAt: isMoved ? now : glide.movedAt,
			seenAt: now,
		};
		if (hasStopped(node.glide, now)) return this.#land(node);
		this.#letters(node, words, to.x + offX, to.y + offY);
	}

	/** It's still, so the browser draws it again. */
	#land(node: Node) {
		this.#gliding.delete(node);
		node.glide = undefined;
		node.stood = undefined;
		if (node.isUnwritten && node.words) this.#write(node, node.words);
		if (node.layers.tx) node.layers.tx.style.visibility = "";
		this.#rest(node);
	}

	#rest(node: Node) {
		const { words } = node;
		if (words) this.#pin(node, words);
		if (!words?.isPainted) return node.letters?.canvas.remove();
		const { restX, restY } = this.#standing(node, words);
		this.#letters(node, words, restX, restY);
	}

	/** Paints a text with its first letter at this place of the monitor, which can be between two pixels. */
	#letters(node: Node, words: Words, x: number, y: number) {
		const { text, font, stroke, lines, lefts, isPainted } = words;
		const k = this.#scale;
		const first = Math.min(...lefts);
		const { t, f, c, a, r, m, lh, st } = text;
		const outline = st.map(({ c, a, j }) => [c, a, j]);
		const what = JSON.stringify([
			t,
			f,
			c,
			a,
			r,
			m,
			lh,
			outline,
			lines.length,
			k,
		]);
		const { lettering, letters } = node;
		const isThere = letters?.canvas.parentNode === node.el;
		const [startX, startY] = this.#startOf(node) ?? [0, 0];
		const { x: offX, y: offY } = node.off ?? { x: 0, y: 0 };
		// Only where they are inside their element counts, so nothing is painted when all of it moves by whole pixels.
		const exact = [x - startX * k, y - startY * k, x - Math.floor(x + 1e-3)]
			.concat(y - Math.floor(y + 1e-3), offX, offY, text.s, stroke?.w ?? 0)
			.concat(lefts)
			.map((value) => value.toFixed(3))
			.concat(String(node.isFree), String(node.isTurned))
			.join("|");
		const isFine = this.#isResting(node);
		const key = `${what}|${isFine}|${exact}`;
		if (isThere && node.lettered === key) return;
		node.lettered = undefined;
		if (letters && isThere && lettering?.what === what) {
			const by = text.s / lettering.h;
			if (this.#canCarry(node, by, by)) {
				return this.#carry(node, letters.canvas, lettering, [x, y], [by, by]);
			}
		}
		const from = performance.now();
		const step = text.s * text.lh * k;
		const size = text.s * k;
		const pad = Math.ceil((stroke?.w ?? 0) * k + size * 0.35) + 1;
		const [x0, y0] = [Math.floor(x + 1e-3), Math.floor(y + 1e-3)];
		const over = y - y0 < 0.02 ? 0 : y - y0;
		const up = Math.ceil(size) + pad;
		const fit = (value: number) => Math.max(1, Math.min(4096, value));
		const right = Math.max(
			...lines.map((line, index) => (lefts[index] ?? 0) + line.w),
		);
		const width = fit(Math.ceil((right - first) * k) + pad * 2 + 1);
		const height = fit(Math.ceil((lines.length - 1) * step) + up + pad + 1);
		const pen = this.#penOf(node, "letters", isFine);
		const { canvas } = pen;
		canvas.width = width;
		canvas.height = height;
		// Letters only stand on whole lines of pixels, so what's between two is painted aside and then laid there.
		const bench = benchOf(isFine);
		const on = over ? bench : pen;
		if (over) {
			bench.canvas.width = Math.max(bench.canvas.width, width);
			bench.canvas.height = Math.max(bench.canvas.height, height);
			bench.clearRect(0, 0, bench.canvas.width, bench.canvas.height);
		}
		on.lineJoin = isPainted
			? ((stroke?.j.toLowerCase() ?? "miter") as CanvasLineJoin)
			: "miter";
		on.lineWidth = (stroke?.w ?? 0) * 2 * k;
		const each = (draw: (part: string, x: number, y: number) => void) => {
			for (const [index, line] of lines.entries()) {
				let at = x - x0 + pad + ((lefts[index] ?? 0) - first) * k;
				const base = up + Math.round(index * step);
				const pieces = text.r
					? line.parts
					: [
							{
								run: { text: "" } as Line["parts"][number]["run"],
								text: line.parts.map((part) => part.text).join(""),
								w: line.w,
							},
						];
				for (const { run, text: piece, w } of pieces) {
					on.font = cssFont(text.r ? runFont(font, run) : font, text.s, k);
					on.fillStyle = run.color ?? `rgba(${text.c},${text.a})`;
					draw(piece, at, base);
					at += w * k;
				}
			}
		};
		if (stroke && stroke.a > 0) {
			on.strokeStyle = `rgba(${stroke.c},${stroke.a})`;
			each((piece, at, base) => on.strokeText(piece, at, base));
		}
		if (text.a > 0) each((piece, at, base) => on.fillText(piece, at, base));
		if (over) {
			pen.imageSmoothingQuality = "low";
			pen.drawImage(bench.canvas, 0, 0, width, height, 0, over, width, height);
		}

		const { style } = canvas;
		const left = (x0 - pad) / k - startX;
		const above = (y0 - up) / k - startY;
		style.position = "absolute";
		style.pointerEvents = "none";
		style.width = `${width / k}px`;
		style.height = `${height / k}px`;
		style.left = node.isFree ? "0" : `${left}px`;
		style.top = node.isFree ? "0" : `${above}px`;
		style.transform = node.isFree
			? `translate(${left - offX}px,${above - offY}px)`
			: "";
		style.imageRendering = node.isFree && !node.isTurned ? "pixelated" : "";
		if (canvas.parentNode !== node.el) {
			if (node.layers.tx?.parentNode === node.el) node.layers.tx.after(canvas);
			else node.el.prepend(canvas);
		}
		node.lettered = key;
		node.lettering = {
			what,
			w: text.s,
			h: text.s,
			width,
			height,
			x: x - x0 + pad,
			y: y - y0 + up,
		};
		this.#spend(from, width * height);
		if (!isFine) this.#later(node);
	}

	/** It hasn't moved for a moment, so it's painted as exactly as possible. */
	#isResting({ glide, movedAt = 0 }: Node) {
		return !glide && this.#now - movedAt >= RESTED;
	}

	/** Once it rests, it's painted again. */
	#later(node: Node) {
		node.carriedAt = this.#now;
		this.#carried.add(node);
	}

	/** The canvas for this kind of painting, in the place of the other kind. */
	#penOf(node: Node, name: "pen" | "letters", isFine: boolean) {
		const old = node[name];
		if (old && node.fine[name] === isFine) return old;
		const { pen } = canvasOf(1, 1, isFine);
		pen.canvas.style.position = "absolute";
		if (old?.canvas.parentNode) old.canvas.replaceWith(pen.canvas);
		node[name] = pen;
		node.fine[name] = isFine;
		return pen;
	}

	/** Whether moving what's painted will do for this frame. */
	#canCarry(node: Node, wide: number, tall: number) {
		if (node.isTurned) return false;
		const { ms, pixels } = this.#spent;
		const isOver = ms > MOST_MS || pixels > MOST_PIXELS;
		return (
			(node.isFast || isOver) &&
			[wide, tall].every((by) => by < STRETCHED && by > 1 / STRETCHED)
		);
	}

	/** Moves what's painted to where it belongs, exactly, so everything in a window stays together. */
	#carry(
		node: Node,
		canvas: HTMLCanvasElement,
		{ x, y, width, height }: Carried,
		[left, top]: [number, number],
		[wide, tall]: [number, number],
		/** Where the element it's in begins. */
		inside: { x: number; y: number } = { x: 0, y: 0 },
	) {
		const k = this.#scale;
		const [startX, startY] = this.#startOf(node) ?? [0, 0];
		const { style } = canvas;
		style.left = px(-inside.x);
		style.top = px(-inside.y);
		style.width = `${width / k}px`;
		style.height = `${height / k}px`;
		style.transformOrigin = "0 0";
		style.transform = `translate(${(left - x * wide) / k - startX}px,${(top - y * tall) / k - startY}px) scale(${wide},${tall})`;
		style.imageRendering = "";
		this.#later(node);
	}

	#spend(from: number, pixels: number) {
		this.#spent.ms += performance.now() - from;
		this.#spent.pixels += pixels;
	}

	/** Whether a box of its own can be laid between pixels: nothing else depends on where a browser puts its edges. */
	#canLoosen({ look, isTurned }: Node) {
		return Boolean(
			look &&
				!isTurned &&
				!look.clip &&
				look.grp === undefined &&
				(look.bg || look.st?.length || look.sh?.length || look.bd) &&
				!look.st?.some((stroke) => stroke.g || stroke.o),
		);
	}

	#edgesOf({ x, y, w, h }: Node) {
		const k = this.#scale;
		return [x * k, y * k, (x + w) * k, (y + h) * k];
	}

	/**
	 * From here on its box is laid exactly where it belongs. A browser rounds each edge by itself, so a dot that grows
	 * becomes an oval and wobbles.
	 */
	#loosen(node: Node) {
		if (node.loose || this.#loose.size >= MOST_GLIDING) return false;
		if (!this.#canLoosen(node)) return false;
		const now = performance.now();
		const edges = this.#edgesOf(node);
		const offs = edges.map((edge) => Math.round(edge) - edge);
		const first: [number, number] = [node.w, node.h];
		node.loose = {
			first,
			edges,
			offs,
			since: now,
			movedAt: now,
			seenAt: now,
		};
		this.#loose.add(node);
		return true;
	}

	/** One frame of a box that moves. */
	#stretch(node: Node, now: number) {
		const { loose } = node;
		if (!loose) return this.#forget(node);
		const edges = this.#edgesOf(node);
		const isMoved = edges.some(
			(edge, index) => Math.abs(edge - (loose.edges[index] ?? 0)) > 1e-3,
		);
		if (!isMoved && hasStopped(loose, now)) return this.#tighten(node);
		// Lying down on whole pixels at the end changes a size by up to one, which isn't growing.
		const [wide, tall] = loose.first;
		const most = Math.max(Math.abs(node.w - wide), Math.abs(node.h - tall));
		loose.isGrowing ||= most > 1.01;
		node.loose = {
			edges,
			offs: edges.map((edge, index) =>
				follow(
					loose.edges[index] ?? 0,
					loose.offs[index] ?? 0,
					edge,
					Math.round(edge),
					loose,
					now,
				),
			),
			first: loose.first,
			since: loose.since,
			isGrowing: loose.isGrowing,
			movedAt: isMoved ? now : loose.movedAt,
			seenAt: now,
		};
		this.#lay(node, node.loose);
	}

	#lay(node: Node, { edges, offs }: Loose) {
		const k = this.#scale;
		const [left = 0, top = 0, right = 0, bottom = 0] = edges.map(
			(edge, index) => edge + (offs[index] ?? 0),
		);
		// Its element starts on a whole pixel, or exactly where its transform puts it.
		const startOf = (axis: "x" | "y") =>
			node.isFree
				? (node[axis] + (node.off?.[axis] ?? 0)) * k
				: Math.round(node[axis] * k);
		const [width, height] = [
			Math.max(0, right - left),
			Math.max(0, bottom - top),
		];
		const [wide, tall] = [Math.ceil(width) || 1, Math.ceil(height) || 1];
		const { style } = this.#layer(node, "box");
		style.width = `${wide / k}px`;
		style.height = `${tall / k}px`;
		style.transform = `translate(${(left - startOf("x")) / k}px,${(top - startOf("y")) / k}px) scale(${width / wide},${height / tall})`;
	}

	#forget(node: Node) {
		this.#loose.delete(node);
		node.loose = undefined;
		node.layers.box?.remove();
	}

	/** It's still, so its element draws its box again. */
	#tighten(node: Node) {
		this.#forget(node);
		this.#paint(node);
	}

	/** Where an element starts on the screen. Null inside something turned, which has no pixels to stand on. */
	#startOf({ x, y, isTurned }: Node): [number, number] | null {
		return isTurned ? null : [x, y];
	}

	#repaint() {
		for (const node of this.nodes.values()) {
			if (!node.el.isConnected) continue;
			if (node.look?.img || node.look?.tx) this.#paint(node);
		}
	}

	/**
	 * Things that moved slowly on whole pixels, so they hold still and jump in the game. Of something and what's in it, only
	 * the outer one, because that's the one to turn. Asking starts the count again.
	 */
	stepping(): number[] {
		const found = [...this.nodes.values()].filter(
			({ steps, v }) => steps >= ENOUGH_STEPS && v,
		);
		const ids = new Set(found.map(({ id }) => id));
		for (const node of this.nodes.values()) node.steps = 0;
		return found
			.filter((node) => {
				for (let at = node.up; at; at = at.up) if (ids.has(at.id)) return false;
				return true;
			})
			.map(({ id }) => id);
	}

	/** Once things stand still, pictures that stopped between two pixels are painted again where they stand. */
	settle() {
		const now = performance.now();
		this.#now = now;
		for (const node of this.#gliding) this.#slide(node, now);
		for (const node of this.#loose) this.#stretch(node, now);
		for (const node of this.#carried) {
			if (now - (node.carriedAt ?? 0) < RESTED) continue;
			// The rest of a large window comes in the next frames.
			if (this.#spent.ms > MOST_MS || this.#spent.pixels > MOST_PIXELS) break;
			this.#carried.delete(node);
			node.isFast = false;
			if (node.look) this.#picture(node, node.look);
			if (node.words && !node.glide) this.#rest(node);
		}
		this.#spent = { ms: 0, pixels: 0 };
		if (!this.#movedAt || now - this.#movedAt < STILL) return;
		this.#movedAt = 0;
		this.#repaint();
	}

	/** Shown larger or smaller: what's painted in pixels is painted again at the new size. */
	setScale(scale: number) {
		if (this.#scale === scale) return;
		this.#scale = scale;
		for (const node of this.nodes.values()) node.stood = undefined;
		for (const node of this.#gliding) this.#land(node);
		for (const node of this.#loose) this.#tighten(node);
		for (const node of this.nodes.values()) if (node.isFree) this.#fit(node);
		this.#repaint();
	}

	#layer(node: Node, name: Layer) {
		let layer = node.layers[name];
		if (!layer) {
			layer = document.createElement("div");
			layer.className = name;
			node.layers[name] = layer;
		}
		if (layer.parentNode !== node.el) node.el.prepend(layer);
		return layer;
	}

	#paint(node: Node) {
		const { look, w, h } = node;
		if (!look) return;
		const { style } = node.el;
		const isGroup = look.grp !== undefined;
		const side = Math.min(w, h);
		const radii = look.rad?.map(([share, offset]) =>
			Math.min(side / 2, share * side + offset),
		);
		const radius = radii?.map(px).join(" ") ?? "";
		put(style, node.placed, "borderRadius", radius);
		if (node.loose && !this.#canLoosen(node)) this.#forget(node);
		const box = node.loose ? this.#layer(node, "box").style : style;
		const known = node.loose ? node.boxed : node.placed;
		if (node.loose) {
			put(style, node.placed, "background", "");
			put(style, node.placed, "boxShadow", "");
			put(box, known, "borderRadius", radius);
		}
		const background = !look.bg
			? ""
			: look.g && !isGroup
				? gradientCss(look.g, look.bg[0], w, h, look.bg[1])
				: `rgba(${look.bg[0]},${look.bg[1]})`;
		put(box, known, "background", background);
		const opacity = look.grp === undefined ? "" : String(look.grp);
		put(style, node.placed, "opacity", opacity);
		// Of a CanvasGroup, everything in it fades with the gradient and takes the group's color.
		const mask =
			isGroup && look.g?.a.some(([, alpha]) => alpha < 1)
				? gradientCss(look.g, null, w, h)
				: "";
		put(style, node.placed, "maskImage", mask);
		const filter =
			look.grc && look.grc !== WHITE ? `url("${colorFilter(look.grc)}")` : "";
		put(style, node.placed, "filter", filter);
		const isClipped = look.clip && Math.abs(node.turn) < TURNED;
		put(style, node.placed, "overflow", isClipped ? "clip" : "");

		const shadows: string[] = [];
		const rings: Stroke[] = [];
		for (const stroke of look.st ?? []) {
			const color = `rgba(${stroke.c},${stroke.a})`;
			const isPlain =
				!stroke.g &&
				!stroke.o &&
				(radii?.every((value) => value > 0) || stroke.j === "Miter");
			if (!isPlain) rings.push(stroke);
			else if (stroke.p === "Outer") {
				shadows.push(`0 0 0 ${px(stroke.w)} ${color}`);
			} else if (stroke.p === "Inner") {
				shadows.push(`inset 0 0 0 ${px(stroke.w)} ${color}`);
			} else {
				const half = px(stroke.w / 2);
				shadows.push(`0 0 0 ${half} ${color}`, `inset 0 0 0 ${half} ${color}`);
			}
		}
		if (look.bd) shadows.push(`0 0 0 ${px(look.bd[0])} rgb(${look.bd[1]})`);
		for (const { m, i, x, y, b, s, c, a } of look.sh ?? []) {
			if (m !== "Shape") continue;
			shadows.push(
				`${i ? "inset " : ""}${px(x)} ${px(y)} ${px(b)} ${px(s)} rgba(${c},${a})`,
			);
		}
		put(box, known, "boxShadow", shadows.join(","));

		if (node.loose) this.#lay(node, node.loose);
		if (rings.length > 0) this.#rings(node, rings, radii);
		else node.layers.rings?.remove();
		if (look.tx) this.#text(node, look.tx, look);
		else if (node.words) {
			this.#land(node);
			node.words = undefined;
			node.letters?.canvas.remove();
			node.layers.tx?.remove();
		}
		this.#picture(node, look, radius);
		if (look.vp) this.#layer(node, "vp").textContent = "3D";
		if (look.bar) this.#bars(node, look.bar);
	}

	#picture(node: Node, look: Look, radius = node.el.style.borderRadius) {
		if (look.img) this.#image(node, look.img, look, radius);
		else node.layers.img?.remove();
	}

	/** Outlines a shadow can't draw: with a gradient, away from the edge, or rounder than the shape. */
	#rings(node: Node, rings: Stroke[], radii = [0, 0, 0, 0]) {
		this.#layer(node, "rings").replaceChildren(
			...rings.map((ring) => {
				const { w, c, a, g, p, o, j } = ring;
				const out = (p === "Outer" ? w : p === "Center" ? w / 2 : 0) + o;
				const radius = radii
					.map((value) =>
						px(value > 0 ? value + out : j === "Round" ? Math.max(0, out) : 0),
					)
					.join(" ");
				const el = document.createElement("div");
				el.style.cssText = `position:absolute;inset:${px(-out)};border-radius:${radius};box-sizing:border-box;${
					g
						? `padding:${px(w)};background:${gradientCss(g, c, node.w + out * 2, node.h + out * 2)};opacity:${a};mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);`
						: `border:${px(w)} solid rgba(${c},${a});`
				}`;
				return el;
			}),
		);
	}

	#bars(node: Node, bar: Bar) {
		const box = this.#layer(node, "bar");
		box.replaceChildren();
		if (bar.t <= 0 || bar.a <= 0) return;
		const add = (style: string) => {
			const el = document.createElement("i");
			el.style.cssText = `${style};background:rgba(${bar.c},${bar.a})`;
			box.append(el);
		};
		if (bar.h > node.h + 0.5) {
			add(
				`right:0;width:${px(bar.t)};height:${px((node.h * node.h) / bar.h)};top:${px((bar.y / bar.h) * node.h)}`,
			);
		}
		if (bar.w > node.w + 0.5) {
			add(
				`bottom:0;height:${px(bar.t)};width:${px((node.w * node.w) / bar.w)};left:${px((bar.x / bar.w) * node.w)}`,
			);
		}
	}

	#image(node: Node, image: Image, look: Look, radius: string) {
		const from = pictures.get(idOf(image.id));
		if (from === undefined) {
			node.layers.img?.remove();
			void picture(image.id).then(() => {
				const isSame = node.look === look && this.nodes.get(node.id) === node;
				if (isSame && pictures.has(idOf(image.id))) this.#paint(node);
			});
			return;
		}
		const { style } = this.#layer(node, "img");
		if (from === null) {
			style.cssText =
				"background:repeating-linear-gradient(45deg,#ff00c8 0 6px,#0000 6px 12px);opacity:.5";
			return;
		}
		style.cssText = "";
		style.opacity = String(image.a);
		if (radius) style.borderRadius = radius;
		if (look.g?.a.some(([, alpha]) => alpha < 1)) {
			style.maskImage = gradientCss(look.g, null, node.w, node.h);
		}
		const { w, h } = node;
		// A negative size of the cell mirrors it, and its offset is then the other edge.
		const [mx, my] = [image.z[0] < 0, image.z[1] < 0];
		const ox = image.o[0] + Math.min(0, image.z[0]);
		const oy = image.o[1] + Math.min(0, image.z[1]);
		const cw = Math.abs(image.z[0]) || from.w;
		const ch = Math.abs(image.z[1]) || from.h;
		if (image.f === "Slice") {
			const cell = { ...image, o: [ox, oy] as [number, number] };
			return this.#slice(node, cell, from, cw, ch);
		}
		if (image.f === "Tile") {
			node.layers.img?.replaceChildren();
			node.painted = undefined;
			if (image.px) style.imageRendering = "pixelated";
			const [across, down] = image.t;
			const sx = (across[0] * w + across[1]) / cw;
			const sy = (down[0] * h + down[1]) / ch;
			style.background = `url("${tinted(from, image.c)}") ${px(-ox * sx)} ${px(-oy * sy)} / ${px(from.w * sx)} ${px(from.h * sy)} repeat`;
			return;
		}
		// Where the picture's cell lands, and which part of it shows.
		let [x, y, dw, dh] = [0, 0, w, h];
		let [u, v, uw, vh] = [ox, oy, cw, ch];
		if (image.f === "Fit") {
			const scale = Math.min(w / cw, h / ch);
			[dw, dh] = [cw * scale, ch * scale];
			[x, y] = [(w - dw) / 2, (h - dh) / 2];
			style.inset = "auto";
			style.left = px(x);
			style.top = px(y);
			style.width = px(dw);
			style.height = px(dh);
		} else if (image.f === "Crop") {
			const scale = Math.max(w / cw, h / ch);
			[uw, vh] = [w / scale, h / scale];
			u += (cw - uw) / 2;
			v += (ch - vh) / 2;
		}
		const kx = from.nw / from.w;
		const ky = from.nh / from.h;
		this.#raster(
			node,
			image,
			from,
			{ x, y, w: dw, h: dh },
			`${u}|${v}|${uw}|${vh}|${mx}|${my}`,
			`${image.f}|${u}|${v}|${uw}|${vh}|${mx}|${my}`,
			(pen, left, top, width, height) => {
				pen.save();
				pen.translate(left + (mx ? width : 0), top + (my ? height : 0));
				pen.scale(mx ? -1 : 1, my ? -1 : 1);
				pen.drawImage(
					from.bitmap,
					u * kx,
					v * ky,
					uw * kx,
					vh * ky,
					0,
					0,
					width,
					height,
				);
				pen.restore();
			},
		);
	}

	/**
	 * Paints a picture in the monitor's own pixels, unless it's the same as last time. The canvas covers whole pixels, and
	 * the picture lies on it exactly where it belongs, or outlines get uneven.
	 */
	#raster(
		node: Node,
		{ c: color, px: isPixelated }: Image,
		from: Picture,
		{ x, y, w, h }: { x: number; y: number; w: number; h: number },
		what: string,
		/** Which part of the picture it shows, whatever its size. */
		part: string,
		draw: (
			pen: CanvasRenderingContext2D,
			left: number,
			top: number,
			width: number,
			height: number,
			isFine: boolean,
		) => void,
	) {
		const layer = node.layers.img;
		if (!layer) return;
		const k = this.#scale;
		const [startX, startY] = this.#startOf(node) ?? [0, 0];
		const left = (startX + x) * k;
		const top = (startY + y) * k;
		const [l0, t0] = [Math.floor(left + 0.001), Math.floor(top + 0.001)];
		const fit = (value: number) => Math.max(1, Math.min(4096, value));
		const width = fit(Math.ceil(left + w * k - 0.001) - l0);
		const height = fit(Math.ceil(top + h * k - 0.001) - t0);
		const [ol, ot] = [left - l0, top - t0];
		const isFine = this.#isResting(node);
		const key = [
			from.url,
			width,
			height,
			ol.toFixed(2),
			ot.toFixed(2),
			(w * k).toFixed(2),
			(h * k).toFixed(2),
			color,
			node.isFree,
			what,
			isColored(node.look?.g) ? JSON.stringify(node.look?.g) : "",
			isFine,
		].join("|");
		if (node.painted === key && layer.firstChild) return;
		const gradient = node.look?.g;
		const shown = [
			from.url,
			color,
			part,
			k,
			isColored(gradient) ? JSON.stringify(gradient) : "",
		].join("|");
		const { picture: last, pen: old } = node;
		if (last?.what === shown && old && layer.firstChild) {
			const by: [number, number] = [(w * k) / last.w, (h * k) / last.h];
			if (this.#canCarry(node, ...by)) {
				node.painted = undefined;
				return this.#carry(node, old.canvas, last, [left, top], by, { x, y });
			}
		}
		const began = performance.now();
		node.painted = key;
		const pen = this.#penOf(node, "pen", isFine);
		if (pen.canvas.parentNode !== layer) layer.replaceChildren(pen.canvas);
		if (!isFine) this.#later(node);
		const { canvas } = pen;
		canvas.width = width;
		canvas.height = height;
		canvas.style.width = `${width / k}px`;
		canvas.style.height = `${height / k}px`;
		node.picture = {
			what: shown,
			w: w * k,
			h: h * k,
			width,
			height,
			x: ol,
			y: ot,
		};
		if (node.isFree) {
			// Its element stands between two pixels, so only a transform puts it back on one. A browser smooths what has one,
			// but these are the monitor's own pixels already, unless they're turned.
			canvas.style.left = `${-x}px`;
			canvas.style.top = `${-y}px`;
			canvas.style.transform = `translate(${x - ol / k}px,${y - ot / k}px)`;
			canvas.style.imageRendering = node.isTurned ? "" : "pixelated";
		} else {
			canvas.style.left = `${-ol / k}px`;
			canvas.style.top = `${-ot / k}px`;
			canvas.style.transform = "";
			canvas.style.imageRendering = "";
		}
		const finish = () => {
			this.#spend(began, width * height);
			if (!isColored(gradient)) return;
			pen.globalCompositeOperation = "source-over";
			// Over the whole element, also where the picture leaves some of it empty.
			const box = {
				left: ol - x * k,
				top: ot - y * k,
				width: node.w * k,
				height: node.h * k,
			};
			shade(pen, gradient, box, isFine);
		};
		pen.imageSmoothingEnabled = !isPixelated;
		pen.imageSmoothingQuality = "high";
		draw(pen, ol, ot, w * k, h * k, isFine);
		if (color === WHITE) return finish();
		if (from.isWhite) {
			pen.globalCompositeOperation = "source-in";
			pen.fillStyle = `rgb(${color})`;
			pen.fillRect(0, 0, width, height);
			return finish();
		}
		const under = canvasOf(width, height, isFine);
		under.pen.drawImage(canvas, 0, 0);
		tint(pen, under.canvas, color);
		finish();
	}

	/** A 9-slice picture. Its pieces meet on whole pixels, so there's no seam at any size. */
	#slice(node: Node, image: Image, from: Picture, cw: number, ch: number) {
		const k = this.#scale;
		const kx = from.nw / from.w;
		const ky = from.nh / from.h;
		const [x0, y0, x1, y1] = image.sc;
		const [ox, oy] = image.o;
		const sized = (value: number) => Math.max(0, value) * image.ss * k;
		let [l, t, r, b] = [sized(x0), sized(y0), sized(cw - x1), sized(ch - y1)];
		const fit = Math.min(
			1,
			(node.w * k) / (l + r || 1),
			(node.h * k) / (t + b || 1),
		);
		[l, t, r, b] = [l * fit, t * fit, r * fit, b * fit];
		const draw = (
			pen: CanvasRenderingContext2D,
			left: number,
			top: number,
			width: number,
			height: number,
		) => {
			/** From, how much, where to and how large, for the three pieces in one direction. */
			const cut = (
				edges: number[],
				start: number,
				first: number,
				last: number,
				size: number,
				ratio: number,
			) => {
				const to = [
					start,
					Math.round(start + first),
					Math.round(start + size - last),
					start + size,
				];
				return [0, 1, 2].map((index) => {
					let at = edges[index] ?? 0;
					let length = (edges[index + 1] ?? 0) - at;
					const place = to[index] ?? 0;
					const room = (to[index + 1] ?? 0) - place;
					// A circle's middle is a pixel or two: squeezing all of it in there smears its edge outwards.
					const needed = (room / (image.ss * k)) * ratio;
					if (index === 1 && room < 6 && needed < length) {
						at += (length - needed) / 2;
						length = needed;
					}
					return { at, length, place, room };
				});
			};
			const across = cut(
				[ox, ox + x0, ox + x1, ox + cw].map((value) => value * kx),
				left,
				l,
				r,
				width,
				kx,
			);
			const down = cut(
				[oy, oy + y0, oy + y1, oy + ch].map((value) => value * ky),
				top,
				t,
				b,
				height,
				ky,
			);
			for (const column of across) {
				for (const row of down) {
					const sizes = [column.length, row.length, column.room, row.room];
					if (sizes.some((size) => size <= 0)) continue;
					pen.drawImage(
						from.bitmap,
						column.at,
						row.at,
						column.length,
						row.length,
						column.place,
						row.place,
						column.room,
						row.room,
					);
				}
			}
		};
		this.#raster(
			node,
			image,
			from,
			{ x: 0, y: 0, w: node.w, h: node.h },
			[l, t, r, b, ox, oy].map((value) => value.toFixed(2)).join("|"),
			`Slice|${ox}|${oy}|${cw}|${ch}`,
			softly(draw),
		);
	}

	#text(node: Node, text: Text, look: Look) {
		const size = `${node.own.w}|${node.own.h}|${this.#scale}`;
		if (node.words?.look === look && node.words.size === size) {
			if (!node.glide) this.#rest(node);
			return;
		}
		const font = fontOf(text.f);
		const [pl, pt, pr, pb] = text.p;
		const w = node.own.w - pl - pr;
		const h = node.own.h - pt - pb;
		let shown = text.m >= 0 ? [...text.t].slice(0, text.m).join("") : text.t;
		let lines = lay(
			shown,
			text.f,
			text.s,
			text.w ? Math.max(0.01, w) : -1,
			text.r,
		);
		if (
			text.tr !== "None" &&
			!text.r &&
			lines.length === 1 &&
			(lines[0]?.w ?? 0) > w + 0.5
		) {
			while (shown.length > 1 && widthOf(`${shown}…`, font, text.s) > w) {
				shown = shown.slice(0, -1);
			}
			lines = lay(`${shown}…`, text.f, text.s, -1, false);
		}
		const step = text.s * text.lh;
		const tall = text.s + (lines.length - 1) * step;
		const room =
			text.y === "Top" ? 0 : text.y === "Bottom" ? h - tall : (h - tall) / 2;
		// One pixel lower than the middle: the closest to Studio of nine rules tried on two screens.
		const top = snap(pt + room + 1);
		// Inside its box, a text always starts on a whole pixel. The box may stand between two.
		const leftOf = (line: Line) =>
			snap(
				pl +
					(text.x === "Left"
						? 0
						: text.x === "Right"
							? w - line.w
							: (w - line.w) / 2),
			);

		const [stroke] = text.st;
		// A browser can't round the corners of an outline, and Roblox does. From two pixels on, where it shows, the text is
		// painted. Thinner ones stay with the browser, whose small letters are sharper.
		const isPainted =
			stroke &&
			!text.r &&
			!look.g &&
			font.up !== undefined &&
			stroke.w * this.#scale >= 2;
		node.words = {
			text,
			font,
			stroke,
			lines,
			lefts: lines.map(leftOf),
			top,
			isPainted: Boolean(isPainted),
			isFancy:
				font.up === undefined ||
				Boolean(look.g || look.sh?.some(({ m }) => m === "Text")) ||
				lines.some(({ parts }) =>
					parts.some(({ run }) => run.under || run.strike || run.size),
				),
			look,
			size,
		};
		if (node.glide && !node.words.isFancy) {
			node.isUnwritten = true;
			return;
		}
		this.#write(node, node.words);
		if (!node.glide) this.#rest(node);
	}

	/** Gives the browser the text, in the lines it was laid out in. */
	#write(
		node: Node,
		{ text, font, stroke, lines, lefts, top, isPainted, look }: Words,
	) {
		node.isUnwritten = false;
		const layer = this.#layer(node, "tx");
		const step = text.s * text.lh;
		const { style } = layer;
		style.font = cssFont(font, text.s);
		style.lineHeight = px(text.s);
		style.color = isPainted ? "transparent" : `rgba(${text.c},${text.a})`;
		style.webkitTextStroke =
			stroke && !isPainted
				? `${px(stroke.w * 2)} rgba(${stroke.c},${stroke.a})`
				: "";
		style.textShadow = (look.sh ?? [])
			.filter(({ m }) => m === "Text")
			.map(({ x, y, b, c, a }) => `${px(x)} ${px(y)} ${px(b)} rgba(${c},${a})`)
			.join(",");
		layer.replaceChildren(
			...lines.map((line, index) => {
				const el = document.createElement("div");
				el.style.top = px(top + index * step);
				el.style.left = px(lefts[index] ?? 0);
				if (!text.r)
					el.textContent = line.parts.map((part) => part.text).join("");
				else {
					for (const { run, text: piece } of line.parts) {
						const part = document.createElement("span");
						part.textContent = piece;
						const own = runFont(font, run);
						if (own !== font || run.size) {
							part.style.font = cssFont(own, run.size ?? text.s);
						}
						if (run.color) part.style.color = run.color;
						if (run.under || run.strike) {
							part.style.textDecoration = run.under
								? "underline"
								: "line-through";
						}
						el.append(part);
					}
				}
				if (look.g) {
					el.style.backgroundImage = gradientCss(
						look.g,
						text.c,
						line.w,
						text.s,
						text.a,
					);
					el.style.webkitBackgroundClip = "text";
					el.style.color = "transparent";
				}
				return el;
			}),
		);
	}
}
