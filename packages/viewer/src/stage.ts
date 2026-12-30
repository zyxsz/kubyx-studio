import {
	type AnimationAction,
	type AnimationClip,
	AnimationMixer,
	type Bone,
	Box3,
	Color,
	Group,
	LoopOnce,
	type Material,
	Mesh,
	MeshBasicMaterial,
	MeshStandardMaterial,
	type Object3D,
	PerspectiveCamera,
	Plane,
	PlaneGeometry,
	Scene,
	ShaderMaterial,
	ShadowMaterial,
	SkeletonHelper,
	type SkinnedMesh,
	SRGBColorSpace,
	Vector2,
	Vector3,
	WebGLRenderer,
	WebGLRenderTarget,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Avatar, HEIGHT } from "./avatar";
import { StageLights } from "./light";
import { type Moment, momentsIn } from "./moments";
import { paceOf } from "./pace";
import { advance, type Clip, type Position, type Range } from "./playback";
import {
	type CameraSpot,
	type GameLight,
	LENS,
	type Point,
	type StageKind,
	type StageLight,
	type StageLook,
	type StageView,
} from "./shot";
import { Walker } from "./walker";

export {
	type CameraSpot,
	type Point,
	type StageKind,
	type StageLight,
	type StageLook,
	type StageView,
	views,
} from "./shot";

/** What's under the mouse. */
export type Picked = {
	point: Point;
	/** The part's name, as in Blender. */
	part: string;
	/** The bone nearest to it. */
	bone: string | null;
};

export type StageState = Position & { isPlaying: boolean; isWalking: boolean };

export type StageOptions = {
	/** Where the decoder for packed shapes is. Ends with a slash. */
	decoder: string;
	/** After each frame, for what follows the model on screen. */
	onFrame?: (state: StageState) => void;
	/** The walk was paused, because the mouse was let go. */
	onRelease?: () => void;
	/** Draws only when it's told to. */
	isStill?: boolean;
};

const toPoint = ({ x, y, z }: Vector3): Point => [x, y, z];

const directions: Record<StageView, Point> = {
	corner: [0.62, 0.38, 1],
	front: [0, 0.12, 1],
	side: [1, 0.12, 0],
	back: [0, 0.12, -1],
	top: [0, 1, 0.001],
};

const loaders = new Map<string, GLTFLoader>();
const loaderFor = (decoder: string) => {
	const known = loaders.get(decoder);
	if (known) return known;
	const loader = new GLTFLoader().setDRACOLoader(
		new DRACOLoader().setDecoderPath(decoder),
	);
	loaders.set(decoder, loader);
	return loader;
};

export const loadModel = (
	url: string,
	decoder: string,
	onProgress?: (share: number) => void,
) =>
	loaderFor(decoder).loadAsync(url, ({ loaded, total }) =>
		onProgress?.(total ? loaded / total : 0),
	);

/** Everything on the graphics card that belongs to a model. */
export function forget(root: Object3D) {
	root.traverse((one) => {
		const mesh = one as Mesh;
		if (!mesh.isMesh) return;
		mesh.geometry.dispose();
		for (const material of [mesh.material].flat()) {
			for (const value of Object.values(material)) {
				if (value && typeof value === "object" && "isTexture" in value) {
					(value as { dispose(): void }).dispose();
				}
			}
			material.dispose();
		}
	});
}

/** A large model lies so close above the floor that the graphics card can't tell which is in front. The floor never is. */
const BELOW = {
	polygonOffset: true,
	polygonOffsetFactor: 1,
	polygonOffsetUnits: 16,
};

/** A shape without any thickness has no side that light could fall on, and one such pixel makes the whole picture black. */
const THIN = 1e-4;
function thicken({ scale }: Object3D) {
	const most = Math.max(...scale.toArray().map(Math.abs));
	if (most === 0) return;
	for (const axis of ["x", "y", "z"] as const) {
		if (Math.abs(scale[axis]) < most * THIN) scale[axis] = most * THIN;
	}
}

/** Blender's grid with its red and green axis, or the baseplate of a game. Both fade into the distance. */
function floor() {
	const uniforms = {
		reach: { value: 10 },
		isGame: { value: 0 },
		moved: { value: 0 },
		isMoving: { value: 0 },
		scale: { value: 1 },
	};
	const material = new ShaderMaterial({
		transparent: true,
		depthWrite: false,
		...BELOW,
		uniforms,
		vertexShader:
			"varying vec3 at; void main() { at = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.); }",
		fragmentShader: `varying vec3 at; uniform float reach, isGame, moved, isMoving, scale;
			float lines(vec2 p, float size) { vec2 q = p / size; vec2 w = fwidth(q); vec2 g = abs(fract(q - .5) - .5) / max(w, vec2(1e-5)); return (1. - min(min(g.x, g.y), 1.)) * (1. - smoothstep(.25, .7, max(w.x, w.y))); }
			float axis(float v) { return 1. - min(abs(v) / (fwidth(v) * 1.4), 1.); }
			void main() { vec2 on = at.xz * scale + vec2(0., moved); float away = length(at.xz) / reach; float fade = 1. - smoothstep(.25, 1., away);
				float a = max(lines(on, 1.) * mix(.07, .11, isMoving), lines(on, 5.) * mix(.15, .3, isMoving)); vec3 ink = vec3(.5);
				float red = axis(at.z) * (1. - isMoving), green = axis(at.x); ink = mix(ink, vec3(.5, .035, .06), red); ink = mix(ink, vec3(.13, .3, .02), green); a = max(a, max(red, green) * .5);
				gl_FragColor = vec4(ink, a * fade);
				if (isGame > .5) { float l = max(lines(on, 1.) * .35, lines(on, 4.)); gl_FragColor = vec4(mix(vec3(.335, .34, .35), vec3(.25, .255, .265), l), 1. - smoothstep(.45, 1., away)); } }`,
	});
	const mesh = new Mesh(new PlaneGeometry(1, 1), material);
	mesh.rotation.x = -Math.PI / 2;
	mesh.renderOrder = -1;
	return { mesh, uniforms };
}

