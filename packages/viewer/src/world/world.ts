import * as THREE from "three";
import { type Cube, colors, type Pose, type Shape } from "./shapes";

// The world of small cubes that a new user meets first. The same cubes become one thing after another: they fly to their next
// place, and take on its color. All of it is drawn small and then enlarged as dithered pixels, like the rest of the app.

const MOST = 7000;
const FRAME = 1000 / 60;
const LIFT = 7;
/** The longest step from one frame to the next, in seconds. */
const LONGEST = 1 / 24;

/** How far into a flight a cube is, from 0 to 1. */
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

const PIXELS = {
	vertexShader: /* glsl */ `
		varying vec2 at;
		void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
	`,
	fragmentShader: /* glsl */ `
		uniform sampler2D picture;
		uniform vec2 cells;
		/** Where a burst began, how far its wave is, and how strong it still is. */
		uniform vec4 burst;
		varying vec2 at;
		float bayer2(vec2 p) { p = floor(p); return fract(p.x / 2.0 + p.y * p.y * 0.75); }
		float bayer8(vec2 p) { return bayer2(0.25 * p) * 0.0625 + bayer2(0.5 * p) * 0.25 + bayer2(p); }
		void main() {
			vec2 cell = floor(at * cells);
			vec4 found = texture2D(picture, (cell + 0.5) / cells);
			float turn = bayer8(cell) - 0.5;
			// A few steps of light for each color. The pattern mixes them, so nothing looks like a smooth render.
			const float steps = 8.0;
			vec3 light = pow(max(found.rgb, 0.0), vec3(1.0 / 2.2));
			// Only how bright it is goes in steps. Colors that did would drift into others.
			float most = max(max(light.r, light.g), max(light.b, 0.001));
			light *= (floor(most * steps + 0.5 + turn * 0.8) / steps) / most;
			float shown = step(0.5 + turn * 0.98, found.a);
			vec4 made = vec4(light * shown, shown);
			if (burst.w > 0.0 && shown < 0.5) {
				vec2 away = (cell / cells - burst.xy) * vec2(cells.x / cells.y, 1.0);
				float far = length(away);
				float wave = exp(-pow((far - burst.z) / 0.07, 2.0)) * 0.75;
				float inside = smoothstep(burst.z, 0.0, far) * 0.55;
				float on = step(0.5 - turn * 0.98, (wave + inside) * burst.w);
				made = vec4(vec3(0.81, 0.796, 0.847) * on, on) * 0.9;
			}
			gl_FragColor = made;
		}
	`,
};

/** Each side of a cube, with a lighter edge where the light comes from and a darker one across from it. */
function face() {
	const wide = 16;
	const data = new Uint8Array(wide * wide * 4);
	for (let y = 0; y < wide; y++)
		for (let x = 0; x < wide; x++) {
			const isDark = x > wide - 3 || y < 2;
			const isLight = x < 2 || y > wide - 3;
			const light = isDark ? 196 : isLight ? 255 : 236;
			data.set([light, light, light, 255], (y * wide + x) * 4);
		}
	const texture = new THREE.DataTexture(data, wide, wide);
	texture.generateMipmaps = true;
	texture.minFilter = THREE.LinearMipmapLinearFilter;
	texture.magFilter = THREE.LinearFilter;
	texture.needsUpdate = true;
	return texture;
}

type Flight = {
	from: THREE.Vector3;
	to: THREE.Vector3;
	fromColor: THREE.Color;
	toColor: THREE.Color;
	fromSize: number;
	toSize: number;
	delay: number;
	/** Its number in what the cubes form on the way, and whether it's only there for that. */
	number: number;
	part: string;
	/** Which way it tumbles on the way. */
	spin: THREE.Vector3;
};

/** What the cubes form on their way from one shape to the next. */
export type Way = "galaxy" | "tornado" | "sea" | "globe" | "warp" | "helix";

/** At least so many cubes take part in it, however small the shapes are. */
const CROWD = 2800;

