import {
	AnimationClip,
	BufferAttribute,
	BufferGeometry,
	Group,
	type KeyframeTrack,
	type Material,
	Matrix4,
	Mesh,
	Object3D,
	Quaternion,
	QuaternionKeyframeTrack,
	Vector3,
	VectorKeyframeTrack,
} from "three";
import { clamp, type Paint } from "./color";
import type { Spot } from "./ground";
import { materialOf } from "./materials";
import {
	type Place,
	type Point,
	type Shape,
	type Triangles,
	toMatrix,
} from "./shape";

/** Roblox takes 20,000 triangles for one mesh, and cuts nothing itself. */
const MOST = 18_000;

const toLight = (value: number) => {
	const one = clamp(value);
	return one <= 0.04045 ? one / 12.92 : ((one + 0.055) / 1.055) ** 2.4;
};

/** Cuts a large mesh in halves along its longest side. */
function cutUp({ places, smooth }: Triangles): number[][] {
	const middle = (index: number, axis: number) =>
		((places[index * 9 + axis] ?? 0) +
			(places[index * 9 + 3 + axis] ?? 0) +
			(places[index * 9 + 6 + axis] ?? 0)) /
		3;
	const halve = (list: number[]): number[][] => {
		if (list.length <= MOST) return [list];
		const spans = [0, 1, 2].map((axis) => {
			let [low, high] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
			for (const index of list) {
				const at = middle(index, axis);
				low = Math.min(low, at);
				high = Math.max(high, at);
			}
			return high - low;
		});
		const axis = spans.indexOf(Math.max(...spans));
		const sorted = list.toSorted((a, b) => middle(a, axis) - middle(b, axis));
		const half = sorted.length >> 1;
		return [...halve(sorted.slice(0, half)), ...halve(sorted.slice(half))];
	};
	return halve(smooth.map((_, index) => index));
}

/** One mesh for each material, with corners that lie on each other shared. */
function toGeometries(shape: Shape) {
	const made: { material: string; geometry: BufferGeometry }[] = [];
	for (const [material, group] of shape.groups) {
		const { places, colors, smooth } = group;
		if (smooth.length === 0) continue;
		const flat = new Float32Array(places.length / 3);
		const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
		/** Of every corner on a smooth surface, the triangles that meet there. */
		const meets = new Map<string, number[]>();
		const keyOf = (corner: number) =>
			`${Math.round((places[corner * 3] ?? 0) * 500)},${Math.round((places[corner * 3 + 1] ?? 0) * 500)},${Math.round((places[corner * 3 + 2] ?? 0) * 500)}`;
		smooth.forEach((surface, index) => {
			a.fromArray(places, index * 9);
			b.fromArray(places, index * 9 + 3).sub(a);
			c.fromArray(places, index * 9 + 6).sub(a);
			b.cross(c).toArray(flat, index * 3);
			if (!surface) return;
			for (let corner = 0; corner < 3; corner++) {
				const key = `${surface}|${keyOf(index * 3 + corner)}`;
				const list = meets.get(key);
				if (list) list.push(index);
				else meets.set(key, [index]);
			}
		});
		const normalAt = (index: number, corner: number) => {
			a.fromArray(flat, index * 3);
			const surface = smooth[index];
			if (!surface) return a.normalize();
			const own = a.clone().normalize();
			a.set(0, 0, 0);
			for (const other of meets.get(
				`${surface}|${keyOf(index * 3 + corner)}`,
			) ?? []) {
				b.fromArray(flat, other * 3);
				// A sharp fold stays sharp, also on a smooth surface.
				if (b.clone().normalize().dot(own) > 0.3) a.add(b);
			}
			return a.lengthSq() ? a.normalize() : a.copy(own);
		};
		for (const list of cutUp(group)) {
			const corners = new Map<string, number>();
			const [spots, normals, paints, order]: number[][] = [[], [], [], []];
			for (const index of list) {
				const three: number[] = [];
				for (let corner = 0; corner < 3; corner++) {
					const at = index * 3 + corner;
					const n = normalAt(index, corner);
					const paint = [0, 1, 2].map((axis) =>
						Math.round(clamp(colors[at * 3 + axis] ?? 0) * 255),
					);
					const key = `${keyOf(at)}|${Math.round(n.x * 100)},${Math.round(n.y * 100)},${Math.round(n.z * 100)}|${paint}`;
					let known = corners.get(key);
					if (known === undefined) {
						known = corners.size;
						corners.set(key, known);
						spots?.push(
							places[at * 3] ?? 0,
							places[at * 3 + 1] ?? 0,
							places[at * 3 + 2] ?? 0,
						);
						normals?.push(n.x, n.y, n.z);
						paints?.push(...paint.map((one) => toLight(one / 255)));
					}
					three.push(known);
				}
				if (new Set(three).size === 3) order?.push(...three);
			}
			if (!order?.length) continue;
			const geometry = new BufferGeometry();
			geometry.setAttribute(
				"position",
				new BufferAttribute(new Float32Array(spots ?? []), 3),
			);
			geometry.setAttribute(
				"normal",
				new BufferAttribute(new Float32Array(normals ?? []), 3),
			);
			geometry.setAttribute(
				"color",
				new BufferAttribute(new Float32Array(paints ?? []), 3),
			);
			geometry.setIndex(order);
			made.push({ material, geometry });
		}
	}
	return made;
}

