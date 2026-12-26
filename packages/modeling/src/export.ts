import {
	type AnimationClip,
	Box3,
	Group,
	InstancedMesh,
	Matrix4,
	Mesh,
	MeshBasicMaterial,
	MeshStandardMaterial,
	type Object3D,
	Scene,
	Vector3,
} from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { type Made, Model } from "./model";
import { Shape } from "./shape";

/** The exporter was written for a browser. */
class Reader {
	result: unknown = null;
	onloadend: (() => void) | null = null;
	readAsArrayBuffer(blob: Blob) {
		void blob.arrayBuffer().then((data) => this.#done(data));
	}
	readAsDataURL(blob: Blob) {
		void blob
			.arrayBuffer()
			.then((data) =>
				this.#done(
					`data:${blob.type};base64,${Buffer.from(data).toString("base64")}`,
				),
			);
	}
	#done(result: unknown) {
		this.result = result;
		this.onloadend?.();
	}
}

const isObject = (value: unknown): value is Object3D =>
	typeof value === "object" && value !== null && "isObject3D" in value;

/** What a script gave back, whichever way it was written. */
export async function toMade(given: unknown): Promise<Made> {
	const value = await (typeof given === "function" ? given() : given);
	if (value instanceof Model) return value.made();
	if (value instanceof Shape) return new Model().part("Model", value).made();
	const plain = { speeds: {}, loops: {}, fps: 30 };
	if (isObject(value))
		return { ...plain, root: value, clips: value.animations };
	const { scene, animations = [] } = (value ?? {}) as {
		scene?: unknown;
		animations?: AnimationClip[];
	};
	if (isObject(scene)) return { ...plain, root: scene, clips: animations };
	throw new Error(
		"The script has to `export default` a Model, a Shape or an object of three.js, or a function that gives one back.",
	);
}

export type Written = {
	size: [number, number, number];
	floor: number;
	problems: string[];
	notes: string[];
};

/** Writes a GLB as the app and Roblox expect it: in studs, with the front along +Z. */
export async function toGlb({
	root,
	clips,
}: Made): Promise<{ data: Uint8Array } & Written> {
	const problems: string[] = [];
	const notes: string[] = [];
	const lost = new Set<string>();
	const batches: InstancedMesh[] = [];
	const heavy: string[] = [];
	root.updateMatrixWorld(true);
	let [copies, triangles] = [0, 0];
	root.traverse((one) => {
		if (one instanceof InstancedMesh) batches.push(one);
		if (!(one instanceof Mesh)) return;
		copies++;
		const count =
			(one.geometry.index?.count ??
				one.geometry.getAttribute("position")?.count ??
				0) / 3;
		triangles += count;
		if (count > 20_000)
			heavy.push(
				`${one.name || "a mesh"} (${Math.round(count).toLocaleString("en-US")})`,
			);
		for (const material of [one.material].flat()) {
			if (
				!(
					material instanceof MeshStandardMaterial ||
					material instanceof MeshBasicMaterial
				)
			)
				lost.add(material.type);
			else if ("map" in material && material.map) lost.add("a texture");
		}
	});
	// Roblox knows no batches, and the user comments on single things.
	for (const batch of batches) {
		const group = new Group();
		group.name = batch.name;
		const matrix = new Matrix4();
		for (let index = 0; index < batch.count; index++) {
			batch.getMatrixAt(index, matrix);
			const mesh = new Mesh(batch.geometry, batch.material);
			mesh.name = `${batch.name || "Copy"} ${index + 1}`;
			matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
			group.add(mesh);
		}
		group.applyMatrix4(batch.matrix);
		batch.parent?.add(group);
		batch.removeFromParent();
	}
	if (heavy.length > 0)
		problems.push(
			`Roblox takes at most 20,000 triangles for one mesh. Too many: ${heavy.slice(0, 6).join(", ")}.`,
		);
	if (lost.has("a texture"))
		problems.push(
			"Textures aren't carried over yet. Use colors on the shape instead.",
		);
	lost.delete("a texture");
	if (lost.size > 0)
		problems.push(
			`${[...lost].join(", ")} can't leave three.js. Use MeshStandardMaterial, or the library's own materials.`,
		);
	const box = new Box3().setFromObject(root, true);
	if (box.isEmpty()) throw new Error("The model is empty.");
	const size = box.getSize(new Vector3());
	if (![size.x, size.y, size.z].every(Number.isFinite))
		throw new Error("Some places aren't numbers. Look for a division by zero.");
	if (copies > 6000)
		notes.push(
			`It has ${copies.toLocaleString("en-US")} pieces. More than about 5,000 slow phones down: put small things that stand together into one shape.`,
		);
	if (triangles > 1_500_000)
		notes.push(
			`${Math.round(triangles).toLocaleString("en-US")} triangles are on screen when all of it is seen. Phones stay fast below about 1,000,000.`,
		);
	const scene = new Scene();
	const turned = new Group();
	turned.name = `${root.name || "Model"} front`;
	turned.rotation.y = Math.PI;
	turned.add(root);
	scene.add(turned);
	(globalThis as { FileReader?: unknown }).FileReader ??= Reader;
	const data = (await new GLTFExporter().parseAsync(scene, {
		binary: true,
		animations: clips,
		onlyVisible: true,
	})) as ArrayBuffer;
	const round = (value: number) => Math.round(value * 1000) / 1000;
	return {
		data: new Uint8Array(data),
		// As in Blender: across, deep and up.
		size: [round(size.x), round(size.z), round(size.y)],
		floor: round(box.min.y),
		problems,
		notes,
	};
}
