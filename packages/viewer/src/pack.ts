import { inRoblox, robloxMaterials } from "@kubyx-studio/modeling/materials";
import {
	type AnimationClip,
	AnimationMixer,
	Box3,
	BufferAttribute,
	BufferGeometry,
	Matrix4,
	Mesh,
	MeshBasicMaterial,
	MeshStandardMaterial,
	type Object3D,
	PropertyBinding,
	Quaternion,
	Scene,
	SkinnedMesh,
	Vector3,
} from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import type { Plan, Spot } from "./plan";
import { loadModel } from "./stage";

// Takes a shown model apart for Roblox. Every different mesh goes up once, in one file. Where each copy stands, its color, its
// material and how it moves are written down, and Studio puts it together again. Roblox itself would lose all of that.

/** Roblox takes this many triangles for one mesh. */
const MOST = 20_000;

const round = (value: number, by = 10_000) => Math.round(value * by) / by || 0;
/** Half a turn around the vertical, because the front of a glTF looks the other way. */
const toSpot = (matrix: Matrix4, center = new Vector3()): Spot => {
	const [place, turn, scale] = [new Vector3(), new Quaternion(), new Vector3()];
	matrix.decompose(place, turn, scale);
	const at = center.clone().applyMatrix4(matrix);
	return [-at.x, at.y, -at.z, -turn.x, turn.y, -turn.z, turn.w].map((one) =>
		round(one),
	);
};
const toSrgb = (value: number) => {
	const one = Math.min(1, Math.max(0, value));
	return one <= 0.0031308 ? one * 12.92 : 1.055 * one ** (1 / 2.4) - 0.055;
};

/** The closest thing Roblox has. A material that's called like one of Roblox's is that one. */
function lookOf(material: MeshStandardMaterial | MeshBasicMaterial) {
	const { name, color, opacity, transparent } = material;
	const known = inRoblox(name);
	const words = name.toLowerCase().replace(/[^a-z]/g, "");
	const found = [...robloxMaterials]
		.sort((a, b) => b.length - a.length)
		.find((one) => one.length > 3 && words.includes(one.toLowerCase()));
	const isKnown =
		known.material === name ||
		["Water", "Foam", "Smoke", "Glow"].includes(name);
	const glows =
		material instanceof MeshBasicMaterial ||
		(material.emissiveIntensity > 0 &&
			material.emissive.getHex() > 0 &&
			!material.emissiveMap);
	const isMetal =
		material instanceof MeshStandardMaterial && material.metalness > 0.5;
	const paint =
		glows && material instanceof MeshStandardMaterial
			? material.emissive
			: color;
	return {
		material: isKnown
			? known.material
			: glows
				? "Neon"
				: (found ?? (isMetal ? "Metal" : "SmoothPlastic")),
		color: [paint.r, paint.g, paint.b].map((one) => round(toSrgb(one), 1000)),
		transparency: isKnown
			? known.transparency
			: transparent
				? round(1 - opacity, 100)
				: 0,
		castsShadow: isKnown ? known.castsShadow : !glows,
		isThin: material.side === 2,
	};
}

/** A mesh as Roblox reads it: around its own middle, with the colors as they're written and not as light. */
function toUpload(source: BufferGeometry, isMirrored: boolean) {
	const box = new Box3().setFromBufferAttribute(
		source.getAttribute("position") as BufferAttribute,
	);
	const center = box.getCenter(new Vector3());
	const made = new BufferGeometry();
	const count = source.getAttribute("position").count;
	const read = (name: string, size: number) => {
		const from = source.getAttribute(name);
		if (!from) return undefined;
		const list = new Float32Array(count * size);
		for (let index = 0; index < count; index++) {
			for (let axis = 0; axis < size; axis++)
				list[index * size + axis] = from.getComponent(index, axis);
		}
		return list;
	};
	const places = read("position", 3) ?? new Float32Array();
	const normals = read("normal", 3);
	const colors = read("color", 3);
	const pictures = read("uv", 2);
	for (let index = 0; index < places.length; index += 3) {
		const [x = 0, y = 0, z = 0] = places.subarray(index, index + 3);
		const side = isMirrored ? -1 : 1;
		places.set([(x - center.x) * side, y - center.y, z - center.z], index);
		if (normals) {
			const own = new Vector3(
				(normals[index] ?? 0) * side,
				normals[index + 1],
				normals[index + 2],
			);
			if (own.lengthSq() < 1e-9) own.set(0, 1, 0);
			normals.set(own.normalize().toArray(), index);
		}
	}
	made.setAttribute("position", new BufferAttribute(places, 3));
	if (normals) made.setAttribute("normal", new BufferAttribute(normals, 3));
	if (colors)
		made.setAttribute("color", new BufferAttribute(colors.map(toSrgb), 3));
	if (pictures) made.setAttribute("uv", new BufferAttribute(pictures, 2));
	const order = source.index
		? Array.from(source.index.array)
		: Array.from({ length: count }, (_, index) => index);
	if (isMirrored) {
		for (let index = 0; index < order.length; index += 3) {
			const kept = order[index] as number;
			order[index] = order[index + 1] as number;
			order[index + 1] = kept;
		}
	}
	made.setIndex(order);
	if (!normals) made.computeVertexNormals();
	return { made, center, size: box.getSize(new Vector3()) };
}