type Joint = { move?: Point; turn?: Point; scale?: number | Point };
/** Puts a part where it is in this moment, seen from how it stands at rest. */
export type Pose = {
	(part: string, joint: Joint): void;
	/**
	 * Bends two parts so the end of the second gets to a place in the model, such as a foot on the ground. `tip` is that end,
	 * seen from the second part's own joint. `bend` is the way its knee or elbow points.
	 */
	reach(
		upper: string,
		lower: string,
		tip: Point,
		to: Point,
		bend?: Point,
	): void;
	/** Where a point of a part is right now, in the model. */
	where(part: string, point?: Point): Point;
};
type Animation = {
	/** In seconds. */
	seconds: number;
	loops?: boolean;
	/** For a walk or a run: how fast it moves over the ground, in studs a second. */
	speed?: number;
	fps?: number;
};

export type Made = {
	root: Object3D;
	clips: AnimationClip[];
	speeds: Record<string, number>;
	loops: Record<string, boolean>;
	fps: number;
};

/** What the user sees: named parts, copies of them, and movement. */
export class Model {
	readonly root = new Group();
	readonly #parts = new Map<string, Object3D>();
	readonly #forms = new Map<Shape, ReturnType<typeof toGeometries>>();
	readonly #clips: AnimationClip[] = [];
	readonly #speeds: Record<string, number> = {};
	readonly #loops: Record<string, boolean> = {};
	#fps = 30;

	constructor(readonly name = "Model") {
		this.root.name = name;
	}

