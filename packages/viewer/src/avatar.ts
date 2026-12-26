import {
	CanvasTexture,
	Group,
	type Material,
	Mesh,
	MeshStandardMaterial,
	PlaneGeometry,
	SRGBColorSpace,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

// A Roblox character in its classic size: 5 studs tall, 4 wide with its arms. It's made here, so nothing has to be downloaded.

export const HEIGHT = 5;

const SKIN = 0xd9cfc4;
const SHIRT = 0x6f6b80;
const LEGS = 0x3d3b46;

function face() {
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 128;
	const context = canvas.getContext("2d");
	if (context) {
		context.fillStyle = "#26242b";
		for (const x of [42, 86]) {
			context.beginPath();
			context.ellipse(x, 52, 7, 11, 0, 0, Math.PI * 2);
			context.fill();
		}
		context.strokeStyle = "#26242b";
		context.lineWidth = 6;
		context.lineCap = "round";
		context.beginPath();
		context.arc(64, 66, 24, 0.22 * Math.PI, 0.78 * Math.PI);
		context.stroke();
	}
	const texture = new CanvasTexture(canvas);
	texture.colorSpace = SRGBColorSpace;
	return texture;
}

const swing = (value: number, to: number, seconds: number, pace: number) =>
	value + (to - value) * (1 - Math.exp(-pace * seconds));

export class Avatar {
	/** Its feet are at 0, and it looks along -Z. */
	readonly group = new Group();
	readonly #arms: [Group, Group];
	readonly #legs: [Group, Group];
	readonly #body = new Group();
	readonly #head = new Group();
	#phase = 0;
	#time = 0;

	constructor() {
		const color = (value: number) =>
			new MeshStandardMaterial({ color: value, roughness: 0.75 });
		const [skin, shirt, trousers] = [color(SKIN), color(SHIRT), color(LEGS)];
		const box = (
			[w, h, d]: [number, number, number],
			material: Material,
			y = 0,
		) => {
			const mesh = new Mesh(
				new RoundedBoxGeometry(w - 0.03, h - 0.02, d - 0.03, 3, 0.09),
				material,
			);
			mesh.position.y = y;
			mesh.castShadow = true;
			return mesh;
		};
		const limb = (
			x: number,
			y: number,
			material: Material,
			hand?: Material,
		) => {
			const joint = new Group();
			joint.position.set(x, y, 0);
			if (hand) {
				joint.add(box([1, 1.35, 1], material, -0.45));
				joint.add(box([0.98, 0.72, 0.98], hand, -1.42));
			} else joint.add(box([1, 2, 1], material, -1));
			return joint;
		};
		this.#body.add(box([2, 2, 1], shirt, 3));
		this.#head.position.y = 4;
		const head = new Mesh(
			new RoundedBoxGeometry(1.22, 1.1, 1.22, 6, 0.34),
			skin,
		);
		head.position.y = 0.52;
		head.castShadow = true;
		const front = new Mesh(
			new PlaneGeometry(0.95, 0.95),
			new MeshStandardMaterial({
				map: face(),
				transparent: true,
				roughness: 0.8,
				polygonOffset: true,
				polygonOffsetFactor: -2,
			}),
		);
		front.position.set(0, 0.52, -0.614);
		front.rotation.y = Math.PI;
		this.#head.add(head, front);
		this.#arms = [limb(-1.5, 3.8, shirt, skin), limb(1.5, 3.8, shirt, skin)];
		this.#legs = [limb(-0.5, 2, trousers), limb(0.5, 2, trousers)];
		this.#body.add(...this.#arms, this.#head);
		this.group.add(this.#body, ...this.#legs);
	}

	/** Moves its arms and legs. `speed` is in studs a second. */
	update(seconds: number, speed: number, isInAir: boolean) {
		this.#time += seconds;
		const isMoving = speed > 0.5 && !isInAir;
		// One step each 3.4 studs or so, like the real walk.
		this.#phase += (speed / 3.4) * Math.PI * seconds;
		const reach = isMoving ? Math.min(0.95, 0.35 + speed / 28) : 0;
		const wave = Math.sin(this.#phase) * reach;
		const breath = Math.sin(this.#time * 1.7) * 0.03;
		for (const [index, side] of [-1, 1].entries()) {
			const leg = this.#legs[index] as Group;
			const arm = this.#arms[index] as Group;
			leg.rotation.x = swing(
				leg.rotation.x,
				isInAir ? side * 0.25 : wave * side,
				seconds,
				18,
			);
			arm.rotation.x = swing(
				arm.rotation.x,
				isInAir ? 2.7 : -wave * side * 0.9 + (isMoving ? 0 : breath),
				seconds,
				isInAir ? 12 : 18,
			);
			arm.rotation.z = side * (0.03 + Math.abs(breath));
		}
		this.#body.position.y = isMoving
			? Math.abs(Math.cos(this.#phase)) * 0.1
			: breath * 0.6;
		this.#body.rotation.x = swing(
			this.#body.rotation.x,
			isMoving ? -Math.min(0.1, speed / 260) : 0,
			seconds,
			8,
		);
		this.#head.rotation.y = isMoving ? 0 : Math.sin(this.#time * 0.6) * 0.16;
	}

	dispose() {
		this.group.traverse((one) => {
			if (!(one instanceof Mesh)) return;
			one.geometry.dispose();
			const material = one.material as MeshStandardMaterial;
			material.map?.dispose();
			material.dispose();
		});
		this.group.removeFromParent();
	}
}