/** Everything that an animation moves, the ones above first. */
function jointsOf(root: Object3D, clips: AnimationClip[]) {
	const moved = new Set<Object3D>();
	for (const { tracks } of clips) {
		for (const { name } of tracks) {
			const { nodeName } = PropertyBinding.parseTrackName(name);
			const node = PropertyBinding.findNode(root, nodeName) as
				| Object3D
				| undefined;
			if (node) moved.add(node);
		}
	}
	const joints: Object3D[] = [];
	root.traverse((one) => {
		if (moved.has(one)) joints.push(one);
	});
	return joints;
}

const above = (one: Object3D, joints: Object3D[]) => {
	for (let at: Object3D | null = one; at; at = at.parent) {
		const index = joints.indexOf(at);
		if (index >= 0) return index;
	}
	return null;
};

export async function pack(
	url: string,
	decoder: string,
	loops: Record<string, boolean>,
): Promise<{ file: string; plan: Plan }> {
	const { scene, animations } = await loadModel(url, decoder);
	const plan: Plan = {
		meshes: [],
		looks: [],
		parts: [],
		lights: [],
		solids: [],
		spawns: [],
		joints: [],
		clips: [],
		problems: [],
	};
	scene.updateMatrixWorld(true);
	const joints = jointsOf(scene, animations);
	const upload = new Scene();
	const known = new Map<string, { index: number; center: Vector3 }>();
	const looks = new Map<string, number>();
	const heavy: string[] = [];
	let isSkinned = false;
	scene.traverse((one) => {
		const { light, solid } = one.userData;
		if (light) {
			const { color = "#ffffff", range = 14, brightness = 1 } = light;
			const own =
				typeof color === "string"
					? new MeshBasicMaterial({ color }).color.getRGB(
							{ r: 0, g: 0, b: 0 },
							"srgb",
						)
					: { r: color[0], g: color[1], b: color[2] };
			plan.lights.push({
				at: toSpot(one.matrixWorld),
				color: [own.r, own.g, own.b].map((value) => round(value, 1000)),
				range,
				brightness,
			});
		}
		if (solid)
			plan.solids.push({
				at: toSpot(one.matrixWorld),
				size: solid.size,
				isRound: solid.round === true,
			});
		if (one.name.replace(/[_\d.\s]+$/, "") === "Spawn")
			plan.spawns.push(toSpot(one.matrixWorld));
		if (!(one instanceof Mesh)) return;
		if (one instanceof SkinnedMesh) {
			isSkinned = true;
			return;
		}
		const material = [one.material].flat()[0] as MeshStandardMaterial;
		const isMirrored = one.matrixWorld.determinant() < 0;
		const key = `${one.geometry.uuid} ${isMirrored} ${material.map?.uuid ?? ""}`;
		let own = known.get(key);
		if (!own) {
			const { made, center, size } = toUpload(one.geometry, isMirrored);
			const triangles = Math.floor((made.index?.count ?? 0) / 3);
			if (triangles > MOST) heavy.push(one.name);
			const mesh = new Mesh(
				made,
				new MeshStandardMaterial({
					vertexColors: made.hasAttribute("color"),
					map: material.map,
				}),
			);
			mesh.name = `m${plan.meshes.length}`;
			upload.add(mesh);
			own = { index: plan.meshes.length, center };
			known.set(key, own);
			plan.meshes.push({
				size: size.toArray().map((value) => round(value)),
				triangles,
				hasPicture: material.map !== null && material.map !== undefined,
			});
		}
		const look = lookOf(material);
		const named = JSON.stringify(look);
		const index = looks.get(named) ?? plan.looks.push(look) - 1;
		looks.set(named, index);
		const [place, turn, scale] = [
			new Vector3(),
			new Quaternion(),
			new Vector3(),
		];
		const matrix = one.matrixWorld.clone();
		// The mesh itself is mirrored already.
		if (isMirrored) matrix.multiply(new Matrix4().makeScale(-1, 1, 1));
		matrix.decompose(place, turn, scale);
		const center = own.center.clone();
		if (isMirrored) center.x *= -1;
		plan.parts.push({
			// The app adds this word when a part has only one form.
			name: one.name.replace(/[ _]form$/, "").replaceAll("_", " ") || "Part",
			mesh: own.index,
			look: index,
			at: toSpot(matrix, center),
			scale: scale.toArray().map((value) => round(Math.abs(value))),
			joint: above(one, joints),
		});
	});
	if (isSkinned) {
		throw new Error(
			"It has bones that bend its skin, and those can't go this way. Use the Project's own export, or import the .fbx or .glb with Studio's 3D Importer.",
		);
	}
	if (heavy.length > 0) {
		throw new Error(
			`Roblox takes at most 20,000 triangles for one mesh. Split these first: ${heavy.slice(0, 8).join(", ")}.`,
		);
	}
	if (plan.parts.length === 0) throw new Error("There's nothing in it.");

	const rest = joints.map((one) => one.matrixWorld.clone());
	const parents = joints.map((one) =>
		one.parent ? above(one.parent, joints) : null,
	);
	joints.forEach((one, index) => {
		plan.joints.push({
			name: one.name.replaceAll("_", " ") || `Joint ${index + 1}`,
			parent: parents[index] ?? null,
			at: toSpot(rest[index] as Matrix4),
		});
	});
	/** Where a joint is, seen from the one above it, without how large it is. */
	const local = (all: Matrix4[], index: number) => {
		const plain = (matrix: Matrix4 | undefined) => {
			const [place, turn] = [new Vector3(), new Quaternion()];
			matrix?.decompose(place, turn, new Vector3());
			return new Matrix4().compose(place, turn, new Vector3(1, 1, 1));
		};
		const parent = parents[index];
		return (
			parent === null || parent === undefined
				? new Matrix4()
				: plain(all[parent]).invert()
		).multiply(plain(all[index]));
	};
	const still = joints.map((_, index) => local(rest, index).invert());
	const mixer = new AnimationMixer(scene);
	let grows = false;
	for (const clip of animations) {
		const action = mixer.clipAction(clip).play();
		const fps = clip.duration > 5 ? 15 : 30;
		const count = Math.max(1, Math.round(clip.duration * fps));
		const frames: Plan["clips"][number]["frames"] = [];
		for (let frame = 0; frame <= count; frame++) {
			// The very end of a clip would jump back to its beginning.
			const time = (frame / count) * clip.duration;
			mixer.setTime(Math.min(time, clip.duration - 1e-4));
			scene.updateMatrixWorld(true);
			const now = joints.map((one) => one.matrixWorld);
			grows ||= joints.some(
				({ scale }) =>
					Math.abs(scale.x - 1) > 0.02 || Math.abs(scale.y - 1) > 0.02,
			);
			frames.push({
				time: round(time),
				poses: joints.map((_, index) => {
					const by = (still[index] as Matrix4)
						.clone()
						.multiply(local(now, index));
					return [index, ...toSpot(by)] as [number, ...Spot];
				}),
			});
		}
		plan.clips.push({
			name: clip.name,
			loops: loops[clip.name] ?? true,
			frames,
		});
		action.stop();
	}
	if (grows)
		plan.problems.push(
			"Some parts change their size in an animation. Roblox can't do that with joints, so they keep their size.",
		);
	const data = (await new GLTFExporter().parseAsync(upload, {
		binary: true,
	})) as ArrayBuffer;
	const file = await new Promise<string>((done, failed) => {
		const reader = new FileReader();
		reader.onload = () => done(String(reader.result).split(",")[1] ?? "");
		reader.onerror = () => failed(reader.error);
		reader.readAsDataURL(new Blob([data]));
	});
	return { file, plan };
}
