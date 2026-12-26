import {
	Box3,
	BufferAttribute,
	BufferGeometry,
	Line3,
	type Mesh,
	type Object3D,
	type PerspectiveCamera,
	Ray,
	Vector3,
} from "three";
import { MeshBVH } from "three-mesh-bvh";
import { Avatar, HEIGHT } from "./avatar";

// Walks through a map the way a Roblox character does, with Roblox's own numbers: 16 studs a second, jumps 7.2 studs high.

const SPEED = 16;
const GRAVITY = 196.2;
const JUMP = Math.sqrt(2 * GRAVITY * 7.2);
/** Its legs hold it above the ground, so it goes up stairs by itself. */
const LEGS = 2;
const RADIUS = 0.95;
const STEP = 1 / 120;
const NEAREST = 0.6;
const FURTHEST = 80;

/** Every solid triangle of the map in one shape that's quick to search. */
function solidOf(root: Object3D) {
	const parts: { mesh: Mesh; count: number }[] = [];
	let total = 0;
	root.updateWorldMatrix(true, true);
	root.traverseVisible((one) => {
		const mesh = one as Mesh;
		const place = mesh.isMesh && mesh.geometry.getAttribute("position");
		if (!place) return;
		const count = mesh.geometry.index?.count ?? place.count;
		parts.push({ mesh, count });
		total += count;
	});
	const points = new Float32Array(total * 3);
	const corner = new Vector3();
	let at = 0;
	for (const { mesh, count } of parts) {
		const place = mesh.geometry.getAttribute("position");
		const { index } = mesh.geometry;
		for (let i = 0; i < count; i++) {
			corner
				.fromBufferAttribute(place, index ? index.getX(i) : i)
				.applyMatrix4(mesh.matrixWorld)
				.toArray(points, at);
			at += 3;
		}
	}
	const geometry = new BufferGeometry();
	geometry.setAttribute("position", new BufferAttribute(points, 3));
	return new MeshBVH(geometry);
}

export class Walker {
	readonly avatar = new Avatar();
	readonly #solid: MeshBVH;
	readonly #bounds: Box3;
	readonly #start: Vector3;
	readonly #feet = new Vector3();
	readonly #speed = new Vector3();
	readonly #keys = new Set<string>();
	#isOnGround = false;
	#turn = 0;
	#yaw = 0;
	#pitch = -0.32;
	#distance = 14;
	#left = 0;

	constructor(root: Object3D, bounds: Box3) {
		this.#solid = solidOf(root);
		this.#bounds = bounds;
		this.#start = this.#findStart(root);
		this.reset();
	}

