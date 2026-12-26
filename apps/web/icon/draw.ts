import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

// Draws the app's icon: `bun apps/web/icon/draw.ts`. It's the Kubyx cube, one side full of light and two made of pixels.
// Each size is drawn on its own grid of whole pixels, so it's also sharp in the taskbar.

const icons = fileURLToPath(new URL("../src-tauri/icons/", import.meta.url));

type Color = [red: number, green: number, blue: number];
const top: Color = [252, 251, 255];
const left: [lit: Color, dark: Color] = [
	[207, 203, 216],
	[74, 71, 84],
];
const right: [lit: Color, dark: Color] = [
	[141, 137, 153],
	[46, 44, 53],
];

const BAYER = [
	[0, 8, 2, 10],
	[12, 4, 14, 6],
	[3, 11, 1, 9],
	[15, 7, 13, 5],
];
const isLit = (level: number, x: number, y: number) =>
	level > ((BAYER[y & 3]?.[x & 3] ?? 0) + 0.5) / 16;

/** How many pixels of the icon one of its cells is, and half the width of the cube in cells. */
const looks: Record<number, [cell: number, half: number]> = {
	16: [1, 6],
	20: [1, 8],
	24: [1, 9],
	32: [1, 12],
	40: [1, 15],
	48: [1, 18],
	64: [2, 12],
	128: [4, 12],
	256: [8, 12],
	512: [16, 12],
	1024: [32, 12],
};

/** The color of the cube in a cell, or nothing beside it. */
function cube(x: number, y: number, cells: number, half: number) {
	const across = x - cells / 2 + 0.5;
	const far = Math.abs(across);
	if (far > half) return;
	const tall = Math.round(half * 1.08);
	const first = Math.round((cells - half - tall) / 2);
	const row = y - first;
	const slope = Math.floor((far - 0.5) / 2);
	const [above, middle] = [slope, half - 1 - slope];
	if (row < above || row > middle + tall) return;
	if (row <= middle) return top;
	// A dark line keeps the sides apart, where there's room for one.
	if (half > 8 && row === middle + 1) return right[1];
	const down = (row - middle) / tall;
	const isLeft = across < 0;
	const [lit, dark] = isLeft ? left : right;
	const level = (isLeft ? 0.86 : 0.6) - down * (isLeft ? 0.42 : 0.4);
	return isLit(level, x, y) ? lit : dark;
}

/** In the corner of the icon beside the clock. */
const marks = {
	working: [207, 203, 216],
	"needs-you": [245, 185, 66],
} satisfies Record<string, Color>;

/** The bare cube for beside the clock, as large as there's room, with a mark in its corner while something is going on. */
function drawTray(size: number, mark?: keyof typeof marks) {
	const half = Math.floor(size * 0.47);
	const pixels = Buffer.alloc(size * size * 4);
	const dot = Math.max(5, Math.round(size * 0.36));
	const from = size - dot;
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			let color = cube(x, y, size, half);
			if (mark) {
				// Round, also when it's only a few pixels large, and with a clear line around it.
				const far = Math.hypot(
					x - from - (dot - 1) / 2,
					y - from - (dot - 1) / 2,
				);
				if (far <= dot / 2) color = marks[mark];
				else if (far <= dot / 2 + 1.1) color = undefined;
			}
			if (color) pixels.set([...color, 255], (y * size + x) * 4);
		}
	}
	return png(size, pixels);
}

function draw(size: number, isBare = false) {
	const known = looks[size];
	const [cell, half] = known ?? [
		Math.max(1, Math.floor(size / 32)),
		Math.round((size / Math.max(1, Math.floor(size / 32))) * 0.375),
	];
	const cells = Math.floor(size / cell);
	const rim = Math.floor((size - cells * cell) / 2);
	const pixels = Buffer.alloc(size * size * 4);
	const round = size * 0.225;
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			// The dark tile, a little lighter toward the top, with smooth corners.
			const over = (at: number) =>
				Math.max(0, Math.abs(at + 0.5 - size / 2) - (size / 2 - round));
			const edge = Math.hypot(over(x), over(y));
			let alpha = isBare ? 0 : Math.min(1, Math.max(0, round - edge + 0.5));
			const light = 1 - y / size;
			const line = Math.max(1, size / 128);
			const isRim = edge > round - line && size >= 48;
			let color: Color = [22 + light * 13, 21 + light * 12, 26 + light * 15];
			if (isRim) color = [48 + light * 30, 46 + light * 30, 56 + light * 32];
			const found = cube(
				Math.floor((x - rim) / cell),
				Math.floor((y - rim) / cell),
				cells,
				half,
			);
			if (found) {
				color = found;
				alpha = 1;
			}
			pixels.set([...color, Math.round(alpha * 255)], (y * size + x) * 4);
		}
	}
	return png(size, pixels);
}

