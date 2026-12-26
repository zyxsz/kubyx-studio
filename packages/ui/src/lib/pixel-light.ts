import { gaussian, isLitFine, smoothstep } from "@kubyx-studio/ui/lib/pixels";

/** Below this, no pixel lights up. */
const FAINTEST = 0.5 / 64;
/** Size of one light pixel on screen. */
export const LIGHT_CELL = 3;

/** Positions are fractions of the area (0 to 1). Sizes are in screen pixels. */
export type LightSource =
	/** A low dawn along the bottom. `x` is where it's brightest. */
	| { type: "horizon"; x?: number; height?: number; strength?: number }
	/** A soft glow falling from the top. */
	| {
			type: "skylight";
			x?: number;
			width?: number;
			height?: number;
			strength?: number;
	  }
	/** A slow diagonal beam. */
	| { type: "beam"; x: number; width?: number; strength?: number }
	/** A drifting pool of light, for glass to catch. */
	| { type: "pool"; x: number; y: number; size?: number; strength?: number };

export type LightOptions = {
	sources: LightSource[];
	/** Dims the light behind text. Fractions of the width. */
	quiet?: { from: number; to: number };
	/** Tiny motes rising through the area, outside the quiet part. */
	motes?: number;
	color?: [red: number, green: number, blue: number];
	/** Dotted rings around the center, with comets travelling along them. */
	orbits?: {
		/** The radius of each ring, in screen pixels. */
		rings: number[];
		/** One per ring, from the inside out. */
		comets: number;
	};
};

/** Adds one light to `levels`, only where it reaches. `dim` is how much of it is left in each column. */
function shine(
	levels: Float64Array,
	source: LightSource,
	w: number,
	h: number,
	t: number,
	dim: Float64Array,
) {
	const cells = (pixels: number) => pixels / LIGHT_CELL;
	switch (source.type) {
		case "horizon": {
			const { x = 0.5, height = 300, strength = 1 } = source;
			const rows = cells(height);
			const first = Math.max(0, Math.floor(h - rows));
			for (let i = 0; i < w; i++) {
				const u = (i - x * w) / 125;
				const crest =
					0.66 +
					0.1 * Math.sin(u * 2.1 + t * 0.45) +
					0.06 * Math.sin(u * 5.1 - t * 0.75) +
					0.03 * Math.sin(u * 11 + t * 0.6);
				// It sits below the text, so it isn't dimmed.
				const glow = strength * (0.36 + 0.6 * gaussian(i - x * w, 175));
				for (let j = first; j < h; j++) {
					const v = (h - j) / rows;
					if (v >= 1) continue;
					levels[j * w + i] =
						(levels[j * w + i] ?? 0) + (1 - smoothstep(0, crest, v)) * glow;
				}
			}
			return;
		}
		case "skylight": {
			const { x = 0.5, width = 260, height = 190, strength = 0.5 } = source;
			const rows = cells(height);
			const across = Float64Array.from(
				{ length: w },
				(_, i) => gaussian(i - x * w, cells(width) / 2) * (dim[i] ?? 1),
			);
			for (let j = 0; j < Math.min(h, rows); j++) {
				const down = strength * (1 - j / rows) ** 2;
				for (let i = 0; i < w; i++) {
					levels[j * w + i] =
						(levels[j * w + i] ?? 0) + down * (across[i] ?? 0);
				}
			}
			return;
		}
		case "beam": {
			const { x, width = 48, strength = 0.3 } = source;
			const start = x * w + 8 * Math.sin(t * 0.15 + x * 9);
			const table = Float64Array.from({ length: w + h }, (_, i) =>
				gaussian(i - h * 0.5 - start, cells(width)),
			);
			for (let j = 0; j < h; j++) {
				const down =
					strength *
					smoothstep(0, 0.12, j / h) *
					Math.max(0, 1 - (j / h) * 1.1);
				if (down === 0) continue;
				for (let i = 0; i < w; i++) {
					const at = Math.max(0, Math.round(i - j * 0.5 + h * 0.5));
					levels[j * w + i] =
						(levels[j * w + i] ?? 0) + down * (table[at] ?? 0) * (dim[i] ?? 1);
				}
			}
			return;
		}
		case "pool": {
			const { x, y, size = 180, strength = 0.6 } = source;
			const centerX = w * (x + 0.12 * Math.sin(t * 0.2 + x * 7));
			const centerY = h * (y + 0.035 * Math.sin(t * 0.17 + y * 5));
			const across = Float64Array.from(
				{ length: w },
				(_, i) => gaussian(i - centerX, cells(size)) * (dim[i] ?? 1),
			);
			for (let j = 0; j < h; j++) {
				const down = strength * gaussian(j - centerY, cells(size));
				// Too little for even the first pixel to light up.
				if (down < 1e-4) continue;
				for (let i = 0; i < w; i++) {
					levels[j * w + i] =
						(levels[j * w + i] ?? 0) + down * (across[i] ?? 0);
				}
			}
		}
	}
}