	/** How many triangles it can bump into. */
	get triangles() {
		return (this.#solid.geometry.index?.count ?? 0) / 3;
	}

	get position() {
		return this.#feet;
	}

	reset() {
		this.#feet.copy(this.#start);
		this.#speed.set(0, 0, 0);
	}

	key(code: string, isDown: boolean) {
		if (isDown) this.#keys.add(code);
		else this.#keys.delete(code);
	}

	/** Nothing is pressed anymore, such as when the mouse was let go. */
	release() {
		this.#keys.clear();
	}

	look(x: number, y: number) {
		this.#yaw -= x * 0.0026;
		this.#pitch = Math.min(1.35, Math.max(-1.4, this.#pitch - y * 0.0026));
	}

	zoom(by: number) {
		this.#distance = Math.min(
			FURTHEST,
			Math.max(NEAREST, this.#distance * Math.exp(by * 0.0012)),
		);
	}

	/** Below one stud, you look through its eyes. */
	get isFirstPerson() {
		return this.#distance < 1;
	}

	#down(from: Vector3, reach: number) {
		const hit = this.#solid.raycastFirst(
			new Ray(from, new Vector3(0, -1, 0)),
			2,
		);
		return hit && hit.distance <= reach ? hit : null;
	}

	/** A place called "Spawn", or the ground nearest to the middle. */
	#findStart(root: Object3D) {
		const { min, max } = this.#bounds;
		let named: Vector3 | undefined;
		root.traverse((one) => {
			if (named || !/spawn/i.test(one.name)) return;
			named = one.getWorldPosition(new Vector3());
		});
		if (named) {
			const ground = this.#down(named.clone().setY(named.y + 3), 40);
			return ground ? ground.point.clone() : named;
		}
		const middle = this.#bounds.getCenter(new Vector3());
		const most = Math.max(max.x - min.x, max.z - min.z) / 2;
		for (let ring = 0; ring <= 12; ring++) {
			for (let step = 0; step < Math.max(1, ring * 6); step++) {
				const angle = (step / Math.max(1, ring * 6)) * Math.PI * 2;
				const reach = (ring / 12) * most;
				const hit = this.#down(
					new Vector3(
						middle.x + Math.cos(angle) * reach,
						max.y + 5,
						middle.z + Math.sin(angle) * reach,
					),
					Number.POSITIVE_INFINITY,
				);
				if (hit?.face && Math.abs(hit.face.normal.y) > 0.7) {
					return hit.point.clone();
				}
			}
		}
		return new Vector3(middle.x, max.y + 1, middle.z);
	}

	#move(seconds: number) {
		const held = (...codes: string[]) =>
			codes.some((code) => this.#keys.has(code)) ? 1 : 0;
		const ahead = held("KeyW", "ArrowUp") - held("KeyS", "ArrowDown");
		const aside = held("KeyD", "ArrowRight") - held("KeyA", "ArrowLeft");
		const wish = new Vector3(aside, 0, -ahead);
		if (wish.lengthSq() > 0) {
			wish.normalize().applyAxisAngle(new Vector3(0, 1, 0), this.#yaw);
			const to = Math.atan2(-wish.x, -wish.z);
			const apart = Math.atan2(
				Math.sin(to - this.#turn),
				Math.cos(to - this.#turn),
			);
			this.#turn += apart * (1 - Math.exp(-14 * seconds));
		}
		if (this.isFirstPerson) this.#turn = this.#yaw;
		const pace = SPEED * (held("ShiftLeft", "ShiftRight") ? 2.5 : 1);
		const grip = 1 - Math.exp(-(this.#isOnGround ? 16 : 7) * seconds);
		this.#speed.x += (wish.x * pace - this.#speed.x) * grip;
		this.#speed.z += (wish.z * pace - this.#speed.z) * grip;
		if (this.#isOnGround && held("Space")) {
			this.#speed.y = JUMP;
			this.#isOnGround = false;
		}
		this.#speed.y = Math.max(-240, this.#speed.y - GRAVITY * seconds);
		this.#feet.addScaledVector(this.#speed, seconds);
		this.#stand(seconds);
		this.#bump();
		if (this.#feet.y < this.#bounds.min.y - 60) this.reset();
	}

	#stand(seconds: number) {
		if (this.#speed.y > 0) {
			this.#isOnGround = false;
			return;
		}
		// Going down a step keeps it on the ground. Falling needs it to really be there.
		const below = this.#isOnGround ? 1.2 : 0.05 - this.#speed.y * seconds;
		let highest: number | undefined;
		for (const [x, z] of [
			[0, 0],
			[0.55, 0],
			[-0.55, 0],
			[0, 0.55],
			[0, -0.55],
		] as const) {
			const hit = this.#down(
				new Vector3(this.#feet.x + x, this.#feet.y + LEGS, this.#feet.z + z),
				LEGS + below,
			);
			if (hit) highest = Math.max(highest ?? hit.point.y, hit.point.y);
		}
		this.#isOnGround = highest !== undefined;
		if (highest === undefined) return;
		this.#speed.y = 0;
		const apart = highest - this.#feet.y;
		this.#feet.y += apart * (1 - Math.exp(-30 * seconds));
		if (Math.abs(apart) < 0.02) this.#feet.y = highest;
	}

	/** Walls and ceilings push its upper body away. */
	#bump() {
		const line = new Line3(
			this.#feet.clone().setY(this.#feet.y + LEGS - 0.35 + RADIUS),
			this.#feet.clone().setY(this.#feet.y + HEIGHT - RADIUS),
		);
		const box = new Box3().setFromPoints([line.start, line.end]);
		box.expandByScalar(RADIUS);
		const before = line.start.clone();
		const onShape = new Vector3();
		const onLine = new Vector3();
		this.#solid.shapecast({
			intersectsBounds: (bounds) => bounds.intersectsBox(box),
			intersectsTriangle: (triangle) => {
				const distance = triangle.closestPointToSegment(line, onShape, onLine);
				if (distance >= RADIUS) return false;
				const away = onLine.sub(onShape);
				if (away.lengthSq() < 1e-9) return false;
				away.normalize().multiplyScalar(RADIUS - distance);
				line.start.add(away);
				line.end.add(away);
				return false;
			},
		});
		const pushed = line.start.sub(before);
		if (pushed.lengthSq() < 1e-10) return;
		this.#feet.add(pushed);
		const away = pushed.normalize();
		const into = this.#speed.dot(away);
		if (into < 0) this.#speed.addScaledVector(away, -into);
	}

	update(seconds: number, camera: PerspectiveCamera) {
		this.#left = Math.min(0.1, this.#left + seconds);
		for (; this.#left >= STEP; this.#left -= STEP) this.#move(STEP);
		const { group } = this.avatar;
		group.position.copy(this.#feet);
		group.rotation.y = this.#turn;
		group.visible = !this.isFirstPerson;
		this.avatar.update(
			seconds,
			Math.hypot(this.#speed.x, this.#speed.z),
			!this.#isOnGround,
		);

		const eye = this.#feet.clone().setY(this.#feet.y + 4.5);
		const back = new Vector3(
			Math.sin(this.#yaw) * Math.cos(this.#pitch),
			-Math.sin(this.#pitch),
			Math.cos(this.#yaw) * Math.cos(this.#pitch),
		);
		let distance = this.isFirstPerson ? 0 : this.#distance;
		if (distance > 0) {
			// Never behind a wall.
			const hit = this.#solid.raycastFirst(new Ray(eye, back), 2);
			if (hit) distance = Math.min(distance, Math.max(0.5, hit.distance - 0.4));
		}
		camera.position.copy(eye).addScaledVector(back, distance);
		camera.lookAt(eye.clone().addScaledVector(back, -10));
	}

	dispose() {
		this.avatar.dispose();
	}
}
