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
	}[];
	bufferViews?: { byteOffset?: number; byteLength: number }[];
	materials?: unknown[];
	images?: unknown[];
	skins?: { joints: number[] }[];
	animations?: {
		name?: string;
		samplers: { input: number; output: number }[];
		channels: { target: { node?: number; path: string } }[];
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
		/** Changes when the movement does. */
		stamp: string;
	}[];
};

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
			const { min, max } = accessors[attributes.POSITION ?? -1] ?? {};
			if (!min || !max) continue;
			box.union(
				new Box3(new Vector3(...min), new Vector3(...max)).applyMatrix4(own),
			);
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

export async function readGlb(path: string): Promise<GlbFacts> {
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
			clips.push({
				name,
				seconds: Math.max(
					0,
					...samplers.map(({ input }) => accessors[input]?.max?.[0] ?? 0),
				),
				fps: said >= 1 && said <= 240 ? said : rateOf(await timesOf(densest)),
				start: Number.isFinite(start) ? start : null,
				stamp: sum.digest("hex").slice(0, 12),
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
