import { createHash } from "node:crypto";
import { open } from "node:fs/promises";
import { Box3, Matrix4, Quaternion, Vector3 } from "three";

// What a GLB says about itself. Only its description and its animations are read, never the whole shape.

type Json = {
	nodes?: {
		name?: string;
		mesh?: number;
		children?: number[];
		matrix?: number[];
		translation?: number[];
		rotation?: number[];
		scale?: number[];
		extras?: Record<string, unknown>;
		extensions?: unknown;
	}[];
	meshes?: {
		primitives: {
			indices?: number;
			attributes: Record<string, number>;
			mode?: number;
		}[];
	}[];
	accessors?: {
		count: number;
		min?: number[];
		max?: number[];
		bufferView?: number;
		byteOffset?: number;
		componentType?: number;
		type?: string;
		/** Whole numbers that stand for 0 to 1, or -1 to 1. */
		normalized?: boolean;
	}[];
	bufferViews?: {
		byteOffset?: number;
		byteLength: number;
		byteStride?: number;
	}[];
	materials?: unknown[];
	images?: unknown[];
	skins?: { joints: number[] }[];
	animations?: {
		name?: string;
		samplers: { input: number; output: number; interpolation?: string }[];
		channels: { sampler: number; target: { node?: number; path: string } }[];
		extras?: Record<string, unknown>;
	}[];
};

export type GlbFacts = {
	triangles: number;
	parts: number;
	materials: number;
	bones: number;
	/** Pieces that belong to effects. */
	effects: number;
	bytes: number;
	/** Across, deep and up, as it stands at rest. */
	size: [number, number, number] | null;
	clips: {
		name: string;
		seconds: number;
		/** What the file says, or how far its keys are apart. Null when neither tells. */
		fps: number | null;
		/** The number of its first frame, if the file says it. */
		start: number | null;
		/** Changes when the movement does, and sometimes when only the file around it did. */
		stamp: string;
		/** Only when it was asked for. */
		moves?: Moves;
	}[];
};

/** What one of an accessor's numbers takes, and what stands for 1 when it's normalized. */
const kinds: Record<
	number,
	{ bytes: number; one: number; read: (from: Buffer, at: number) => number }
> = {
	5120: { bytes: 1, one: 127, read: (from, at) => from.readInt8(at) },
	5121: { bytes: 1, one: 255, read: (from, at) => from.readUInt8(at) },
	5122: { bytes: 2, one: 32_767, read: (from, at) => from.readInt16LE(at) },
	5123: { bytes: 2, one: 65_535, read: (from, at) => from.readUInt16LE(at) },
	5125: { bytes: 4, one: 1, read: (from, at) => from.readUInt32LE(at) },
	5126: { bytes: 4, one: 1, read: (from, at) => from.readFloatLE(at) },
};
const widths: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

/** A movement is looked at this often, so it doesn't matter where its keys lie. */
const LOOKS = 60;
/** Nobody sees less than this, in studs or as a part of a turn. */
const SEEN = 0.002;

/** Where something is at each look, or null while it stays where it rests. */
export type Moves = { seconds: number; tracks: Map<string, number[][] | null> };

type Track = {
	name: string;
	path: string;
	times: number[];
	values: number[];
	isStep: boolean;
	/** Where it is without the movement. */
	rest: number[] | null;
};

const isNear = (a: number[], b: number[]) =>
	a.length === b.length &&
	a.every((value, index) => Math.abs(value - (b[index] ?? 0)) <= SEEN);

/** A turn can be written with every number the other way round. */
const isNearTurn = (a: number[], b: number[]) =>
	isNear(a, b) ||
	isNear(
		a,
		b.map((value) => -value),
	);

