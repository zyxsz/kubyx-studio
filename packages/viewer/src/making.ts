import {
	BufferAttribute,
	BufferGeometry,
	Color,
	DirectionalLight,
	DynamicDrawUsage,
	Group,
	HemisphereLight,
	InstancedMesh,
	LineBasicMaterial,
	LineSegments,
	Matrix4,
	type Mesh,
	MeshLambertMaterial,
	PerspectiveCamera,
	PlaneGeometry,
	Quaternion,
	Scene,
	ShaderMaterial,
	Mesh as Solid,
	Vector3,
	WebGLRenderer,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";
import { forget, loadModel, type StageKind } from "./stage";

// What a model looks like before it exists: small cubes drift through an empty 3D space, and settle into its shape as the work
// goes on. As soon as the agent shows a rough version, the cubes take that shape.

const MANY = 1500;
/** The shape is this tall, whatever size the model has. */
const TALL = 2.4;

type Spot = { at: Vector3; size: number };

/** The same numbers every time, so the cubes don't jump when the page is opened again. */
const steady = (seed: number) => {
	const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
	return value - Math.floor(value);
};

const within = (
	[x, y, z]: number[],
	[cx, cy, cz]: number[],
	[w, h, d]: number[],
) =>
	Math.abs((x ?? 0) - (cx ?? 0)) <= (w ?? 0) &&
	Math.abs((y ?? 0) - (cy ?? 0)) <= (h ?? 0) &&
	Math.abs((z ?? 0) - (cz ?? 0)) <= (d ?? 0);

/** A shape that stands for each kind, in cells. It says what's coming without pretending to be it. */
const shapes: Record<
	StageKind,
	{ size: number; has: (p: number[]) => boolean }
> = {
	entity: {
		size: 0.13,
		has: (p) =>
			within(p, [0, 7.5, 0], [3.2, 3.2, 5.2]) ||
			within(p, [0, 13, 5.5], [3.6, 3.4, 3.4]) ||
			within(p, [0, 12, 9.4], [1.6, 1.4, 1]) ||
			within(p, [2.6, 17, 5], [0.8, 1.4, 0.8]) ||
			within(p, [-2.6, 17, 5], [0.8, 1.4, 0.8]) ||
			within(p, [0, 10.5, -6.2], [0.7, 2.2, 0.9]) ||
			[-2.4, 2.4].some((x) =>
				[-3.6, 3.6].some((z) => within(p, [x, 2, z], [1, 2.6, 1])),
			),
	},
	object: {
		size: 0.15,
		has: (p) => {
			const [x = 0, y = 0, z = 0] = p;
			const edge = [Math.abs(x), Math.abs(y - 7), Math.abs(z)];
			const largest = Math.max(...edge);
			return (
				largest <= 7 &&
				(edge.filter((one) => one >= 6).length >= 2 ||
					(largest >= 6 && largest < 7 && (x + y + z) % 2 === 0) ||
					Math.hypot(x, y - 7, z) < 3)
			);
		},
	},
	map: {
		size: 0.17,
		has: ([x = 0, y = 0, z = 0]) => {
			const away = Math.hypot(x, z);
			const ground =
				4 + Math.sin(x * 0.42) * 1.2 + Math.cos(z * 0.5 + x * 0.2) * 1.3;
			const isIsland = away < 13.5 - (4 - Math.min(4, y)) * 1.7;
			const isTower = within([x, y, z], [4, 9, -3], [1.4, 5, 1.4]);
			const isTree =
				Math.hypot(x + 5, y - 9, z - 3) < 2.3 ||
				within([x, y, z], [-5, 6, 3], [0.4, 2, 0.4]);
			return (isIsland && y <= ground && y > ground - 2.6) || isTower || isTree;
		},
	},
};

function spotsOf(kind: StageKind): Spot[] {
	const { size, has } = shapes[kind];
	const cells: number[][] = [];
	for (let y = 0; y <= 20; y++) {
		for (let x = -14; x <= 14; x++) {
			for (let z = -14; z <= 14; z++) {
				if (!has([x, y, z])) continue;
				// Nobody sees the ones in the middle.
				const isInside = [
					[1, 0, 0],
					[-1, 0, 0],
					[0, 1, 0],
					[0, -1, 0],
					[0, 0, 1],
					[0, 0, -1],
				].every(([a = 0, b = 0, c = 0]) => has([x + a, y + b, z + c]));
				if (!isInside) cells.push([x, y, z]);
			}
		}
	}
	return cells
		.map((cell, index) => ({ cell, turn: steady(index) }))
		.sort((a, b) => a.turn - b.turn)
		.slice(0, MANY)
		.map(({ cell: [x = 0, y = 0, z = 0] }) => ({
			at: new Vector3(x, y, z).multiplyScalar(size),
			size: size * 0.92,
		}));
}

/** The surface of a rough version, in cubes. */
async function spotsIn(url: string, decoder: string): Promise<Spot[]> {
	const { scene } = await loadModel(url, decoder);
	scene.updateMatrixWorld(true);
	const parts: { mesh: Mesh; area: number }[] = [];
	const size = new Vector3();
	scene.traverse((one) => {
		const mesh = one as Mesh;
		if (!mesh.isMesh || mesh.userData.fx || mesh.parent?.userData.fx) return;
		mesh.geometry.computeBoundingBox();
		mesh.geometry.boundingBox?.getSize(size);
		size.multiply(mesh.getWorldScale(new Vector3()));
		parts.push({
			mesh,
			area: size.x * size.y + size.y * size.z + size.z * size.x,
		});
	});
	const total = parts.reduce((sum, { area }) => sum + area, 0) || 1;
	const points: Vector3[] = [];
	for (const { mesh, area } of parts) {
		const many = Math.max(2, Math.round((area / total) * MANY * 5));
		const sampler = new MeshSurfaceSampler(mesh).build();
		for (let i = 0; i < many && points.length < MANY * 8; i++) {
			const at = new Vector3();
			sampler.sample(at);
			points.push(mesh.localToWorld(at));
		}
	}
	forget(scene);
	const low = new Vector3(1e9, 1e9, 1e9);
	const high = low.clone().negate();
	for (const point of points) {
		low.min(point);
		high.max(point);
	}
	const span = high.clone().sub(low);
	const scale = Math.min(
		TALL / Math.max(span.y, 1e-3),
		4.6 / Math.max(span.x, span.z, 1e-3),
	);
	const middle = low.clone().add(high).multiplyScalar(0.5);
	// Coarser until the cubes suffice.
	for (let cell = 0.045; ; cell *= 1.12) {
		const seen = new Map<string, Vector3>();
		for (const point of points) {
			const at = new Vector3(
				(point.x - middle.x) * scale,
				(point.y - low.y) * scale,
				(point.z - middle.z) * scale,
			)
				.divideScalar(cell)
				.round();
			seen.set(`${at.x},${at.y},${at.z}`, at.multiplyScalar(cell));
		}
		if (seen.size <= MANY) {
			return [...seen.values()].map((at) => ({ at, size: cell * 0.94 }));
		}
	}
}

export type MakingState = "working" | "exporting" | "stopped";

export class MakingScene {
	readonly #renderer: WebGLRenderer;
	readonly #scene = new Scene();
	readonly #camera = new PerspectiveCamera(34, 1, 0.1, 60);
	readonly #cubes: InstancedMesh;
	readonly #space = new Group();
	readonly #frameLines: LineSegments;
	readonly #scan: Solid;
	/** Where each cube is, how big, and how far it has settled. */
	readonly #at = Array.from({ length: MANY }, () => new Vector3());
	readonly #sizes = new Float32Array(MANY).fill(0.02);
	readonly #settled = new Float32Array(MANY);
	#spots: Spot[] = [];
	/** When each cube's turn comes, from 0 to 1. */
	#order: number[] = [];
	#share = 0;
	#shown = 0;
	#state: MakingState = "working";
	#draft = "";
	#time = 0;
	#last = 0;
	#frame = 0;
	#tall = TALL;
	#isGone = false;
	readonly #isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;

	constructor(
		canvas: HTMLCanvasElement,
		kind: StageKind,
		private readonly decoder: string,
		/** Leaves room for text below it. */
		private readonly lift = 0,
	) {
		this.#renderer = new WebGLRenderer({
			canvas,
			antialias: true,
			alpha: true,
		});
		this.#renderer.setClearColor(0x000000, 0);
		const light = new DirectionalLight(0xffffff, 2.3);
		light.position.set(2.5, 5, 3.5);
		const material = new MeshLambertMaterial({ color: 0xffffff });
		this.#cubes = new InstancedMesh(
			new RoundedBoxGeometry(1, 1, 1, 1, 0.08),
			material,
			MANY,
		);
		this.#cubes.instanceMatrix.setUsage(DynamicDrawUsage);
		this.#cubes.frustumCulled = false;
		for (let i = 0; i < MANY; i++)
			this.#cubes.setColorAt(i, new Color(0.4, 0.4, 0.45));
		this.#frameLines = new LineSegments(
			new BufferGeometry(),
			new LineBasicMaterial({
				color: 0xcfcbd8,
				transparent: true,
				opacity: 0.4,
			}),
		);
		this.#scan = new Solid(
			new PlaneGeometry(1, 1),
			new ShaderMaterial({
				transparent: true,
				depthWrite: false,
				side: 2,
				uniforms: { strength: { value: 1 } },
				vertexShader:
					"varying vec2 at; void main() { at = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
				fragmentShader: `varying vec2 at; uniform float strength; void main() { float e = max(abs(at.x), abs(at.y)); vec2 g = abs(fract(at * 9.) - .5); float dots = smoothstep(.16, .06, length(g));
					float a = smoothstep(.985, 1., e) * .55 + dots * .16 * (1. - e * .6) + .025; gl_FragColor = vec4(vec3(.87, .85, .93), a * strength); }`,
			}),
		);
		this.#scan.rotation.x = -Math.PI / 2;
		const floor = new Solid(
			new PlaneGeometry(40, 40),
			new ShaderMaterial({
				transparent: true,
				depthWrite: false,
				vertexShader:
					"varying vec2 at; void main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
				fragmentShader: `varying vec2 at; float lines(vec2 p, float s) { vec2 q = p / s; vec2 g = abs(fract(q - .5) - .5) / fwidth(q); return 1. - min(min(g.x, g.y), 1.); }
					void main() { float r = length(at); float a = lines(at, .5) * .07 + lines(at, 2.) * .15; gl_FragColor = vec4(vec3(.81, .796, .847), a * (1. - smoothstep(1.5, 8.5, r))); }`,
			}),
		);
		floor.rotation.x = -Math.PI / 2;
		floor.position.y = -0.06;
		this.#space.add(this.#cubes, this.#frameLines, this.#scan, floor);
		this.#scene.add(
			this.#space,
			light,
			new HemisphereLight(0xffffff, 0x6b6578, 0.9),
		);
		this.#take(spotsOf(kind), true);
		this.#frame = requestAnimationFrame(this.#tick);
	}

	/** From 0 to 1. */
	setShare(share: number) {
		this.#share = Math.min(1, Math.max(0, share));
	}

	setState(state: MakingState) {
		this.#state = state;
	}

	/** Takes the shape of what the agent has so far. */
	async setDraft(url: string) {
		if (url === this.#draft) return;
		this.#draft = url;
		const spots = await spotsIn(url, this.decoder).catch(() => null);
		if (spots?.length && url === this.#draft && !this.#isGone)
			this.#take(spots);
	}

	#take(spots: Spot[], isFirst = false) {
		this.#spots = spots;
		this.#tall = Math.max(...spots.map(({ at }) => at.y));
		// From the ground up, a little out of line.
		this.#order = Array.from({ length: MANY }, (_, i) => {
			const spot = spots[i];
			return spot
				? (spot.at.y / (this.#tall || 1)) * 0.8 + steady(i + 7) * 0.2
				: 2;
		});
		const wide = Math.max(...spots.map(({ at }) => Math.abs(at.x))) + 0.25;
		const deep = Math.max(...spots.map(({ at }) => Math.abs(at.z))) + 0.25;
		this.#frameLines.geometry.dispose();
		this.#frameLines.geometry = corners(wide, this.#tall + 0.25, deep);
		this.#scan.scale.set(wide * 2, deep * 2, 1);
		if (!isFirst) return;
		for (const [i, at] of this.#at.entries()) this.#drift(i, 0, at);
	}

	/** Loose cubes circle around the shape, in a flat cloud. */
	#drift(i: number, time: number, into: Vector3) {
		const way = steady(i);
		const reach = 1.7 + steady(i + 2) ** 1.6 * 3.1;
		const angle = way * Math.PI * 2 + time * (0.11 + steady(i + 3) * 0.1);
		return into.set(
			Math.cos(angle) * reach,
			0.15 + steady(i + 4) * 2.7 + Math.sin(time * 0.5 + way * 20) * 0.14,
			Math.sin(angle) * reach,
		);
	}

	resize(width: number, height: number, density: number) {
		if (width < 1 || height < 1) return;
		this.#renderer.setPixelRatio(density);
		this.#renderer.setSize(width, height, false);
		this.#camera.aspect = width / height;
		this.#camera.updateProjectionMatrix();
		this.#draw(0);
	}

	#tick = (now: number) => {
		this.#frame = requestAnimationFrame(this.#tick);
		const seconds = Math.min(0.05, (now - (this.#last || now)) / 1000);
		this.#last = now;
		this.#draw(seconds);
	};

	#draw(seconds: number) {
		const isStopped = this.#state === "stopped";
		const isExporting = this.#state === "exporting";
		const pace = this.#isCalm ? 0.15 : isStopped ? 0.12 : 1;
		this.#time += seconds * pace;
		const time = this.#time;
		// Never quite empty and never quite done, until it's really done.
		const goal = isExporting ? 1 : 0.06 + this.#share * 0.88;
		this.#shown += (goal - this.#shown) * (1 - Math.exp(-0.9 * seconds));

		// The plane that goes up and down through it.
		const beat = isExporting ? 0.62 : 0.2;
		const wave = (time * beat) % 2;
		const height = (wave > 1 ? 2 - wave : wave) * (this.#tall + 0.2);
		this.#scan.position.y = height;
		(this.#scan.material as ShaderMaterial).uniforms.strength = {
			value: isStopped ? 0.25 : isExporting ? 1.5 : 1,
		};

		const place = new Matrix4();
		const turn = new Quaternion();
		const still = new Quaternion();
		const axis = new Vector3();
		const goalAt = new Vector3();
		const ink = new Color();
		for (let i = 0; i < MANY; i++) {
			const spot = this.#spots[i];
			const at = this.#at[i] as Vector3;
			const isPlaced =
				spot !== undefined && (this.#order[i] ?? 2) <= this.#shown;
			const settled = this.#settled[i] ?? 0;
			const next =
				settled +
				((isPlaced ? 1 : 0) - settled) *
					(1 - Math.exp(-(isPlaced ? 2.4 : 1.4) * seconds));
			this.#settled[i] = next;
			if (isPlaced) goalAt.copy(spot.at);
			else this.#drift(i, time, goalAt);
			at.lerp(goalAt, 1 - Math.exp(-(isPlaced ? 3.4 : 1.6) * seconds));
			const loose = 0.018 + steady(i + 5) * 0.03;
			const wanted = isPlaced ? spot.size : loose;
			const now = (this.#sizes[i] ?? loose) as number;
			this.#sizes[i] = now + (wanted - now) * (1 - Math.exp(-3 * seconds));

			const near = isPlaced
				? Math.max(0, 1 - Math.abs(at.y - height) / 0.22)
				: 0;
			const size =
				(this.#sizes[i] ?? 0) * (1 + near * (isExporting ? 0.32 : 0.16));
			axis.set(steady(i) - 0.5, 1, steady(i + 9) - 0.5).normalize();
			turn.setFromAxisAngle(axis, time * 0.7 + i);
			turn.slerp(still, Math.min(1, next * 1.04));
			this.#cubes.setMatrixAt(
				i,
				place.compose(at, turn, axis.setScalar(Math.max(1e-4, size))),
			);
			const light =
				0.2 +
				next * (0.24 + steady(i + 6) * 0.16) +
				near * 0.75 +
				// Just arrived.
				(isPlaced ? (1 - next) * 0.9 : 0);
			const quiet = isStopped ? 0.55 : 1;
			this.#cubes.setColorAt(
				i,
				ink.setRGB(
					0.83 * light * quiet,
					0.81 * light * quiet,
					0.9 * light * quiet,
				),
			);
		}
		this.#cubes.instanceMatrix.needsUpdate = true;
		if (this.#cubes.instanceColor) this.#cubes.instanceColor.needsUpdate = true;

		const around = 0.75 + time * 0.13;
		// Wide windows look at it from nearer.
		const away = 8.4 / Math.min(1.15, Math.max(0.55, this.#camera.aspect));
		this.#camera.position.set(
			Math.sin(around) * away,
			2.5 + Math.sin(time * 0.21) * 0.35,
			Math.cos(around) * away,
		);
		this.#camera.lookAt(0, this.#tall * 0.44 - this.lift, 0);
		this.#renderer.render(this.#scene, this.#camera);
	}

	dispose() {
		this.#isGone = true;
		cancelAnimationFrame(this.#frame);
		this.#cubes.geometry.dispose();
		this.#frameLines.geometry.dispose();
		this.#renderer.dispose();
		this.#renderer.forceContextLoss();
	}
}

/** Only the corners of a box, like the frame around something selected. */
function corners(w: number, h: number, d: number) {
	const points: number[] = [];
	const arm = Math.min(w, d, h) * 0.22;
	for (const x of [-w, w]) {
		for (const y of [0, h]) {
			for (const z of [-d, d]) {
				const inward = [
					[-Math.sign(x) * arm, 0, 0],
					[0, y === 0 ? arm : -arm, 0],
					[0, 0, -Math.sign(z) * arm],
				];
				for (const [a = 0, b = 0, c = 0] of inward) {
					points.push(x, y, z, x + a, y + b, z + c);
				}
			}
		}
	}
	const geometry = new BufferGeometry();
	geometry.setAttribute(
		"position",
		new BufferAttribute(new Float32Array(points), 3),
	);
	return geometry;
}