/** Where a cube is in what they form, around the middle, after so many seconds. */
function formed(
	way: Way,
	number: number,
	all: number,
	time: number,
	place: THREE.Vector3,
) {
	const share = number / all;
	const [one, two, three] = [
		(number * 0.618) % 1,
		(number * 0.7548) % 1,
		(number * 0.5698) % 1,
	];
	const round = number * 2.399;
	if (way === "galaxy") {
		const far = 7 + two ** 0.8 * 40;
		const angle =
			(number % 3) * 2.094 +
			two * 3.6 +
			(one - 0.5) * 0.75 +
			time * (3.4 - two * 1.5);
		return place.set(
			Math.cos(angle) * far,
			(three - 0.5) * (12 - two * 9),
			Math.sin(angle) * far,
		);
	}
	if (way === "tornado") {
		const high = share ** 0.75;
		const far = 2.5 + high ** 1.6 * 25 + one * 3;
		const angle = round + time * (7 - high * 3.4);
		return place.set(
			Math.cos(angle) * far + Math.sin(time * 3 + high * 4) * 3,
			high * 46 - 19,
			Math.sin(angle) * far,
		);
	}
	if (way === "sea") {
		const wide = Math.ceil(Math.sqrt(all * 1.5));
		const x = ((number % wide) - wide / 2) * 1.55;
		const z = (Math.floor(number / wide) - all / wide / 2) * 1.55;
		return place.set(
			x,
			Math.sin(x * 0.17 + time * 5) * 3.6 +
				Math.cos(z * 0.21 - time * 3.6) * 2.8 -
				5,
			z,
		);
	}
	if (way === "globe") {
		const high = 1 - 2 * share;
		const wide = Math.sqrt(1 - high * high);
		const far = 19 + Math.sin(high * 7 + time * 7) * 2.2;
		const angle = round + time * 2.6;
		return place.set(
			Math.cos(angle) * wide * far,
			high * far,
			Math.sin(angle) * wide * far,
		);
	}
	if (way === "helix") {
		const high = (share - 0.5) * 78;
		const isStep = one < 0.3;
		const far = isStep ? 12 * (two * 2 - 1) : 12 + (two - 0.5) * 3.4;
		const level = isStep ? Math.round(high / 4) * 4 : high;
		const angle = level * 0.13 + (number % 2) * Math.PI + time * 4.2;
		return place.set(
			Math.cos(angle) * far,
			level + (three - 0.5) * (isStep ? 0.8 : 3),
			Math.sin(angle) * far,
		);
	}
	// Past the viewer, from the middle of the view outward
	const along = (two + time * 1.15) % 1;
	const far = 3 + along ** 1.7 * 66;
	const angle = Math.floor(one * 22) * (Math.PI / 11) + time * 0.9;
	return place.set(
		Math.cos(angle) * far,
		Math.sin(angle) * far * 0.8,
		20 - along * 30,
	);
}

type Stand = {
	pivot: readonly [x: number, y: number, z: number];
	by: number;
	sinLean: number;
	cosLean: number;
	sin: number;
	cos: number;
	x: number;
	y: number;
	z: number;
};

export type WorldOptions = {
	/** How many pixels of the screen one of its own covers. */
	cell?: number;
	/** How long the first shape takes to come together. */
	seconds?: number;
	/** Nothing moves by itself, and shapes change at once. */
	isStill?: boolean;
};