/** A movement from its own beginning, wherever it lies on the timeline. */
export function movesOf(seconds: number, tracks: Track[]): Moves {
	const begin = Math.min(...tracks.flatMap(({ times }) => times[0] ?? []));
	const first = Number.isFinite(begin) ? begin : 0;
	const long = Math.max(0, seconds - first);
	const many = Math.max(1, Math.round(long * LOOKS));
	const seen: Moves["tracks"] = new Map();
	for (const { name, path, times, values, isStep, rest } of tracks) {
		const width = values.length / Math.max(1, times.length);
		if (!Number.isInteger(width) || width === 0) continue;
		const isTurn = path === "rotation";
		const looks: number[][] = [];
		let at = 0;
		for (let look = 0; look <= many; look++) {
			const time = first + (look / many) * long;
			while (at < times.length - 2 && (times[at + 1] ?? 0) <= time) at++;
			const [from = 0, to = from] = [times[at], times[at + 1]];
			const share =
				to > from ? Math.min(1, Math.max(0, (time - from) / (to - from))) : 0;
			// A key that's as good as reached counts, wherever rounding put it.
			const part = isStep ? Math.floor(share + 1e-3) : share;
			const one = values.slice(at * width, (at + 1) * width);
			const next =
				times.length > at + 1
					? values.slice((at + 1) * width, (at + 2) * width)
					: one;
			const together = one.reduce((sum, v, i) => sum + v * (next[i] ?? 0), 0);
			const way = isTurn && together < 0 ? -1 : 1;
			looks.push(one.map((v, i) => v + ((next[i] ?? v) * way - v) * part));
		}
		const same = isTurn ? isNearTurn : isNear;
		const isAtRest = rest !== null && looks.every((one) => same(one, rest));
		seen.set(`${name}.${path}`, isAtRest ? null : looks);
	}
	return { seconds: long, tracks: seen };
}

/** Whether two movements look the same. What only stays where it rests doesn't count, however many tracks it has. */
export function areSame(a: Moves, b: Moves) {
	if (Math.abs(a.seconds - b.seconds) > 0.5 / LOOKS) return false;
	return [...new Set([...a.tracks.keys(), ...b.tracks.keys()])].every((key) => {
		const [one, other] = [a.tracks.get(key) ?? null, b.tracks.get(key) ?? null];
		if (one === null || other === null) return one === other;
		const same = key.endsWith(".rotation") ? isNearTurn : isNear;
		return (
			one.length === other.length &&
			one.every((look, index) => same(look, other[index] ?? []))
		);
	});
}

const HEADER = 20;
const FLOAT = 5126;
/** Fewer keys than this can be poses that happen to lie evenly. */
const ENOUGH_KEYS = 8;

/** The rate of keys that lie evenly, such as 60 for one every 1/60 second. */
export function rateOf(times: number[]): number | null {
	const [first = 0] = times;
	const last = times.at(-1) ?? 0;
	if (times.length < ENOUGH_KEYS || last <= first) return null;
	const step = (last - first) / (times.length - 1);
	const isEven = times.every(
		(time, index) => Math.abs(time - first - index * step) < step * 0.05,
	);
	const rate = 1 / step;
	const whole = Math.round(rate);
	return isEven && whole >= 12 && whole <= 240 && Math.abs(rate - whole) < 0.15
		? whole
		: null;
}