/**
 * Where the ground is. Models stand on zero, so one that begins a little above it hovers there. One that was made
 * somewhere else in its file, or reaches below zero, stands on its lowest point.
 */
export function groundOf({ min, max }: Box3) {
	return min.y > 0 && min.y <= (max.y - min.y) * 1.5 ? 0 : min.y;
}

export class ModelStage {
	readonly #renderer: WebGLRenderer;
	readonly #scene = new Scene();
	readonly #camera = new PerspectiveCamera(LENS, 1, 0.05, 2000);
	readonly #controls: OrbitControls;
	readonly #lights: StageLights;
	readonly #holder = new Group();
	readonly #floor = floor();
	readonly #shade = new Mesh(
		new PlaneGeometry(1, 1),
		new ShadowMaterial({ opacity: 0.42, ...BELOW }),
	);
	readonly #cut = new Plane(new Vector3(0, -1, 0), 1e6);
	readonly #size = new Vector2(1, 1);
	#kind: StageKind = "object";
	#root: Group | undefined;
	#bounds = new Box3(new Vector3(-1, 0, -1), new Vector3(1, 2, 1));
	#effects: Object3D[] = [];
	/** What a clip can make flat. */
	#scaled: Object3D[] = [];
	#looks = new Map<Mesh, Material | Material[]>();
	#look: StageLook = "real";
	#mixer: AnimationMixer | undefined;
	#sources = new Map<string, AnimationClip>();
	#action: AnimationAction | undefined;
	#clips: Clip[] = [];
	#lock: string[] = [];
	#range: Range | null = null;
	#position: Position = { clip: "", time: 0, shown: 0 };
	#isPlaying = false;
	#speed = 1;
	#bones: SkeletonHelper[] = [];
	/** How fast the floor moves under each clip, in studs a second. */
	#paces: Record<string, number> = {};
	/** How fast each clip plays, where 1 is normal. */
	#rates: Record<string, number> = {};
	/** How much larger than it was made. The model stays, and everything around it gets smaller. */
	#scale = 1;
	#player: Avatar | undefined;
	#walker: Walker | undefined;
	#isWalking = false;
	#glide:
		| { from: CameraSpot; to: CameraSpot; at: number; seconds: number }
		| undefined;
	#reveal: { at: number } | undefined;
	#frame = 0;
	#last = 0;
	/** Nothing is drawn while nothing changes. */
	#isDirty = true;
	#loading = 0;
	#isGone = false;

	constructor(
		private readonly canvas: HTMLCanvasElement,
		private readonly options: StageOptions,
	) {
		this.#renderer = new WebGLRenderer({
			canvas,
			antialias: true,
			powerPreference: "high-performance",
			preserveDrawingBuffer: options.isStill,
		});
		this.#renderer.setClearColor(0x151418);
		this.#renderer.shadowMap.enabled = true;
		this.#lights = new StageLights(this.#renderer, this.#scene, this.#camera);
		this.#lights.set("blender", null);
		this.#shade.rotation.x = -Math.PI / 2;
		this.#shade.receiveShadow = true;
		this.#scene.add(this.#floor.mesh, this.#shade, this.#holder);
		this.#controls = new OrbitControls(this.#camera, canvas);
		this.#controls.enableDamping = true;
		this.#controls.dampingFactor = 0.12;
		this.#controls.zoomToCursor = true;
		this.#controls.addEventListener("change", this.redraw);
		this.#controls.addEventListener("start", () => {
			this.#glide = undefined;
		});
		if (!options.isStill) this.#frame = requestAnimationFrame(this.#tick);
	}

	redraw = () => {
		this.#isDirty = true;
	};

	get state(): StageState {
		return {
			...this.#position,
			isPlaying: this.#isPlaying,
			isWalking: this.#isWalking,
		};
	}

	/** Sizes in studs: across, up, and deep. */
	get size(): Point {
		return toPoint(this.#bounds.getSize(new Vector3()));
	}

	get camera(): CameraSpot {
		const { position, fov, aspect } = this.#camera;
		return {
			position: toPoint(position),
			// While somebody walks, the camera follows the player and not the controls.
			target: toPoint(
				this.#walker
					? this.#camera
							.getWorldDirection(new Vector3())
							.multiplyScalar(10)
							.add(position)
					: this.#controls.target,
			),
			fov,
			aspect: Math.round(aspect * 1000) / 1000,
		};
	}

	/** How much it sees at once, in degrees from top to bottom. */
	setLens(fov = LENS) {
		if (this.#camera.fov === fov) return;
		this.#camera.fov = fov;
		this.#camera.updateProjectionMatrix();
		this.redraw();
	}

	resize(width: number, height: number, density = 1) {
		if (width < 1 || height < 1) return;
		this.#size.set(width, height);
		this.#renderer.setPixelRatio(density);
		this.#renderer.setSize(width, height, false);
		this.#lights.resize(width, height, density);
		this.#camera.aspect = width / height;
		this.#camera.updateProjectionMatrix();
		// Right away, or it would flash black.
		this.draw();
	}

	/** Shows a model instead of the one before. Answers false when another one was asked for meanwhile. */
	async load(
		url: string,
		{
			kind,
			clips,
			keepsView = false,
			reveals = false,
			onProgress,
		}: {
			kind: StageKind;
			clips: Clip[];
			/** The camera stays where it is, such as between variants. */
			keepsView?: boolean;
			/** It rises out of the floor. */
			reveals?: boolean;
			onProgress?: (share: number) => void;
		},
	) {
		this.#loading++;
		const turn = this.#loading;
		const { scene, animations } = await loadModel(
			url,
			this.options.decoder,
			onProgress,
		);
		if (turn !== this.#loading || this.#isGone) {
			forget(scene);
			return false;
		}
		this.#clear();
		this.#kind = kind;
		this.#root = scene;
		this.#holder.add(scene);
		scene.updateMatrixWorld(true);
		scene.traverse((one) => {
			if (one.userData.fx) this.#effects.push(one);
		});
		const isEffect = new Set(this.#effects);
		const bounds = new Box3();
		const part = new Box3();
		scene.traverse((one) => {
			const mesh = one as Mesh;
			if (!mesh.isMesh) return;
			// A part with several materials is a group of them.
			const isPartOfEffect =
				isEffect.has(mesh) || (mesh.parent && isEffect.has(mesh.parent));
			mesh.castShadow = !isPartOfEffect;
			mesh.receiveShadow = true;
			this.#looks.set(mesh, mesh.material);
			if (isPartOfEffect) return;
			if ((mesh as SkinnedMesh).isSkinnedMesh) {
				// Its shape is moved by bones, and the box from the file isn't.
				mesh.frustumCulled = false;
				(mesh as SkinnedMesh).computeBoundingBox();
				part.copy((mesh as SkinnedMesh).boundingBox ?? new Box3());
				part.applyMatrix4(mesh.matrixWorld);
			} else part.setFromObject(mesh);
			if (!part.isEmpty()) bounds.union(part);
		});
		if (!bounds.isEmpty()) this.#bounds = bounds;
		this.#sources = new Map(animations.map((clip) => [clip.name, clip]));
		if (animations.length > 0) this.#mixer = new AnimationMixer(scene);
		const scaled = new Set(
			animations.flatMap(({ tracks }) =>
				tracks.flatMap(({ name }) =>
					name.endsWith(".scale") ? name.slice(0, -".scale".length) : [],
				),
			),
		);
		this.#scaled = [];
		scene.traverse((one) => {
			thicken(one);
			if (scaled.has(one.name) || scaled.has(one.uuid)) this.#scaled.push(one);
		});
		this.setClips(clips);
		this.#light();
		this.setLook(this.#look);
		if (!keepsView) this.#place(this.#spotOf("corner"));
		if (reveals) this.#reveal = { at: performance.now() };
		this.redraw();
		return true;
	}

	#clear() {
		this.endWalk();
		this.setBones(false);
		this.#mixer?.stopAllAction();
		this.#mixer = undefined;
		this.#action = undefined;
		this.#effects = [];
		this.#scaled = [];
		if (this.#root) {
			// Its own materials are the ones to throw away.
			for (const [mesh, material] of this.#looks) mesh.material = material;
			this.#root.removeFromParent();
			forget(this.#root);
			this.#root = undefined;
		}
		this.#looks.clear();
	}

	#light() {
		const isMap = this.#kind === "map";
		const middle = this.#bounds.getCenter(new Vector3());
		const reach = Math.max(1, this.#bounds.getSize(new Vector3()).length() / 2);
		const floor = groundOf(this.#bounds);
		this.#floor.mesh.visible = !isMap;
		this.#shade.visible = !isMap;
		const room = Math.max(12, reach * 5);
		this.#floor.mesh.scale.setScalar(room * 2);
		this.#floor.mesh.position.set(0, floor - 0.002, 0);
		this.#floor.uniforms.reach.value = room;
		this.#shade.scale.setScalar(room * 2);
		this.#shade.position.set(middle.x, floor - 0.001, middle.z);
		this.#camera.near = Math.max(0.02, reach / 400);
		this.#camera.far = Math.max(200, reach * 24);
		this.#camera.updateProjectionMatrix();
		this.#controls.minDistance = reach * 0.03;
		this.#controls.maxDistance = reach * 9;
		this.#lights.shineOn(middle, reach * 1.15, isMap);
	}

	/** In Blender's soft studio, or under the sun of the game. */
	setLight(light: StageLight, game: GameLight | null = null) {
		this.#lights.set(light, game);
		this.#floor.uniforms.isGame.value = light === "game" ? 1 : 0;
		(this.#shade.material as ShadowMaterial).opacity =
			light === "game" ? 0.5 : 0.42;
		this.redraw();
	}

	/** Everything that some moments of a clip reach, with the effects that are shown. */
	reachOf(clip: string, times: number[]) {
		const all = this.#bounds.clone();
		const part = new Box3();
		const size = new Vector3();
		for (const time of times) {
			this.#show({ clip, time, shown: 0 });
			this.#root?.updateMatrixWorld(true);
			for (const mesh of this.#looks.keys()) {
				let isShown = true;
				for (let one: Object3D | null = mesh; one; one = one.parent) {
					isShown &&= one.visible;
				}
				size.setFromMatrixScale(mesh.matrixWorld);
				// An effect that isn't there right now has no size.
				if (!isShown || size.length() < 1e-3) continue;
				if ((mesh as SkinnedMesh).isSkinnedMesh) {
					(mesh as SkinnedMesh).computeBoundingBox();
					part.copy((mesh as SkinnedMesh).boundingBox ?? new Box3());
					part.applyMatrix4(mesh.matrixWorld);
				} else part.setFromObject(mesh);
				if (!part.isEmpty()) all.union(part);
			}
		}
		return all;
	}

	/** Goes where a whole movement is in the picture. */
	goToReach(view: StageView, clip: string, times: number[]) {
		this.#place(this.#spotOf(view, this.reachOf(clip, times)));
	}

	#spotOf(view: StageView, around = this.#bounds): CameraSpot {
		const bounds = around.clone();
		// How high something hovers only shows with the ground below it.
		if (this.#kind !== "map") {
			bounds.min.y = Math.min(bounds.min.y, groundOf(this.#bounds));
		}
		// With a player beside it, both are in the picture.
		if (this.#player) {
			const { x, y, z } = this.#player.group.position;
			const unit = 1 / this.#scale;
			bounds.expandByPoint(
				new Vector3(x + 2.1 * unit, y + (HEIGHT + 0.2) * unit, z),
			);
		}
		const middle = bounds.getCenter(new Vector3());
		const size = bounds.getSize(new Vector3());
		const way = new Vector3(...directions[view]).normalize();
		if (this.#kind === "map" && view === "corner") way.set(0.6, 0.72, 1);
		way.normalize();
		// Far enough that every corner of its box is in the picture.
		const up = new Vector3(0, 1, 0);
		const aside = new Vector3().crossVectors(up, way).normalize();
		const above = new Vector3().crossVectors(way, aside);
		const tall = Math.tan((this.#camera.fov * Math.PI) / 360);
		let distance = 0.1;
		for (let corner = 0; corner < 8; corner++) {
			const at = new Vector3(
				(corner & 1 ? 0.5 : -0.5) * size.x,
				(corner & 2 ? 0.5 : -0.5) * size.y,
				(corner & 4 ? 0.5 : -0.5) * size.z,
			);
			const near = at.dot(way);
			distance = Math.max(
				distance,
				near + Math.abs(at.dot(above)) / tall,
				near + Math.abs(at.dot(aside)) / (tall * this.#camera.aspect),
			);
		}
		return {
			position: toPoint(
				middle
					.clone()
					.addScaledVector(
						way,
						distance * (this.#kind === "map" ? 0.74 : 1.16),
					),
			),
			target: toPoint(middle),
		};
	}

	/**
	 * How near and far it sees, for a camera that somebody put there. One for the whole model would be pushed away from what
	 * it looks at in a large map, and cut off the ground before its feet.
	 */
	#fitTo(spot?: CameraSpot) {
		const reach = Math.max(1, this.#bounds.getSize(new Vector3()).length() / 2);
		const away = spot
			? new Vector3(...spot.position).distanceTo(new Vector3(...spot.target))
			: Number.POSITIVE_INFINITY;
		this.#camera.near = Math.max(0.02, Math.min(reach / 400, away / 100));
		this.#camera.far = Math.max(200, reach * 24);
		this.#camera.updateProjectionMatrix();
		this.#controls.minDistance = Math.min(reach * 0.03, away);
		this.#controls.maxDistance = Math.max(
			reach * 9,
			Number.isFinite(away) ? away : 0,
		);
		if (this.#kind !== "map") return;
		// Shadows are only sharp close to where one looks.
		const isInside = spot && away < reach * 0.2;
		if (isInside) this.#lights.shineOn(new Vector3(...spot.target), 90, true);
		else {
			const middle = this.#bounds.getCenter(new Vector3());
			this.#lights.shineOn(middle, reach * 1.15, true);
		}
	}

	#place({ position, target }: CameraSpot) {
		this.#glide = undefined;
		this.#camera.position.set(...position);
		this.#controls.target.set(...target);
		this.#controls.update();
		this.redraw();
	}

	/** Glides the camera to a place, or puts it there at once. */
	goTo(spot: CameraSpot | StageView, isAtOnce = false) {
		const to = typeof spot === "string" ? this.#spotOf(spot) : spot;
		this.#fitTo(typeof spot === "string" ? undefined : spot);
		if (isAtOnce || this.options.isStill) return this.#place(to);
		this.#glide = {
			from: this.camera,
			to,
			at: performance.now(),
			seconds: 0.5,
		};
		this.redraw();
	}

	// Looks

	setLook(look: StageLook) {
		this.#look = look;
		const plain =
			look === "real"
				? undefined
				: new MeshStandardMaterial({ color: 0xb4b1bb, roughness: 0.85 });
		const lines =
			look === "lines"
				? new MeshBasicMaterial({ color: 0xcfcbd8, wireframe: true })
				: undefined;
		for (const [mesh, own] of this.#looks) {
			mesh.material = lines ?? plain ?? own;
		}
		this.redraw();
	}

	setBones(isOn: boolean) {
		for (const helper of this.#bones) {
			helper.removeFromParent();
			helper.dispose();
		}
		this.#bones = [];
		if (isOn && this.#root) {
			const helper = new SkeletonHelper(this.#root);
			const ink = helper.material as Material & { color?: Color };
			ink.depthTest = false;
			helper.setColors(new Color(0xf7f5fb), new Color(0x9c97aa));
			helper.renderOrder = 5;
			this.#scene.add(helper);
			this.#bones = [helper];
		}
		this.redraw();
	}

	get hasBones() {
		let has = false;
		this.#root?.traverse((one) => {
			has ||= (one as Bone).isBone === true;
		});
		return has;
	}

	get hasEffects() {
		return this.#effects.length > 0;
	}

	/** Effects lie in the same file. They're only shown, or not. */
	setEffects(isOn: boolean) {
		for (const one of this.#effects) {
			one.traverse((child) => {
				child.layers.set(isOn ? 0 : 1);
			});
		}
		this.redraw();
	}

	/** Puts a player beside the model, to see how large it is. */
	setPlayer(isOn: boolean) {
		if (!isOn) {
			this.#player?.dispose();
			this.#player = undefined;
		} else if (!this.#player) {
			this.#player = new Avatar();
			this.#player.group.rotation.y = Math.PI;
			this.#scene.add(this.#player.group);
			this.#placePlayer();
		}
		this.redraw();
	}

	#placePlayer() {
		if (!this.#player) return;
		const { min, max } = this.#bounds;
		const { group } = this.#player;
		group.scale.setScalar(1 / this.#scale);
		group.position.set(max.x + 2.6 / this.#scale, min.y, (min.z + max.z) / 2);
	}

	/** Shows it as large as the game does, beside a player and on a floor that keep their size. */
	setScale(scale: number) {
		this.#scale = scale;
		this.#floor.uniforms.scale.value = scale;
		this.#placePlayer();
		this.redraw();
	}

	// Clips

	setClips(clips: Clip[]) {
		this.#clips = clips.filter(({ name }) => this.#sources.has(name));
		const { clip } = this.#position;
		const first = this.#clips[0];
		if (!first) this.#action = undefined;
		else if (!this.#clips.some(({ name }) => name === clip)) {
			this.#show({ clip: first.name, time: 0, shown: 0 });
		} else this.#show(this.#position, true);
	}

	#show(position: Position, isFresh = false) {
		const source = this.#sources.get(position.clip);
		if (!source || !this.#mixer) return;
		if (isFresh || !this.#action || this.#position.clip !== position.clip) {
			this.#mixer.stopAllAction();
			this.#action = this.#mixer.clipAction(source);
			this.#action.setLoop(LoopOnce, 1);
			this.#action.clampWhenFinished = true;
			this.#action.play();
		}
		if (this.#action) {
			this.#action.paused = false;
			this.#action.time = Math.min(position.time, source.duration);
			this.#mixer.update(0);
			for (const one of this.#scaled) thicken(one);
		}
		this.#position = position;
		this.redraw();
	}

	play(isPlaying: boolean) {
		this.#isPlaying = isPlaying;
		this.redraw();
	}

	seek(clip: string, time: number) {
		// Going through it by hand moves the floor along, so a planted foot can be followed.
		if (clip === this.#position.clip) {
			this.#travel((time - this.#position.time) / (this.#rates[clip] || 1));
		}
		this.#show({ clip, time, shown: 0 });
	}

	/** Lets the floor move under some clips. The rest stand still. */
	setPaces(paces: Record<string, number>) {
		this.#paces = paces;
		this.#travel(0);
		this.redraw();
	}

	/** How fast clips play, such as a run that's sped up for a faster pace. */
	setRates(rates: Record<string, number>) {
		this.#rates = rates;
	}

	#travel(seconds: number) {
		const pace = this.#paces[this.#position.clip] ?? 0;
		const { moved, isMoving } = this.#floor.uniforms;
		isMoving.value = pace > 0 ? 1 : 0;
		// Its lines repeat after 20 studs, and small numbers stay exact.
		moved.value = pace > 0 ? (moved.value + pace * seconds) % 20 : 0;
	}

	/** How fast a clip walks by its own feet, or null when it doesn't. */
	paceOf(clip: string): number | null {
		const source = this.#sources.get(clip);
		if (!source || !this.#root || source.duration <= 0) return null;
		const bones: Object3D[] = [];
		this.#root.traverse((one) => {
			if ((one as Bone).isBone) bones.push(one);
		});
		if (bones.length === 0) return null;
		const before = this.#position;
		const tracks = bones.map(() => ({ y: [] as number[], z: [] as number[] }));
		const many = 64;
		const at = new Vector3();
		for (let index = 0; index <= many; index++) {
			this.#show({
				clip,
				time: (index / many) * source.duration,
				shown: 0,
			});
			this.#root.updateMatrixWorld(true);
			for (const [number, bone] of bones.entries()) {
				at.setFromMatrixPosition(bone.matrixWorld);
				tracks[number]?.y.push(at.y);
				tracks[number]?.z.push(at.z);
			}
		}
		this.#show(before);
		this.#root.updateMatrixWorld(true);
		return paceOf(tracks, source.duration / many, this.size[1]);
	}

	/** Moments of a clip that one would hear: something lands, stops, or swings fastest. */
	momentsOf(clip: string): Moment[] {
		const source = this.#sources.get(clip);
		if (!source || !this.#root || source.duration <= 0) return [];
		// A part turns around its own zero, which stays where it is. Its far end is what hits something.
		const moving: { one: Object3D; name: string; end: Vector3 }[] = [];
		this.#root.traverse((one) => {
			const { geometry, isMesh } = one as Mesh;
			const name = one.name || one.parent?.name || "";
			if ((one as Bone).isBone) moving.push({ one, name, end: new Vector3() });
			if (!isMesh) return;
			geometry.computeBoundingBox();
			const box = geometry.boundingBox;
			if (!box) return;
			const far = (low: number, high: number) =>
				Math.abs(low) > Math.abs(high) ? low : high;
			const middle = box.getCenter(new Vector3());
			moving.push({ one, name, end: middle });
			const { min, max } = box;
			moving.push({
				one,
				name,
				end: new Vector3(
					far(min.x, max.x),
					far(min.y, max.y),
					far(min.z, max.z),
				),
			});
		});
		const before = this.#position;
		const many = Math.min(900, Math.max(8, Math.round(source.duration * 60)));
		const seconds = source.duration / many;
		const paths = moving.map(({ name }) => ({ name, points: [] as Point[] }));
		const at = new Vector3();
		for (let index = 0; index <= many; index++) {
			this.#show({ clip, time: index * seconds, shown: 0 });
			this.#root.updateMatrixWorld(true);
			for (const [number, { one, end }] of moving.entries()) {
				paths[number]?.points.push(
					toPoint(at.copy(end).applyMatrix4(one.matrixWorld)),
				);
			}
		}
		this.#show(before);
		this.#root.updateMatrixWorld(true);
		return momentsIn(paths, seconds, Math.max(...this.size));
	}

	setSpeed(speed: number) {
		this.#speed = speed;
	}

	/** Which clips play, and which part of one. */
	setLock(lock: string[], range: Range | null = null) {
		this.#lock = lock;
		this.#range = range;
	}

	// Marks and pictures

	/** A place on the canvas, in pixels from its corner. */
	pick(x: number, y: number): Picked | null {
		if (!this.#root) return null;
		const { width: w, height: h } = this.#size;
		if (x < 0 || y < 0 || x >= w || y >= h) return null;
		const renderer = this.#renderer;
		const target = new WebGLRenderTarget(1, 1);
		const paint = new Uint8Array(4);
		const camera = this.#camera.clone();
		camera.setViewOffset(w, h, x, y, 1, 1);
		const hidden = [
			this.#floor.mesh,
			this.#shade,
			...this.#lights.backdrops,
			...this.#bones,
			...(this.#player ? [this.#player.group] : []),
			...(this.#walker ? [this.#walker.avatar.group] : []),
		].filter(({ visible }) => visible);
		for (const one of hidden) one.visible = false;
		const meshes = [...this.#looks.keys()];
		const shown = new Map(meshes.map((mesh) => [mesh, mesh.material]));
		const clear = renderer.getClearColor(new Color());
		const { environment, fog } = this.#scene;
		const { toneMapping } = renderer;
		// Each part gets a color of its own, so one pixel says which it is. That works the same for parts that bones move.
		for (const [index, mesh] of meshes.entries()) {
			mesh.material = numbered(index + 1);
		}
		this.#scene.environment = null;
		this.#scene.fog = null;
		renderer.setRenderTarget(target);
		renderer.setClearColor(0x000000);
		renderer.toneMapping = 0;
		renderer.clear();
		renderer.render(this.#scene, camera);
		renderer.readRenderTargetPixels(target, 0, 0, 1, 1, paint);
		const [r = 0, g = 0, b = 0] = paint;
		const mesh = meshes[(r << 16) + (g << 8) + b - 1];
		let point: Vector3 | undefined;
		if (mesh) {
			for (const one of meshes) one.material = depthPaint;
			renderer.clear();
			renderer.render(this.#scene, camera);
			renderer.readRenderTargetPixels(target, 0, 0, 1, 1, paint);
			const [d0 = 0, d1 = 0, d2 = 0] = paint;
			const depth = d0 / 255 + d1 / 255 / 255 + d2 / 255 / 255 / 255;
			const ray = new Vector3((x / w) * 2 - 1, -(y / h) * 2 + 1, 0.5).unproject(
				this.#camera,
			);
			const way = ray.sub(this.#camera.position).normalize();
			const ahead = this.#camera.getWorldDirection(new Vector3());
			point = this.#camera.position
				.clone()
				.addScaledVector(way, (depth * this.#camera.far) / way.dot(ahead));
		}
		for (const [one, material] of shown) one.material = material;
		for (const one of hidden) one.visible = true;
		this.#scene.environment = environment;
		this.#scene.fog = fog;
		renderer.setRenderTarget(null);
		renderer.setClearColor(clear);
		renderer.toneMapping = toneMapping;
		target.dispose();
		this.redraw();
		if (!mesh || !point) return null;
		return {
			point: toPoint(point),
			part: nameOf(mesh),
			bone: this.#boneNear(mesh, point),
		};
	}

	#boneNear(mesh: Mesh, point: Vector3) {
		const { skeleton } = mesh as SkinnedMesh;
		if (!skeleton) return null;
		const [from, to, on] = [new Vector3(), new Vector3(), new Vector3()];
		let best: { name: string; distance: number } | undefined;
		for (const bone of skeleton.bones) {
			bone.getWorldPosition(from);
			const next = bone.children.find((one) => (one as Bone).isBone);
			if (next) next.getWorldPosition(to);
			else to.copy(from);
			const way = to.clone().sub(from);
			const share = way.lengthSq()
				? on.copy(point).sub(from).dot(way) / way.lengthSq()
				: 0;
			on.copy(from).addScaledVector(way, Math.min(1, Math.max(0, share)));
			const distance = on.distanceTo(point);
			if (!best || distance < best.distance)
				best = { name: bone.name, distance };
		}
		return best?.name ?? null;
	}

	/** Where a point of the model is on the canvas, or null behind the camera. */
	project([x, y, z]: Point) {
		const at = new Vector3(x, y, z).project(this.#camera);
		if (at.z > 1 || at.z < -1) return null;
		return {
			x: ((at.x + 1) / 2) * this.#size.width,
			y: ((1 - at.y) / 2) * this.#size.height,
		};
	}

	/** A picture of what's on the canvas, or of a part of it, no larger than an agent can use. */
	async picture(
		{
			x = 0,
			y = 0,
			width = this.#size.width,
			height = this.#size.height,
			mark,
		}: {
			x?: number;
			y?: number;
			width?: number;
			height?: number;
			/** Gets a ring around it. */
			mark?: { x: number; y: number };
		} = {},
		most = 1280,
	): Promise<Blob> {
		const density = this.#renderer.getPixelRatio();
		// A small part is drawn again, larger, so it's sharp.
		const closer = Math.min(
			4,
			Math.max(density, most / Math.max(width, height)),
		);
		const { width: w, height: h } = this.#size;
		const isPart = width < w * 0.98 || height < h * 0.98;
		if (isPart) {
			this.#renderer.setPixelRatio(1);
			this.#renderer.setSize(width * closer, height * closer, false);
			this.#lights.resize(width * closer, height * closer, 1);
			this.#camera.setViewOffset(w, h, x, y, width, height);
		}
		this.draw();
		const scale = Math.min(
			1,
			most / Math.max(this.canvas.width, this.canvas.height),
		);
		const out = document.createElement("canvas");
		out.width = Math.max(1, Math.round(this.canvas.width * scale));
		out.height = Math.max(1, Math.round(this.canvas.height * scale));
		const context = out.getContext("2d");
		context?.drawImage(this.canvas, 0, 0, out.width, out.height);
		if (isPart) {
			this.#camera.clearViewOffset();
			this.#renderer.setPixelRatio(density);
			this.#renderer.setSize(w, h, false);
			this.#lights.resize(w, h, density);
			this.draw();
		}
		if (mark && context) {
			const at = [
				((mark.x - x) / width) * out.width,
				((mark.y - y) / height) * out.height,
			] as const;
			for (const [color, line] of [
				["rgb(20 18 24 / 80%)", 7],
				["#f7f5fb", 3],
			] as const) {
				context.strokeStyle = color;
				context.lineWidth = line;
				context.beginPath();
				context.arc(...at, 18, 0, Math.PI * 2);
				context.stroke();
			}
		}
		return new Promise((done, failed) =>
			out.toBlob(
				(blob) =>
					blob ? done(blob) : failed(new Error("The picture is empty.")),
				"image/webp",
				0.88,
			),
		);
	}

	// Walking

	/** Puts a player on the map. The mouse belongs to it until it's let go with Escape. */
	startWalk() {
		if (!this.#root || this.#kind !== "map") return;
		if (!this.#walker) {
			this.#walker = new Walker(this.#root, this.#bounds);
			this.#scene.add(this.#walker.avatar.group);
			this.#camera.fov = 70;
			this.#camera.near = 0.1;
			this.#camera.updateProjectionMatrix();
			this.#lights.shineOn(this.#walker.position, 90, true);
			this.#walker.update(0, this.#camera);
			this.#controls.enabled = false;
			window.addEventListener("keydown", this.#onKey);
			window.addEventListener("keyup", this.#onKey);
			document.addEventListener("mousemove", this.#onMouse);
			document.addEventListener("pointerlockchange", this.#onLock);
			this.canvas.addEventListener("wheel", this.#onWheel, { passive: true });
		}
		this.#isWalking = true;
		this.redraw();
		void this.#holdMouse();
	}

	/** It's refused for a second after Escape, so it's asked for twice. */
	async #holdMouse() {
		for (const wait of [0, 1300]) {
			await new Promise((done) => setTimeout(done, wait));
			if (!this.#isWalking || this.#isGone) return;
			try {
				await this.canvas.requestPointerLock();
				return;
			} catch {
				// Once more, or the user has to click again.
			}
		}
		this.#walker?.release();
		this.#isWalking = false;
		this.options.onRelease?.();
	}

	/** Stands still, and gives the mouse back. */
	pauseWalk() {
		if (document.pointerLockElement === this.canvas) document.exitPointerLock();
		this.#walker?.release();
		this.#isWalking = false;
		this.redraw();
	}

	endWalk() {
		if (!this.#walker) return;
		this.pauseWalk();
		window.removeEventListener("keydown", this.#onKey);
		window.removeEventListener("keyup", this.#onKey);
		document.removeEventListener("mousemove", this.#onMouse);
		document.removeEventListener("pointerlockchange", this.#onLock);
		this.canvas.removeEventListener("wheel", this.#onWheel);
		const at = this.#walker.position.clone();
		this.#walker.dispose();
		this.#walker = undefined;
		this.#controls.enabled = true;
		this.#camera.fov = LENS;
		this.#light();
		// Above where it stood, so nobody loses the place.
		this.#place({
			position: toPoint(this.#camera.position.clone().setY(at.y + 14)),
			target: toPoint(at),
		});
	}

	get isOnMap() {
		return this.#walker !== undefined;
	}

	#onKey = (event: KeyboardEvent) => {
		if (!this.#isWalking) return;
		if (event.code === "KeyR" && event.type === "keydown")
			this.#walker?.reset();
		if (/^(Key[WASDR]|Arrow\w+|Space|Shift\w+)$/.test(event.code)) {
			event.preventDefault();
			this.#walker?.key(event.code, event.type === "keydown");
		}
	};
	#onMouse = ({ movementX, movementY }: MouseEvent) => {
		if (document.pointerLockElement !== this.canvas) return;
		this.#walker?.look(movementX, movementY);
	};
	#onWheel = ({ deltaY }: WheelEvent) => {
		if (this.#isWalking) this.#walker?.zoom(deltaY);
	};
	#onLock = () => {
		if (document.pointerLockElement === this.canvas) return;
		if (!this.#isWalking) return;
		this.#walker?.release();
		this.#isWalking = false;
		this.options.onRelease?.();
	};

	/** Moves the player without a keyboard, for pictures and tests. */
	steer(seconds: number, codes: string[]) {
		if (!this.#root) return null;
		this.#walker ??= new Walker(this.#root, this.#bounds);
		this.#scene.add(this.#walker.avatar.group);
		for (const code of codes) this.#walker.key(code, true);
		for (let at = 0; at < seconds; at += 1 / 60) {
			this.#walker.update(1 / 60, this.#camera);
		}
		this.#walker.release();
		this.draw();
		return toPoint(this.#walker.position);
	}

	// Drawing

	#tick = (now: number) => {
		this.#frame = requestAnimationFrame(this.#tick);
		const seconds = Math.min(0.1, (now - (this.#last || now)) / 1000);
		this.#last = now;
		if (this.#glide) {
			const { from, to, at, seconds: length } = this.#glide;
			const share = Math.min(1, (now - at) / 1000 / length);
			const eased = 1 - (1 - share) ** 3;
			const between = (a: Point, b: Point) =>
				new Vector3(...a).lerp(new Vector3(...b), eased);
			this.#camera.position.copy(between(from.position, to.position));
			this.#controls.target.copy(between(from.target, to.target));
			if (share === 1) this.#glide = undefined;
			this.redraw();
		}
		if (this.#isPlaying && this.#clips.length > 0) {
			this.#travel(seconds * this.#speed);
			this.#show(
				advance(
					this.#clips,
					this.#position,
					seconds * this.#speed * (this.#rates[this.#position.clip] ?? 1),
					{ lock: this.#lock, range: this.#range },
				),
			);
		}
		if (this.#player) {
			// Beside someone who walks, the player walks along.
			const pace = this.#paces[this.#position.clip] ?? 0;
			const share = this.#isPlaying ? this.#speed : 0;
			this.#player.update(pace ? seconds * share : seconds, pace, false);
			this.redraw();
		}
		if (this.#walker) {
			if (this.#isWalking) {
				this.#walker.update(seconds, this.#camera);
				this.#lights.shineOn(this.#walker.position, 90, true);
				this.redraw();
			}
		} else this.#controls.update();
		if (this.#reveal) this.#rise(now);
		if (!this.#isDirty) return;
		this.#isDirty = false;
		this.draw();
		this.options.onFrame?.(this.state);
	};

	/** The finished model comes up from the floor, behind a cut that moves through it. */
	#rise(now: number) {
		if (!this.#reveal) return;
		const share = Math.min(1, (now - this.#reveal.at) / 1100);
		const { min, max } = this.#bounds;
		const eased = 1 - (1 - share) ** 3;
		this.#cut.constant = min.y + (max.y - min.y) * eased * 1.02;
		this.#renderer.clippingPlanes = share < 1 ? [this.#cut] : [];
		if (share === 1) this.#reveal = undefined;
		this.redraw();
	}

	draw() {
		for (const { visible } of [this.#floor.mesh]) {
			// Seen from below, the floor would hide everything.
			if (visible) {
				this.#shade.visible = this.#camera.position.y > groundOf(this.#bounds);
			}
		}
		this.#lights.standAway(
			this.#kind === "map"
				? this.#bounds.distanceToPoint(this.#camera.position)
				: 0,
		);
		this.#lights.render();
	}

	dispose() {
		this.#isGone = true;
		cancelAnimationFrame(this.#frame);
		this.setPlayer(false);
		this.#clear();
		this.#controls.dispose();
		this.#lights.dispose();
		this.#renderer.dispose();
		this.#renderer.forceContextLoss();
	}
}

/** The exporter splits a part with several materials, and numbers the pieces. */
const nameOf = (mesh: Mesh) => {
	const parent = mesh.parent;
	const isPiece = parent && (parent as Group).isGroup && parent.parent;
	return String((isPiece ? parent.name : mesh.name) || "a part without a name");
};

const paints = new Map<number, MeshBasicMaterial>();
const numbered = (id: number) => {
	const known = paints.get(id);
	if (known) return known;
	const paint = new MeshBasicMaterial({ toneMapped: false, side: 2 });
	paint.color.setHex(id, SRGBColorSpace);
	// The number has to come out exactly, so it isn't turned into light and back.
	paint.color.r = ((id >> 16) & 255) / 255;
	paint.color.g = ((id >> 8) & 255) / 255;
	paint.color.b = (id & 255) / 255;
	paints.set(id, paint);
	return paint;
};

/** How far away each pixel is, spread over three colors. */
const depthPaint = new MeshBasicMaterial({ toneMapped: false, side: 2 });
depthPaint.onBeforeCompile = (shader) => {
	shader.vertexShader = shader.vertexShader
		.replace("#include <common>", "#include <common>\nvarying float vAway;")
		.replace(
			"#include <project_vertex>",
			"#include <project_vertex>\nvAway = -mvPosition.z;",
		);
	shader.fragmentShader = shader.fragmentShader
		.replace(
			"#include <common>",
			"#include <common>\nvarying float vAway;\nuniform float reach;",
		)
		.replace(
			"#include <dithering_fragment>",
			`float d = clamp(vAway / reach, 0., .99999);
			vec3 e = fract(vec3(1., 255., 65025.) * d);
			e -= e.yzz * vec3(1. / 255., 1. / 255., 0.);
			gl_FragColor = vec4(e, 1.);`,
		);
	shader.uniforms.reach = depthReach;
};
const depthReach = { value: 1 };
depthPaint.onBeforeRender = (_renderer, _scene, camera) => {
	depthReach.value = (camera as PerspectiveCamera).far;
};