export class World {
	readonly #renderer: THREE.WebGLRenderer;
	readonly #scene = new THREE.Scene();
	readonly #camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 400);
	readonly #cubes: THREE.InstancedMesh;
	readonly #face = face();
	readonly #target = new THREE.WebGLRenderTarget(1, 1, {
		minFilter: THREE.NearestFilter,
		magFilter: THREE.NearestFilter,
		type: THREE.HalfFloatType,
	});
	readonly #screen = new THREE.Scene();
	readonly #flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
	readonly #pixels: THREE.ShaderMaterial;
	/** How many pixels it's drawn with. */
	readonly #cells = new THREE.Vector2(1, 1);
	readonly #sun = new THREE.DirectionalLight(0xfffaf2, 3);
	readonly #flights: Flight[] = [];
	readonly #cell: number;
	readonly #isStill: boolean;
	#goesOn = false;
	/** The cubes have the colors of the shape already. */
	#isColored = false;
	readonly #between = new THREE.Vector3();
	#shape: Shape;
	/** Where its middle is in the view, from the middle of the view, as a part of it. */
	readonly #spot = new THREE.Vector3(0, 0, 1);
	readonly #wanted = new THREE.Vector3(0, 0, 1);
	/**
	 * Its own clock, in milliseconds. It never jumps: when the PC is busy for a moment, the cubes wait too, instead of being
	 * somewhere else all of a sudden.
	 */
	#time = 0;
	#begun = 0;
	/** Since when its parts move, which can be longer than it's there. */
	#since = 0;
	#burstAt = 0;
	#burstPower = 0;
	#way?: Way;
	/** Whether they come out of the middle, instead of from where they are. */
	#isBurst = false;
	#many = CROWD;
	readonly #burst = new THREE.Vector4();
	readonly #now = {
		place: new THREE.Vector3(),
		color: new THREE.Color(),
		go: 0,
		size: 0,
	};
	#seconds = 1.5;
	#size = 30;
	#around = 0.7;
	#above = 0.5;
	readonly #middle = new THREE.Vector3();
	/** Where the pointer is, from -1 to 1. */
	readonly #pointer = new THREE.Vector2();
	readonly #lean = new THREE.Vector2();
	#frame = 0;
	#last = 0;
	#aspect = 1;

	constructor(
		canvas: HTMLCanvasElement,
		first: Shape,
		{ cell = 2, isStill = false, seconds = 1.9 }: WorldOptions = {},
	) {
		this.#cell = cell;
		this.#isStill = isStill;
		this.#shape = first;
		this.#renderer = new THREE.WebGLRenderer({
			canvas,
			alpha: true,
			antialias: false,
			powerPreference: "low-power",
		});
		this.#renderer.setClearColor(0, 0);
		this.#renderer.shadowMap.enabled = true;
		this.#renderer.shadowMap.type = THREE.PCFShadowMap;
		this.#renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
		this.#cubes = new THREE.InstancedMesh(
			new THREE.BoxGeometry(1, 1, 1),
			new THREE.MeshLambertMaterial({ map: this.#face }),
			MOST,
		);
		this.#cubes.instanceColor = new THREE.InstancedBufferAttribute(
			new Float32Array(MOST * 3),
			3,
		);
		this.#cubes.castShadow = true;
		this.#cubes.receiveShadow = true;
		this.#cubes.frustumCulled = false;
		this.#scene.add(this.#cubes);
		this.#scene.add(new THREE.HemisphereLight(0xe2e0f4, 0x37333f, 1.25));
		this.#sun.position.set(-24, 52, 34);
		this.#sun.castShadow = true;
		this.#sun.shadow.mapSize.set(1024, 1024);
		this.#sun.shadow.bias = -0.002;
		this.#sun.shadow.normalBias = 0.04;
		const { camera } = this.#sun.shadow;
		camera.left = camera.bottom = -34;
		camera.right = camera.top = 34;
		camera.far = 160;
		this.#scene.add(this.#sun);
		this.#pixels = new THREE.ShaderMaterial({
			...PIXELS,
			uniforms: {
				picture: { value: this.#target.texture },
				cells: { value: this.#cells },
				burst: { value: this.#burst },
			},
			transparent: true,
			depthTest: false,
		});
		this.#screen.add(
			new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.#pixels),
		);
		this.#target.texture.colorSpace = THREE.LinearSRGBColorSpace;
		this.#size = first.size;
		this.#middle.set(...first.middle);
		this.#look(1);
		// The first time, they come from everywhere.
		for (let index = 0; index < MOST; index++) {
			const [a, b] = [index * 2.399, 1 - (2 * (index + 0.5)) / MOST];
			const wide = Math.sqrt(1 - b * b);
			const far = 26 + (index % 17);
			this.#flights.push({
				from: new THREE.Vector3(
					Math.cos(a) * wide * far,
					b * far,
					Math.sin(a) * wide * far,
				),
				to: new THREE.Vector3(),
				fromColor: new THREE.Color(colors.stone),
				toColor: new THREE.Color(colors.stone),
				fromSize: 0,
				toSize: 0,
				delay: 0,
				number: index,
				part: "",
				spin: new THREE.Vector3(),
			});
		}
		this.#send(first.cubes, seconds, undefined, true);
	}

	/** Moves it in the view: to the right and up as parts of the view, and how large. */
	place(right: number, up: number, zoom = 1, isAtOnce = false) {
		this.#wanted.set(right, up, zoom);
		if (isAtOnce || this.#isStill) this.#spot.copy(this.#wanted);
	}

	/** The cubes become this, in so many seconds, and form something else on the way if there's a `way`. */
	become(shape: Shape, wanted = 1.5, form?: Way, isBurst = false) {
		if (shape === this.#shape) return;
		const now = this.#time;
		// Whoever goes on while they're still on their way is in a hurry, so they go straight there.
		const isHurried =
			!isBurst &&
			this.#way !== undefined &&
			now - this.#begun < this.#seconds * 700;
		const way = isHurried ? undefined : form;
		const seconds = isHurried ? Math.min(wanted, 1.3) : wanted;
		// Wherever each of them is right now is where it starts from.
		const before = this.#flights.map((_, index) => {
			const { place, color, size } = this.#where(index, now);
			return { place: place.clone(), color: color.clone(), size };
		});
		const goesOn = !way && shape.family && shape.family === this.#shape.family;
		if (!goesOn) this.#since = now;
		this.#goesOn = Boolean(goesOn);
		this.#shape = shape;
		this.#flights.forEach((flight, index) => {
			const { place, color, size } = before[index] as (typeof before)[number];
			flight.from.copy(place);
			flight.fromColor.copy(color);
			flight.fromSize = size;
		});
		this.#isBurst = isBurst;
		this.#send(shape.cubes, seconds, this.#isStill ? undefined : way);
		if (this.#isStill) {
			this.#look(1);
			this.draw();
		}
	}

	/** Everything is where it belongs, at once. */
	hurry() {
		this.#begun = Math.min(this.#begun, this.#time - this.#seconds * 1000);
	}

	#send(cubes: Cube[], seconds: number, way?: Way, isFirst = false) {
		this.#way = way;
		this.#isColored = false;
		const wanted = cubes.slice(0, MOST);
		const free = new Set(this.#flights.keys());
		const left: Cube[] = [];
		const known = new Map<string, number>();
		// What stays the same stays where it is.
		this.#flights.forEach(({ to, toColor, toSize, part }, index) => {
			if (toSize > 0 && !way)
				known.set(`${to.x},${to.y},${to.z},${toColor.getHex()},${part}`, index);
		});
		const give = (cube: Cube, index: number, delay: number) => {
			const flight = this.#flights[index] as Flight;
			free.delete(index);
			flight.to.set(cube.x, cube.y, cube.z);
			flight.toColor.set(colors[cube.color]);
			flight.toSize = cube.size ?? 1;
			flight.delay = delay;
			flight.part = cube.part ?? "";
			const turn = ((index * 7) % 13) / 13 - 0.5;
			flight.spin.set(turn * 5, (((index * 5) % 11) / 11 - 0.5) * 6, turn * 3);
		};
		for (const cube of wanted) {
			const key = `${cube.x},${cube.y},${cube.z},${new THREE.Color(colors[cube.color]).getHex()},${cube.part ?? ""}`;
			const index = known.get(key);
			if (index === undefined || !free.has(index)) left.push(cube);
			else give(cube, index, 0);
		}
		// Bottom first, and from the left, so it grows like something that's being built.
		const order = (x: number, y: number, z: number) =>
			y * 1.7 + x * 0.5 + z * 0.3;
		left.sort((a, b) => order(a.x, a.y, a.z) - order(b.x, b.y, b.z));
		const ready = [...free].sort((a, b) => {
			const [one, two] = [
				this.#flights[a] as Flight,
				this.#flights[b] as Flight,
			];
			return (
				two.fromSize - one.fromSize ||
				order(one.from.x, one.from.y, one.from.z) -
					order(two.from.x, two.from.y, two.from.z)
			);
		});
		left.forEach((cube, place) => {
			const index = ready[place];
			if (index === undefined) return;
			const flight = this.#flights[index] as Flight;
			if (flight.fromSize < 0.05 && !isFirst) {
				// New ones appear close to where they belong.
				flight.from.set(
					cube.x + (((place * 7) % 9) - 4),
					cube.y + 12 + (place % 5),
					cube.z + (((place * 5) % 9) - 4),
				);
				flight.fromColor.set(colors[cube.color]);
			}
			give(cube, index, (place / Math.max(1, left.length)) * 0.5);
			// The word comes together before what flies around it.
			if (way && this.#isBurst)
				flight.delay =
					cube.part?.[0] === "w"
						? ((cube.x + 26) / 52) * 0.5
						: 0.5 + ((place * 0.618) % 1) * 0.5;
			else if (way) flight.delay *= 2;
		});
		if (way) {
			let number = 0;
			const wanted = Math.max(CROWD, left.length);
			const place = new THREE.Vector3();
			// Which cube is where on the way has nothing to do with where it goes.
			const mixed = [...ready].sort(
				(a, b) => ((a * 0.618) % 1) - ((b * 0.618) % 1),
			);
			this.#many = Math.max(
				wanted,
				ready.filter(
					(index) => (this.#flights[index] as Flight).fromSize > 0.05,
				).length,
			);
			let extra = this.#many - left.length;
			for (const index of mixed) {
				const flight = this.#flights[index] as Flight;
				if (free.has(index)) {
					if (extra <= 0) continue;
					extra--;
					free.delete(index);
					const like = left[(index * 7) % left.length];
					flight.to.set(like?.x ?? 0, like?.y ?? 0, like?.z ?? 0);
					flight.toColor.set(
						colors[
							index % 3
								? (like?.color ?? "ash")
								: ((["white", "violet", "cloud", "gold", "rose"] as const)[
										index % 5
									] ?? "white")
						],
					);
					flight.toSize = 0;
					flight.delay = (index * 0.618) % 1;
					flight.part = "";
				}
				flight.number = number++;
				if (flight.fromSize > 0.05) continue;
				// New ones grow where they're needed, or come out of the middle.
				flight.fromSize = 0;
				flight.fromColor.copy(flight.toColor);
				if (this.#isBurst) flight.from.set(0, 0, 0);
				else {
					formed(way, flight.number, this.#many, 0, place);
					flight.from.copy(place).add(new THREE.Vector3(...this.#shape.middle));
				}
			}
		}
		for (const index of free) {
			const flight = this.#flights[index] as Flight;
			flight.to.copy(flight.from).multiplyScalar(1.25);
			flight.to.y += 5;
			flight.toColor.copy(flight.fromColor);
			flight.toSize = 0;
			flight.delay = 0;
			flight.part = "";
		}
		// Without motion they're there already.
		this.#begun = this.#time - (this.#isStill ? 1000 : 0);
		if (way) {
			this.#burstAt = this.#begun;
			this.#burstPower = this.#isBurst ? 1.15 : 0.5;
		}
		this.#seconds = this.#isStill ? 0.001 : seconds;
	}

	/** Where a cube is at a moment, without how its part moves. The answer is only good until the next question. */
	#where(index: number, now: number) {
		const flight = this.#flights[index] as Flight;
		const { from, to } = flight;
		const { place, color } = this.#now;
		const passed = (now - this.#begun) / 1000 / this.#seconds;
		let go: number;
		let tint: number;
		if (this.#way && passed < 1) {
			const late = this.#isBurst ? 0 : ((flight.number * 0.618) % 1) * 0.08;
			const out = 1 - (1 - Math.min(1, Math.max(0, passed - late) / 0.26)) ** 3;
			const t = (passed - 0.32 - flight.delay * 0.26) / 0.41;
			go = ease(Math.min(1, Math.max(0, t)));
			formed(
				this.#way,
				flight.number,
				this.#many,
				passed * this.#seconds,
				this.#between,
			);
			const [x, y, z] = this.#shape.middle;
			this.#between.set(
				this.#between.x + x,
				this.#between.y + y,
				this.#between.z + z,
			);
			place.copy(from).lerp(this.#between, out).lerp(to, go);
			const most = 0.55 + ((flight.number * 0.7548) % 1) * 0.5;
			const size = flight.fromSize + (most - flight.fromSize) * out;
			this.#now.size = size + (flight.toSize - size) * go;
			tint = Math.min(1, out * 0.9 + go);
		} else {
			const t = Math.min(1, Math.max(0, (passed - flight.delay) / 0.5));
			go = this.#way ? 1 : ease(t);
			place.copy(from).lerp(to, go);
			const far = from.distanceTo(to);
			place.y += Math.sin(Math.PI * go) * Math.min(LIFT, far * 0.35);
			this.#now.size = flight.fromSize + (flight.toSize - flight.fromSize) * go;
			tint = go;
		}
		color.copy(flight.fromColor).lerp(flight.toColor, tint);
		this.#now.go = go;
		return this.#now;
	}

	point(x: number, y: number) {
		this.#pointer.set(x, y);
	}

	resize(width: number, height: number) {
		const [w, h] = [Math.max(1, width), Math.max(1, height)];
		const cells = [
			Math.ceil(w / this.#cell),
			Math.ceil(h / this.#cell),
		] as const;
		this.#renderer.setPixelRatio(1);
		this.#renderer.setSize(cells[0] * this.#cell, cells[1] * this.#cell, false);
		this.#target.setSize(...cells);
		this.#cells.set(...cells);
		this.#aspect = cells[0] / cells[1];
		if (!this.#frame) this.draw();
	}

	/** Goes a part of the way to where this shape is best seen from. */
	#look(share: number) {
		const { size, middle, from } = this.#shape;
		this.#size += (size - this.#size) * share;
		this.#around += ((from?.around ?? 0.72) - this.#around) * share;
		this.#above += ((from?.above ?? 0.52) - this.#above) * share;
		this.#middle.lerp(new THREE.Vector3(...middle), share);
	}

	start() {
		const run = (now: number) => {
			this.#frame = requestAnimationFrame(run);
			if (now - this.#last < FRAME - 2) return;
			this.step(Math.min(LONGEST, (now - this.#last) / 1000));
			this.#last = now;
		};
		if (!this.#frame) this.#frame = requestAnimationFrame(run);
	}

	stop() {
		cancelAnimationFrame(this.#frame);
		this.#frame = 0;
	}

	step(seconds: number) {
		this.#time += seconds * 1000;
		this.#look(1 - Math.exp(-seconds * 3.2));
		this.#spot.lerp(this.#wanted, 1 - Math.exp(-seconds * 3.6));
		this.#lean.lerp(this.#pointer, 1 - Math.exp(-seconds * 4));
		this.draw();
	}

	/** Every cube on its way, each at its own moment. */
	#fly(now: number, time: number, awake: number) {
		const shape = this.#shape;
		this.#isColored = false;
		const poses = new Map<string, Pose | undefined>();
		const matrix = new THREE.Matrix4();
		const turn = new THREE.Quaternion();
		const angle = new THREE.Euler();
		const scale = new THREE.Vector3();
		const array = this.#cubes.instanceColor?.array as Float32Array;
		let count = 0;
		for (let index = 0; index < MOST; index++) {
			const { part, spin } = this.#flights[index] as Flight;
			const { place, go, color, size } = this.#where(index, now);
			let large = size;
			if (size < 0.02) continue;
			const tumble = Math.sin(Math.PI * go);
			angle.set(spin.x * tumble, spin.y * tumble, spin.z * tumble);
			if (part && shape.move) {
				if (!poses.has(part)) poses.set(part, shape.move(part, time));
				const pose = poses.get(part);
				if (pose) {
					const share = awake * go;
					const [px, , pz] = shape.pivots?.[part] ?? [0, 0, 0];
					const py = shape.pivots?.[part]?.[1] ?? 0;
					const lean = (pose.lean ?? 0) * share;
					const about = (pose.turn ?? 0) * share;
					if (lean) {
						const [dy, dz] = [place.y - py, place.z - pz];
						place.y = py + dy * Math.cos(lean) - dz * Math.sin(lean);
						place.z = pz + dy * Math.sin(lean) + dz * Math.cos(lean);
					}
					if (about) {
						const [dx, dz] = [place.x - px, place.z - pz];
						place.x = px + dx * Math.cos(about) + dz * Math.sin(about);
						place.z = pz - dx * Math.sin(about) + dz * Math.cos(about);
						angle.y += about;
					}
					if (pose.scale !== undefined) {
						const by = 1 + (pose.scale - 1) * share;
						place.set(
							px + (place.x - px) * by,
							py + (place.y - py) * by,
							pz + (place.z - pz) * by,
						);
						large *= by;
					}
					place.x += (pose.x ?? 0) * share;
					place.y += (pose.y ?? 0) * share;
					place.z += (pose.z ?? 0) * share;
				}
			}
			turn.setFromEuler(angle);
			matrix.compose(place, turn, scale.setScalar(large * (1 - tumble * 0.22)));
			this.#cubes.setMatrixAt(count, matrix);
			array[count * 3] = color.r;
			array[count * 3 + 1] = color.g;
			array[count * 3 + 2] = color.b;
			count++;
		}
		this.#cubes.count = count;
		this.#cubes.instanceMatrix.needsUpdate = true;
		if (this.#cubes.instanceColor) this.#cubes.instanceColor.needsUpdate = true;
	}

	/** Every cube is there. Only parts still move, so each part is worked out once and its cubes just follow. */
	#rest(time: number, awake: number) {
		const shape = this.#shape;
		const array = this.#cubes.instanceMatrix.array as Float32Array;
		const tints = this.#cubes.instanceColor?.array as Float32Array;
		const parts = new Map<string, Stand>();
		let count = 0;
		for (let index = 0; index < MOST; index++) {
			const { to, toSize, toColor, part } = this.#flights[index] as Flight;
			if (toSize < 0.02) continue;
			let stand = parts.get(part);
			if (!stand) {
				stand = this.#stand(shape, part, time, awake);
				parts.set(part, stand);
			}
			const { pivot, by, sinLean, cosLean, sin, cos } = stand;
			let y = to.y - pivot[1];
			let z = to.z - pivot[2];
			const x = to.x - pivot[0];
			[y, z] = [y * cosLean - z * sinLean, y * sinLean + z * cosLean];
			const size = toSize * by;
			const spot = count * 16;
			array[spot] = cos * size;
			array[spot + 1] = 0;
			array[spot + 2] = -sin * size;
			array[spot + 4] = 0;
			array[spot + 5] = size;
			array[spot + 6] = 0;
			array[spot + 8] = sin * size;
			array[spot + 9] = 0;
			array[spot + 10] = cos * size;
			array[spot + 12] = pivot[0] + (x * cos + z * sin) * by + stand.x;
			array[spot + 13] = pivot[1] + y * by + stand.y;
			array[spot + 14] = pivot[2] + (z * cos - x * sin) * by + stand.z;
			if (!this.#isColored) toColor.toArray(tints, count * 3);
			count++;
		}
		this.#cubes.count = count;
		this.#cubes.instanceMatrix.needsUpdate = true;
		if (!this.#isColored && this.#cubes.instanceColor)
			this.#cubes.instanceColor.needsUpdate = true;
		this.#isColored = true;
	}

	/** How a part stands at a moment. */
	#stand(shape: Shape, part: string, time: number, awake: number): Stand {
		const pose = part ? shape.move?.(part, time) : undefined;
		const lean = (pose?.lean ?? 0) * awake;
		const turn = (pose?.turn ?? 0) * awake;
		return {
			pivot: shape.pivots?.[part] ?? ([0, 0, 0] as const),
			by: 1 + ((pose?.scale ?? 1) - 1) * awake,
			sinLean: Math.sin(lean),
			cosLean: Math.cos(lean),
			sin: Math.sin(turn),
			cos: Math.cos(turn),
			x: (pose?.x ?? 0) * awake,
			y: (pose?.y ?? 0) * awake,
			z: (pose?.z ?? 0) * awake,
		};
	}

	draw(now = this.#time) {
		const shape = this.#shape;
		const passed = (now - this.#begun) / 1000;
		const time = this.#isStill ? 0.6 : (now - this.#since) / 1000;
		// A part begins to move while its last cubes arrive.
		const awake =
			this.#isStill || this.#goesOn || shape.isAwake
				? 1
				: Math.min(1, Math.max(0, (passed - this.#seconds * 0.75) / 0.7));
		if (passed >= this.#seconds) this.#rest(time, awake);
		else this.#fly(now, time, awake);

		// While the cubes are on their way, the viewer goes around them once and steps back.
		const along = this.#way ? Math.min(1, passed / this.#seconds) : 1;
		const swing = Math.sin(Math.PI * ease(along));
		const isFlat = this.#way === "warp";
		const around =
			this.#around +
			this.#lean.x * 0.22 +
			(isFlat ? 0 : (ease(along) - 1) * Math.PI * 2);
		const above =
			this.#above + this.#lean.y * 0.1 + (isFlat ? 0 : swing * 0.22);
		this.#camera.position
			.set(
				Math.sin(around) * Math.cos(above),
				Math.sin(above),
				Math.cos(around) * Math.cos(above),
			)
			.multiplyScalar(140)
			.add(this.#middle);
		this.#camera.lookAt(this.#middle);
		const half =
			(this.#size / 2) * (1 + swing * 0.18) * Math.max(1, 0.82 / this.#aspect);
		const tall = this.#aspect > 1 ? half : half / this.#aspect;
		const { x, y, z: zoom } = this.#spot;
		const [high, wide] = [tall / zoom, (tall * this.#aspect) / zoom];
		this.#camera.top = high * (1 - 2 * y);
		this.#camera.bottom = -high * (1 + 2 * y);
		this.#camera.right = wide * (1 - 2 * x);
		this.#camera.left = -wide * (1 + 2 * x);
		this.#camera.updateProjectionMatrix();

		const since = this.#burstAt ? (now - this.#burstAt) / 1000 : 9;
		this.#burst.set(
			0.5 + x,
			0.5 + y,
			(1 - Math.exp(-since * 2.6)) * 1.25,
			since < 1.5 ? (1 - since / 1.5) ** 1.4 * this.#burstPower : 0,
		);

		this.#renderer.setRenderTarget(this.#target);
		this.#renderer.clear();
		this.#renderer.render(this.#scene, this.#camera);
		this.#renderer.setRenderTarget(null);
		this.#renderer.clear();
		this.#renderer.render(this.#screen, this.#flat);
	}

	dispose() {
		this.stop();
		this.#cubes.geometry.dispose();
		(this.#cubes.material as THREE.Material).dispose();
		this.#pixels.dispose();
		this.#face.dispose();
		this.#target.dispose();
		this.#renderer.dispose();
		this.#renderer.forceContextLoss();
	}
}