/** How large all of it is, from the corners of each mesh. A turned mesh can come out a little larger than it is. */
function sizeOf({
	nodes = [],
	meshes = [],
	accessors = [],
}: Pick<Json, "nodes" | "meshes" | "accessors">): GlbFacts["size"] {
	const box = new Box3();
	const inside = new Set(nodes.flatMap(({ children = [] }) => children));
	const walk = (index: number, above: Matrix4) => {
		const node = nodes[index];
		if (!node || node.extras?.fx) return;
		const own = new Matrix4();
		if (node.matrix) own.fromArray(node.matrix);
		else {
			own.compose(
				new Vector3(...(node.translation ?? [0, 0, 0])),
				new Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
				new Vector3(...(node.scale ?? [1, 1, 1])),
			);
		}
		own.premultiply(above);
		for (const { attributes } of meshes[node.mesh ?? -1]?.primitives ?? []) {
			const place = accessors[attributes.POSITION ?? -1] ?? { count: 0 };
			const { min, max, normalized, componentType = FLOAT } = place;
			if (!min || !max) continue;
			// Packed shapes count in whole numbers up to 65,535, which stand for 1.
			const one = normalized ? (kinds[componentType]?.one ?? 1) : 1;
			const real = (point: number[]) =>
				new Vector3(...point)
					.divideScalar(one)
					.clampScalar(
						normalized ? -1 : Number.NEGATIVE_INFINITY,
						Number.POSITIVE_INFINITY,
					);
			box.union(new Box3(real(min), real(max)).applyMatrix4(own));
		}
		for (const child of node.children ?? []) walk(child, own);
	};
	nodes.forEach((_, index) => {
		if (!inside.has(index)) walk(index, new Matrix4());
	});
	if (box.isEmpty()) return null;
	const { x, y, z } = box.getSize(new Vector3());
	return [x, z, y];
}