	#meshes(shape: Shape, name: string, tint?: Paint) {
		let forms = this.#forms.get(shape);
		if (!forms) {
			forms = toGeometries(shape);
			this.#forms.set(shape, forms);
		}
		return forms.map(({ material, geometry }) => {
			const mesh = new Mesh(geometry, materialOf(material, tint) as Material);
			mesh.name = forms.length > 1 ? `${name} ${material}` : name;
			return mesh;
		});
	}

	/**
	 * A part with a name, as the user would call it. It moves around its own zero point, so draw a leg hanging down from there
	 * and put it `at` the hip. With a parent, it moves along, and `at` is seen from the parent.
	 */
	part(
		name: string,
		shape: Shape | null,
		{
			parent,
			effect = false,
			...place
		}: Place & {
			parent?: string;
			/** It belongs to an attack, so the user can hide it. */
			effect?: boolean;
		} = {},
	) {
		if (this.#parts.has(name))
			throw new Error(`There are two parts called “${name}”.`);
		const above = parent === undefined ? this.root : this.#parts.get(parent);
		if (!above)
			throw new Error(
				`There's no part “${parent}” for “${name}” to belong to. Add it first.`,
			);
		const joint = new Object3D();
		joint.name = name;
		toMatrix(place).decompose(joint.position, joint.quaternion, joint.scale);
		if (shape) {
			const meshes = this.#meshes(shape, name);
			for (const mesh of meshes) {
				if (meshes.length === 1) mesh.name = `${name} form`;
				if (effect) mesh.userData.fx = 1;
				joint.add(mesh);
			}
		}
		above.add(joint);
		this.#parts.set(name, joint);
		return this;
	}

	/** The same shape many times. It costs one mesh, however many there are. */
	copies(
		name: string,
		shape: Shape,
		places: (Place & { tint?: Paint })[],
		{ parent }: { parent?: string } = {},
	) {
		const group = new Group();
		group.name = name;
		places.forEach(({ tint, ...place }, index) => {
			const matrix = toMatrix(place);
			for (const mesh of this.#meshes(shape, `${name} ${index + 1}`, tint)) {
				matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
				group.add(mesh);
			}
		});
		(parent ? (this.#parts.get(parent) ?? this.root) : this.root).add(group);
		return this;
	}

	/** Copies at places a Layout found. `height` says how high the ground is there. */
	plant(
		name: string,
		shape: Shape,
		spots: Spot[],
		height: (x: number, z: number) => number = () => 0,
		tint?: (index: number) => Paint | undefined,
	) {
		return this.copies(
			name,
			shape,
			spots.map(({ x, z, turn, scale }, index) => ({
				at: [x, height(x, z), z],
				turn: [0, turn, 0],
				scale,
				tint: tint?.(index),
			})),
		);
	}

	/** A light that shines in the game. In the app, only what glows is seen. */
	light(
		at: Point,
		{
			color = "#ffd9a0",
			range = 14,
			brightness = 1.2,
		}: { color?: Paint; range?: number; brightness?: number } = {},
	) {
		const spot = new Object3D();
		spot.name = "Light";
		spot.position.set(...at);
		spot.userData = { light: { color, range, brightness } };
		this.root.add(spot);
		return this;
	}

	/** An invisible form that stops players in the game, such as a box in a tree trunk. Without any, whole meshes do. */
	solid(
		size: Point,
		{ at = [0, 0, 0], turn, round = false }: Place & { round?: boolean } = {},
	) {
		const spot = new Object3D();
		spot.name = "Solid";
		toMatrix({ at, turn }).decompose(
			spot.position,
			spot.quaternion,
			spot.scale,
		);
		spot.userData = { solid: { size, round } };
		this.root.add(spot);
		return this;
	}

	/** Where players arrive on a map. */
	spawn(at: Point) {
		const spot = new Object3D();
		spot.name = "Spawn";
		spot.position.set(...at);
		this.root.add(spot);
		return this;
	}

	/** Anything of three.js, as it is. Its materials should be named like Roblox's. */
	three(object: Object3D, clips: AnimationClip[] = []) {
		this.root.add(object);
		this.#clips.push(...clips);
		return this;
	}

	/**
	 * Movement, written as poses: `draw` gets the time from 0 to 1 and says where each part is then. What it doesn't name stays
	 * at rest.
	 */
	animate(
		name: string,
		{ seconds, loops = true, speed, fps = 30 }: Animation,
		draw: (time: number, pose: Pose) => void,
	) {
		if (!(seconds > 0)) throw new Error(`“${name}” needs a length in seconds.`);
		const frames = Math.max(1, Math.round(seconds * fps));
		const rest = new Map(
			[...this.#parts].map(([part, one]) => [
				part,
				{
					position: one.position.clone(),
					quaternion: one.quaternion.clone(),
					scale: one.scale.clone(),
				},
			]),
		);
		const settle = () => {
			for (const [part, one] of this.#parts) {
				const own = rest.get(part);
				if (!own) continue;
				one.position.copy(own.position);
				one.quaternion.copy(own.quaternion);
				one.scale.copy(own.scale);
			}
		};
		const find = (part: string) => {
			const one = this.#parts.get(part);
			if (!one)
				throw new Error(
					`“${name}” moves “${part}”, but there's no such part. There are: ${[...this.#parts.keys()].join(", ")}.`,
				);
			return one;
		};
		const pose = ((part, { move, turn, scale }) => {
			const one = find(part);
			const own = rest.get(part) as {
				position: Vector3;
				quaternion: Quaternion;
				scale: Vector3;
			};
			const by = new Vector3();
			const [spin, size] = [new Quaternion(), new Vector3()];
			toMatrix({ at: move, turn, scale }).decompose(by, spin, size);
			one.position.copy(own.position).add(by);
			one.quaternion.copy(own.quaternion).multiply(spin);
			one.scale.copy(own.scale).multiply(size);
		}) as Pose;
		pose.where = (part, point = [0, 0, 0]) => {
			this.root.updateMatrixWorld(true);
			return new Vector3(...point)
				.applyMatrix4(find(part).matrixWorld)
				.toArray() as Point;
		};
		pose.reach = (upperName, lowerName, tip, to, bend = [0, 0, -1]) => {
			const [upper, lower] = [find(upperName), find(lowerName)];
			if (lower.parent !== upper || !upper.parent)
				throw new Error(
					`To reach, “${lowerName}” has to belong to “${upperName}”.`,
				);
			this.root.updateMatrixWorld(true);
			const into = new Matrix4().copy(upper.parent.matrixWorld).invert();
			const goal = new Vector3(...to).applyMatrix4(into).sub(upper.position);
			const way = new Vector3(...bend).transformDirection(into);
			const [first, second] = [lower.position.clone(), new Vector3(...tip)];
			const [a, b] = [first.length(), second.length()];
			const far = clamp(
				goal.length(),
				Math.abs(a - b) + 0.001,
				(a + b) * 0.9995,
			);
			goal.setLength(far);
			const forward = goal.clone().normalize();
			way.addScaledVector(forward, -way.dot(forward));
			if (way.lengthSq() < 1e-8) way.set(1, 0, 0).cross(forward);
			way.normalize();
			const along = (a * a + far * far - b * b) / (2 * far);
			const knee = forward
				.clone()
				.multiplyScalar(along)
				.addScaledVector(way, Math.sqrt(Math.max(0, a * a - along * along)));
			/** The turn that takes one pair of directions to another, so nothing spins around itself. */
			const face = (main: Vector3, aside: Vector3) => {
				const x = main.clone().normalize();
				const z = x.clone().cross(aside).normalize();
				return new Quaternion().setFromRotationMatrix(
					new Matrix4().makeBasis(x, z.clone().cross(x), z),
				);
			};
			const own = rest.get(upperName)?.quaternion ?? new Quaternion();
			const side = new Vector3(...bend).applyQuaternion(own.clone().invert());
			const from = face(first, side);
			upper.quaternion.copy(face(knee, way)).multiply(from.invert());
			const left = goal
				.clone()
				.sub(knee)
				.applyQuaternion(upper.quaternion.clone().invert());
			const wayIn = way
				.clone()
				.applyQuaternion(upper.quaternion.clone().invert());
			lower.quaternion
				.copy(face(left, wayIn))
				.multiply(face(second, side).invert());
		};
		const tracks = new Map<
			string,
			{ position: number[]; quaternion: number[]; scale: number[] }
		>();
		const times: number[] = [];
		for (let frame = 0; frame <= frames; frame++) {
			settle();
			// The end of a loop is its beginning.
			draw(loops && frame === frames ? 0 : frame / frames, pose);
			times.push(frame / fps);
			for (const [part, one] of this.#parts) {
				let track = tracks.get(part);
				if (!track) {
					track = { position: [], quaternion: [], scale: [] };
					tracks.set(part, track);
				}
				const before = track.quaternion.slice(-4);
				const now = one.quaternion.toArray() as number[];
				// The short way around.
				const isFar =
					before.length > 0 &&
					now.reduce(
						(sum, value, axis) => sum + value * (before[axis] ?? 0),
						0,
					) < 0;
				track.position.push(...one.position.toArray());
				track.quaternion.push(...(isFar ? now.map((value) => -value) : now));
				track.scale.push(...one.scale.toArray());
			}
		}
		settle();
		const list: KeyframeTrack[] = [];
		for (const [part, track] of tracks) {
			const own = rest.get(part);
			if (!own) continue;
			const moves = (values: number[], still: number[]) =>
				values.some(
					(value, index) =>
						Math.abs(value - (still[index % still.length] ?? 0)) > 1e-5,
				);
			if (
				[...track.position, ...track.quaternion, ...track.scale].some(
					(value) => !Number.isFinite(value),
				)
			) {
				throw new Error(
					`“${name}” puts “${part}” nowhere. Look for a division by zero.`,
				);
			}
			if (moves(track.position, own.position.toArray()))
				list.push(
					new VectorKeyframeTrack(`${part}.position`, times, track.position),
				);
			if (moves(track.quaternion, own.quaternion.toArray() as number[]))
				list.push(
					new QuaternionKeyframeTrack(
						`${part}.quaternion`,
						times,
						track.quaternion,
					),
				);
			if (moves(track.scale, own.scale.toArray()))
				list.push(new VectorKeyframeTrack(`${part}.scale`, times, track.scale));
		}
		if (list.length === 0) throw new Error(`Nothing moves in “${name}”.`);
		const clip = new AnimationClip(name, times.at(-1), list);
		for (const track of list)
			track.name = track.name.replace(
				/^(.*)\.(\w+)$/,
				(_, part, what) => `${this.#parts.get(part)?.uuid}.${what}`,
			);
		this.#clips.push(clip);
		if (speed) this.#speeds[name] = speed;
		this.#loops[name] = loops;
		this.#fps = fps;
		return this;
	}

	made(): Made {
		return {
			root: this.root,
			clips: this.#clips,
			speeds: this.#speeds,
			loops: this.#loops,
			fps: this.#fps,
		};
	}
}