const CRC = Array.from({ length: 256 }, (_, value) => {
	let sum = value;
	for (let bit = 0; bit < 8; bit++)
		sum = sum & 1 ? 0xedb88320 ^ (sum >>> 1) : sum >>> 1;
	return sum >>> 0;
});
function part(name: string, data: Buffer) {
	const body = Buffer.concat([Buffer.from(name), data]);
	let sum = 0xffffffff;
	for (const byte of body) sum = (CRC[(sum ^ byte) & 255] ?? 0) ^ (sum >>> 8);
	const all = Buffer.alloc(body.length + 8);
	all.writeUInt32BE(data.length, 0);
	body.copy(all, 4);
	all.writeUInt32BE((sum ^ 0xffffffff) >>> 0, body.length + 4);
	return all;
}
function png(size: number, pixels: Buffer) {
	const head = Buffer.alloc(13);
	head.writeUInt32BE(size, 0);
	head.writeUInt32BE(size, 4);
	head.set([8, 6, 0, 0, 0], 8);
	const rows = Buffer.alloc((size * 4 + 1) * size);
	for (let y = 0; y < size; y++)
		pixels.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
	return Buffer.concat([
		Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
		part("IHDR", head),
		part("IDAT", deflateSync(rows, { level: 9 })),
		part("IEND", Buffer.alloc(0)),
	]);
}

/** Windows takes the size it needs out of this one file. */
function ico(sizes: number[]) {
	const pictures = sizes.map((size) => draw(size));
	const head = Buffer.alloc(6 + sizes.length * 16);
	head.writeUInt16LE(1, 2);
	head.writeUInt16LE(sizes.length, 4);
	let at = head.length;
	sizes.forEach((size, index) => {
		const entry = 6 + index * 16;
		const long = pictures[index]?.length ?? 0;
		head[entry] = size % 256;
		head[entry + 1] = size % 256;
		head.writeUInt16LE(1, entry + 4);
		head.writeUInt16LE(32, entry + 6);
		head.writeUInt32LE(long, entry + 8);
		head.writeUInt32LE(at, entry + 12);
		at += long;
	});
	return Buffer.concat([head, ...pictures]);
}

function icns(kinds: [name: string, size: number][]) {
	const parts = kinds.map(([name, size]) => {
		const picture = draw(size);
		const head = Buffer.alloc(8);
		head.write(name, 0, "ascii");
		head.writeUInt32BE(picture.length + 8, 4);
		return Buffer.concat([head, picture]);
	});
	const body = Buffer.concat(parts);
	const head = Buffer.alloc(8);
	head.write("icns", 0, "ascii");
	head.writeUInt32BE(body.length + 8, 4);
	return Buffer.concat([head, body]);
}

const save = (name: string, data: Buffer) => writeFileSync(icons + name, data);
mkdirSync(icons, { recursive: true });
save("32x32.png", draw(32));
save("64x64.png", draw(64));
save("128x128.png", draw(128));
save("128x128@2x.png", draw(256));
save("icon.png", draw(512));
for (const size of [30, 44, 71, 89, 107, 142, 150, 284, 310])
	save(`Square${size}x${size}Logo.png`, draw(size));
save("StoreLogo.png", draw(50));
mkdirSync(`${icons}tray`, { recursive: true });
for (const size of [16, 20, 24, 32]) {
	save(`tray/idle-${size}.png`, drawTray(size));
	save(`tray/working-${size}.png`, drawTray(size, "working"));
	save(`tray/needs-you-${size}.png`, drawTray(size, "needs-you"));
}
// The first one is what a window shows, so it has to be a small one that's sharp.
save("icon.ico", ico([32, 16, 20, 24, 40, 48, 64, 128, 256]));
save(
	"icon.icns",
	icns([
		["ic11", 32],
		["ic12", 64],
		["ic07", 128],
		["ic08", 256],
		["ic09", 512],
		["ic10", 1024],
	]),
);
console.log("The icon is drawn.");