export async function readGlb(
	path: string,
	withMoves = false,
): Promise<GlbFacts> {
	const file = await open(path, "r");
	try {
		const head = Buffer.alloc(HEADER);
		await file.read(head, 0, HEADER, 0);
		if (
			head.toString("latin1", 0, 4) !== "glTF" ||
			head.readUInt32LE(4) !== 2
		) {
			throw new Error("This isn't a GLB file of version 2.");
		}
		const size = head.readUInt32LE(12);
		const text = Buffer.alloc(size);
		await file.read(text, 0, size, HEADER);
		const {
			nodes = [],
			meshes = [],
			accessors = [],
			bufferViews = [],
			materials = [],
			skins = [],
			animations = [],
		} = JSON.parse(text.toString("utf8")) as Json;
		const { size: bytes } = await file.stat();
		const body = HEADER + size + 8;
		const weights = meshes.map(({ primitives }) =>
			primitives.reduce((sum, { indices, attributes, mode = 4 }) => {
				const count =
					accessors[indices ?? attributes.POSITION ?? -1]?.count ?? 0;
				return sum + (mode === 4 ? Math.floor(count / 3) : 0);
			}, 0),
		);
		const shown = nodes.filter(({ mesh }) => mesh !== undefined);
		const own = shown.filter(({ extras }) => !extras?.fx);
		const clips = [];
		const timesOf = async (index: number) => {
			const {
				bufferView = -1,
				byteOffset = 0,
				count = 0,
				componentType = FLOAT,
			} = accessors[index] ?? {};
			const view = bufferViews[bufferView];
			if (!view || componentType !== FLOAT || count < ENOUGH_KEYS) return [];
			const data = Buffer.alloc(count * 4);
			await file.read(
				data,
				0,
				data.length,
				body + (view.byteOffset ?? 0) + byteOffset,
			);
			return Array.from({ length: count }, (_, at) => data.readFloatLE(at * 4));
		};
		/** All numbers of an accessor, one after the other. */
		const numbersOf = async (index: number) => {
			const {
				bufferView = -1,
				byteOffset = 0,
				count = 0,
				componentType = FLOAT,
				type = "SCALAR",
				normalized,
			} = accessors[index] ?? {};
			const view = bufferViews[bufferView];
			const kind = kinds[componentType];
			const width = widths[type];
			if (!view || !kind || !width || count === 0) return [];
			const stride = view.byteStride ?? kind.bytes * width;
			const data = Buffer.alloc((count - 1) * stride + kind.bytes * width);
			await file.read(
				data,
				0,
				data.length,
				body + (view.byteOffset ?? 0) + byteOffset,
			);
			return Array.from({ length: count * width }, (_, at) => {
				const value = kind.read(
					data,
					Math.floor(at / width) * stride + (at % width) * kind.bytes,
				);
				return normalized ? Math.max(-1, value / kind.one) : value;
			});
		};
		const restOf = (index: number | undefined, path: string) => {
			const node = nodes[index ?? -1];
			if (!node || node.matrix) return null;
			if (path === "translation") return node.translation ?? [0, 0, 0];
			if (path === "rotation") return node.rotation ?? [0, 0, 0, 1];
			return path === "scale" ? (node.scale ?? [1, 1, 1]) : null;
		};
		const tracksOf = async ({
			samplers,
			channels,
		}: Pick<
			NonNullable<Json["animations"]>[number],
			"samplers" | "channels"
		>) => {
			const known = new Map<number, number[]>();
			const read = async (index: number) => {
				const values = known.get(index) ?? (await numbersOf(index));
				known.set(index, values);
				return values;
			};
			const tracks: Track[] = [];
			for (const { sampler, target } of channels) {
				const { input, output, interpolation } = samplers[sampler] ?? {};
				if (input === undefined || output === undefined) return null;
				const times = await read(input);
				let values = await read(output);
				if (times.length === 0 || values.length % times.length > 0) return null;
				if (interpolation === "CUBICSPLINE") {
					// Each key has three: how it comes in, where it is, and how it goes out.
					const width = values.length / Math.max(1, times.length) / 3;
					values = times.flatMap((_, at) =>
						values.slice((at * 3 + 1) * width, (at * 3 + 2) * width),
					);
				}
				tracks.push({
					name: String(nodes[target.node ?? -1]?.name),
					path: target.path,
					times,
					values,
					isStep: interpolation === "STEP",
					rest: restOf(target.node, target.path),
				});
			}
			return tracks;
		};
		for (const { name = "", samplers, channels, extras = {} } of animations) {
			// Still parts can have only two keys, so the one with the most tells.
			const densest = Math.max(
				-1,
				...samplers
					.map(({ input }) => input)
					.sort(
						(a, b) => (accessors[a]?.count ?? 0) - (accessors[b]?.count ?? 0),
					)
					.slice(-1),
			);
			const said = Number(extras.fps ?? Number.NaN);
			const start = Number(extras.start ?? Number.NaN);
			const seconds = Math.max(
				0,
				...samplers.map(({ input }) => accessors[input]?.max?.[0] ?? 0),
			);
			const sum = createHash("sha1");
			const views = new Set(
				samplers.flatMap(({ input, output }) =>
					[input, output].map((one) => accessors[one]?.bufferView ?? -1),
				),
			);
			for (const view of [...views].sort((a, b) => a - b)) {
				const { byteOffset = 0, byteLength = 0 } = bufferViews[view] ?? {};
				if (byteLength === 0) continue;
				const data = Buffer.alloc(byteLength);
				await file.read(data, 0, byteLength, body + byteOffset);
				sum.update(data);
			}
			sum.update(
				channels
					.map(
						({ target }) => `${nodes[target.node ?? -1]?.name}.${target.path}`,
					)
					.sort()
					.join(),
			);
			// One that can't be read isn't the same as any other.
			const tracks = withMoves ? await tracksOf({ samplers, channels }) : null;
			const moves = tracks ? movesOf(seconds, tracks) : undefined;
			clips.push({
				name,
				seconds,
				fps: said >= 1 && said <= 240 ? said : rateOf(await timesOf(densest)),
				start: Number.isFinite(start) ? start : null,
				stamp: sum.digest("hex").slice(0, 12),
				...(moves && { moves }),
			});
		}
		return {
			triangles: own.reduce(
				(sum, { mesh }) => sum + (weights[mesh ?? -1] ?? 0),
				0,
			),
			parts: own.length,
			materials: materials.length,
			bones: new Set(skins.flatMap(({ joints }) => joints)).size,
			effects: shown.length - own.length,
			bytes,
			size: sizeOf({ nodes, meshes, accessors }),
			clips,
		};
	} finally {
		await file.close();
	}
}