/** Reused, because it's as large as the window and needed many times a second. */
let shared = new Float64Array(0);

function random(seed: number) {
	const value = Math.sin(seed * 127.1) * 43758.5453;
	return value - Math.floor(value);
}

/** Paints one frame of light into RGBA pixels. `time` is in seconds. */
export function paintLight(
	data: Uint8ClampedArray,
	w: number,
	h: number,
	time: number,
	{ sources, quiet, motes = 0, color = [214, 210, 232], orbits }: LightOptions,
) {
	data.fill(0);
	const set = (index: number, alpha: number) => {
		data[index] = color[0];
		data[index + 1] = color[1];
		data[index + 2] = color[2];
		data[index + 3] = alpha;
	};
	const from = quiet ? quiet.from * w : w;
	const to = quiet ? quiet.to * w : 0;

	const size = w * h;
	if (shared.length < size) shared = new Float64Array(size);
	const levels = shared.fill(0, 0, size);
	const dim = Float64Array.from({ length: w }, (_, x) =>
		x > from && x < to ? 0.35 : 1,
	);
	for (const source of sources) shine(levels, source, w, h, time, dim);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const level = levels[y * w + x] ?? 0;
			if (level > FAINTEST && isLitFine(level, x, y)) {
				set((y * w + x) * 4, 12 + 84 * level * level);
			}
		}
	}

	for (let i = 1; i <= motes; i++) {
		const x = Math.floor(random(i) * w);
		if (x > from - 3 && x < to + 3) continue;
		const speed = 3 + random(i + 0.3) * 6;
		const rise = random(i + 0.6) * h - (time * speed) / LIGHT_CELL;
		const y = Math.floor(((rise % h) + h) % h);
		const edge = Math.min(1, y / 20, (h - y) / 14);
		const twinkle = 0.5 + 0.5 * Math.sin(time * 0.9 + random(i + 0.9) * 6.3);
		if (twinkle * edge > 0.15) set((y * w + x) * 4, 92 * twinkle * edge);
	}

	orbits?.rings.forEach((ring, index) => {
		const radius = ring / LIGHT_CELL;
		const plot = (angle: number, alpha: number, dx = 0, dy = 0) => {
			const x = Math.round(w / 2 + Math.cos(angle) * radius) + dx;
			const y = Math.round(h / 2 + Math.sin(angle) * radius) + dy;
			if (x < 0 || y < 0 || x >= w || y >= h) return;
			const at = (y * w + x) * 4;
			if (alpha > (data[at + 3] ?? 0)) set(at, alpha);
		};
		const dots = Math.round((Math.PI * 2 * radius) / 5);
		for (let i = 0; i < dots; i++) plot((i / dots) * Math.PI * 2, 46);
		if (index >= orbits.comets) return;

		// Outer comets are slower, and every other one goes the other way.
		const turn = index % 2 === 0 ? 1 : -1;
		const head = turn * ((time * 5) / radius + index * 2.4 + 0.6);
		const length = 14 + index * 5;
		for (let i = length; i > 0; i--) {
			const left = 1 - i / length;
			// The tail thins out into single pixels.
			if (left < 0.45 && i % 2 === 0) continue;
			const angle = head - (turn * i) / radius;
			plot(angle, 30 + 170 * left * left);
			if (left > 0.7) plot(angle, 60 + 60 * left, 0, i % 2 ? 1 : -1);
		}
		for (const [dx, dy] of [
			[0, 0],
			[1, 0],
			[-1, 0],
			[0, 1],
			[0, -1],
		] as const) {
			plot(head, dx === 0 && dy === 0 ? 255 : 215, dx, dy);
		}
	});
}
