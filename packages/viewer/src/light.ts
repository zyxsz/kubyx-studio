import {
	AgXToneMapping,
	AmbientLight,
	BackSide,
	Color,
	DirectionalLight,
	Fog,
	HalfFloatType,
	HemisphereLight,
	Mesh,
	NeutralToneMapping,
	PCFShadowMap,
	type PerspectiveCamera,
	PMREMGenerator,
	Scene,
	ShaderChunk,
	ShaderMaterial,
	SphereGeometry,
	SRGBColorSpace,
	type Texture,
	Vector2,
	Vector3,
	VSMShadowMap,
	type WebGLRenderer,
	WebGLRenderTarget,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { GameLight, StageLight } from "./shot";

// Two ways to see a model: in a soft studio with Blender's own way to show colors, and under the sun of a Roblox game. For the
// second one, the numbers are the ones of Roblox's Lighting, from the Project itself when its files have them.

/** What a new Roblox place starts with. */
export const usualLight: GameLight = {
	clock: 14.5,
	latitude: 0,
	brightness: 3,
	ambient: [0.27, 0.27, 0.27],
	outdoor: [0.27, 0.27, 0.27],
	shift: [0, 0, 0],
	diffuse: 1,
	specular: 1,
	exposure: 0,
	fog: null,
	saturation: 0,
	contrast: 0,
	bloom: 1,
	isOwn: false,
};

// Roblox's fog grows evenly from its start to its end. The usual one here begins and ends softly.
ShaderChunk.fog_fragment = ShaderChunk.fog_fragment.replace(
	"smoothstep( fogNear, fogFar, vFogDepth )",
	"clamp( ( vFogDepth - fogNear ) / ( fogFar - fogNear ), 0.0, 1.0 )",
);
/** Seen from this many times as far outside of a map, none of the fog is left. */
const CLEARS = 12;

const skyVertex =
	"varying vec3 way; void main() { way = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }";

function sky(
	fragment: string,
	uniforms: Record<string, { value: unknown }> = {},
) {
	const mesh = new Mesh(
		new SphereGeometry(1, 48, 24),
		new ShaderMaterial({
			side: BackSide,
			depthWrite: false,
			depthTest: false,
			uniforms,
			vertexShader: skyVertex,
			fragmentShader: `varying vec3 way; ${fragment}`,
		}),
	);
	mesh.renderOrder = -10;
	// Its size doesn't matter for how it looks. The soft shadows would take a small one for a ball that lies on the floor.
	mesh.scale.setScalar(50_000);
	mesh.frustumCulled = false;
	return mesh;
}

/** Where Roblox's sun is at an hour of the day. */
export function sunAt({ clock, latitude }: GameLight) {
	const angle = ((clock - 6) / 12) * Math.PI;
	const tilt = (latitude * Math.PI) / 180;
	const height = Math.sin(angle);
	const way = new Vector3(
		Math.cos(angle),
		height * Math.cos(tilt),
		Math.abs(height) * Math.sin(tilt) + 0.22,
	);
	// At night, the moon shines from the other side.
	return { way: (height < 0.04 ? way.negate() : way).normalize(), height };
}

const grade = {
	uniforms: {
		tDiffuse: { value: null },
		saturation: { value: 0 },
		contrast: { value: 0 },
	},
	vertexShader:
		"varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
	fragmentShader: `varying vec2 at; uniform sampler2D tDiffuse; uniform float saturation, contrast;
		void main() { vec4 c = texture2D(tDiffuse, at); float g = dot(c.rgb, vec3(.299, .587, .114));
			c.rgb = mix(vec3(g), c.rgb, 1. + saturation); c.rgb = (c.rgb - .5) * (1. + contrast) + .5; gl_FragColor = clamp(c, 0., 1.); }`,
};

/** Everything that decides how bright and in which colors a stage is seen. */
export class StageLights {
	readonly #scene: Scene;
	readonly #renderer: WebGLRenderer;
	readonly #camera: PerspectiveCamera;
	readonly #sun = new DirectionalLight();
	readonly #rim = new DirectionalLight(0xffffff, 0);
	readonly #ambient = new AmbientLight();
	readonly #around = new HemisphereLight();
	readonly #composer: EffectComposer;
	readonly #shade: GTAOPass;
	readonly #glow: UnrealBloomPass;
	readonly #grade = new ShaderPass(grade);
	readonly #studioSky = sky(
		"void main() { float h = normalize(way).y; vec3 c = mix(vec3(.042, .0415, .0445), vec3(.021, .0207, .0228), smoothstep(-.15, .75, abs(h - .08))); gl_FragColor = vec4(c, 1.); }",
	);
	readonly #gameSky = sky(
		`uniform vec3 low, high, sun; uniform float day;
		void main() { vec3 v = normalize(way); float h = v.y;
			vec3 c = mix(low, high, pow(clamp(h, 0., 1.), .52)); c = mix(c, low * .82, smoothstep(0., .4, -h));
			float s = max(dot(v, sun), 0.); c += vec3(1., .93, .8) * (pow(s, 900.) * 6. + pow(s, 24.) * .16) * day; gl_FragColor = vec4(c, 1.); }`,
		{
			low: { value: new Color() },
			high: { value: new Color() },
			sun: { value: new Vector3() },
			day: { value: 1 },
		},
	);
	#studio: Texture | undefined;
	#open: Texture | undefined;
	#light: StageLight = "blender";
	#game: GameLight = usualLight;
	readonly #way = new Vector3(0.55, 1, 0.62).normalize();
	#reach = 1;
	#isMap = false;
	/** Where the fog begins and ends for someone in the map. */
	#fog = { near: 0, far: 0 };

	constructor(
		renderer: WebGLRenderer,
		scene: Scene,
		camera: PerspectiveCamera,
	) {
		this.#renderer = renderer;
		this.#scene = scene;
		this.#camera = camera;
		const { shadow } = this.#sun;
		this.#sun.castShadow = true;
		shadow.mapSize.set(2048, 2048);
		shadow.radius = 4;
		scene.add(
			this.#sun,
			this.#sun.target,
			this.#rim,
			this.#rim.target,
			this.#ambient,
			this.#around,
			this.#studioSky,
			this.#gameSky,
		);
		this.#composer = new EffectComposer(
			renderer,
			new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }),
		);
		this.#shade = new GTAOPass(scene, camera, 1, 1);
		this.#glow = new UnrealBloomPass(new Vector2(1, 1), 0.2, 0.5, 1);
		this.#composer.addPass(new RenderPass(scene, camera));
		this.#composer.addPass(this.#shade);
		this.#composer.addPass(this.#glow);
		this.#composer.addPass(new OutputPass());
		this.#composer.addPass(this.#grade);
	}

	get kind() {
		return this.#light;
	}

	/** Not a part of the model, so nothing there can be clicked. */
	get backdrops() {
		return [this.#studioSky, this.#gameSky];
	}

	set(light: StageLight, game: GameLight | null) {
		this.#light = light;
		this.#game = game ?? usualLight;
		const isGame = light === "game";
		this.#studioSky.visible = !isGame;
		this.#gameSky.visible = isGame;
		if (isGame) this.#toGame();
		else this.#toStudio();
		this.#focus();
	}

	#toStudio() {
		if (!this.#studio) {
			const maker = new PMREMGenerator(this.#renderer);
			this.#studio = maker.fromScene(new RoomEnvironment(), 0.03).texture;
			maker.dispose();
		}
		this.#scene.environment = this.#studio;
		this.#scene.environmentIntensity = 0.78;
		this.#scene.fog = null;
		this.#renderer.toneMapping = AgXToneMapping;
		this.#renderer.toneMappingExposure = 1;
		this.#way.set(0.55, 1, 0.75).normalize();
		this.#sun.color.set(0xfff5e8);
		this.#sun.intensity = 1.9;
		this.#rim.color.set(0xe9ecff);
		this.#rim.intensity = 0.8;
		this.#ambient.intensity = 0;
		this.#around.intensity = 0;
		this.#glow.enabled = false;
		this.#grade.enabled = false;
	}

	#toGame() {
		const game = this.#game;
		const { way, height } = sunAt(game);
		const day = Math.min(1, Math.max(0, height * 3 + 0.15));
		this.#way.copy(way);
		const haze = game.fog
			? new Color().setRGB(...game.fog.color)
			: new Color(0.74, 0.85, 0.94);
		const low = haze.clone().multiplyScalar(0.06 + 0.86 * day);
		const high = new Color(0.13, 0.33, 0.68).multiplyScalar(0.05 + 0.95 * day);
		const { uniforms } = this.#gameSky.material as ShaderMaterial;
		(uniforms.low as { value: Color }).value.copy(low);
		(uniforms.high as { value: Color }).value.copy(high);
		(uniforms.sun as { value: Vector3 }).value.copy(way);
		(uniforms.day as { value: number }).value = day;

		// The sky itself lights the model, like in the game.
		this.#open?.dispose();
		const maker = new PMREMGenerator(this.#renderer);
		const alone = new Scene();
		alone.add(this.#gameSky);
		this.#open = maker.fromScene(alone, 0.02, 0.1, 10).texture;
		this.#scene.add(this.#gameSky);
		maker.dispose();
		this.#scene.environment = this.#open;
		this.#scene.environmentIntensity = 0.62 * game.diffuse;

		const [r, g, b] = game.shift;
		const hasShift = r + g + b > 0;
		this.#sun.color
			.setRGB(1, 0.965, 0.9)
			.lerp(new Color(r, g, b), hasShift ? 0.35 : 0);
		this.#sun.intensity =
			Math.PI * 0.3 * game.brightness * (height < 0.04 ? 0.12 : 1);
		this.#rim.intensity = 0;
		this.#ambient.color.setRGB(...game.outdoor);
		this.#ambient.intensity = Math.PI * 0.34;
		this.#around.color.copy(high);
		this.#around.groundColor.setRGB(0.42, 0.4, 0.37);
		this.#around.intensity = 0.5;
		this.#renderer.toneMapping = NeutralToneMapping;
		this.#renderer.toneMappingExposure = 2 ** game.exposure;
		const from = game.fog?.start ?? 700;
		const to = Math.min(game.fog?.end ?? 6000, 9000);
		this.#fog = { near: from, far: Math.max(from + 1, to) };
		// The Project's own color is one for the screen, as in Roblox.
		const mist = game.fog
			? new Color().setRGB(...game.fog.color, SRGBColorSpace)
			: low;
		this.#scene.fog = new Fog(mist, this.#fog.near, this.#fog.far);
		this.#glow.enabled = game.bloom > 0;
		this.#glow.strength = 0.22 * Math.min(1.5, game.bloom);
		this.#grade.enabled = game.saturation !== 0 || game.contrast !== 0;
		const values = this.#grade.uniforms as Record<string, { value: number }>;
		(values.saturation as { value: number }).value = game.saturation;
		(values.contrast as { value: number }).value = game.contrast;
	}

	/** From outside, one looks at a map and isn't in its fog. `away` is how far the camera is from it. */
	standAway(away: number) {
		const { fog } = this.#scene;
		if (!(fog instanceof Fog)) return;
		fog.near = this.#fog.near + away * CLEARS;
		fog.far = this.#fog.far + away * CLEARS;
	}

	/** Shadows cover one place, so on a large map they follow. */
	shineOn(middle: Vector3, reach: number, isMap: boolean) {
		this.#sun.target.position.copy(middle);
		this.#rim.target.position.copy(middle);
		this.#reach = reach;
		this.#isMap = isMap;
		this.#focus();
	}

	#focus() {
		const reach = this.#reach;
		const middle = this.#sun.target.position;
		this.#sun.position.copy(middle).addScaledVector(this.#way, reach * 2);
		this.#rim.position
			.copy(middle)
			.addScaledVector(new Vector3(-0.7, 0.55, -1).normalize(), reach * 2);
		const { shadow } = this.#sun;
		Object.assign(shadow.camera, {
			left: -reach,
			right: reach,
			top: reach,
			bottom: -reach,
			near: reach * 0.1,
			far: reach * 4,
		});
		shadow.camera.updateProjectionMatrix();
		// About a texel of the shadow, whatever its size.
		shadow.normalBias = Math.max(0.01, (reach / 1024) * 1.4);
		const isGame = this.#light === "game";
		shadow.radius = isGame ? 2.5 : 9;
		shadow.blurSamples = 20;
		// The sun draws sharp edges, and the large lamps of a studio soft ones.
		const type = isGame ? PCFShadowMap : VSMShadowMap;
		if (this.#renderer.shadowMap.type !== type) {
			this.#renderer.shadowMap.type = type;
			shadow.map?.dispose();
			shadow.map = null;
		}
		this.#shade.updateGtaoMaterial({
			radius: this.#isMap ? 2.2 : Math.min(1.2, reach * 0.16),
			distanceExponent: 1.6,
			thickness: 1,
			scale: this.#light === "game" ? 1 : 1.25,
			samples: 12,
			screenSpaceRadius: false,
		});
		this.#shade.blendIntensity = this.#light === "game" ? 0.75 : 0.9;
	}

	resize(width: number, height: number, density: number) {
		this.#composer.setPixelRatio(density);
		this.#composer.setSize(width, height);
		// Half as fine is enough for soft shadows, and four times as fast.
		const half = density > 1 || width * height > 1_200_000 ? 0.5 : 1;
		this.#shade.setSize(
			Math.max(1, Math.round(width * density * half)),
			Math.max(1, Math.round(height * density * half)),
		);
	}

	render() {
		// It keeps the camera's numbers from when it was made.
		const { uniforms } = this.#shade.gtaoMaterial;
		(uniforms.cameraNear as { value: number }).value = this.#camera.near;
		(uniforms.cameraFar as { value: number }).value = this.#camera.far;
		this.#composer.render();
	}

	dispose() {
		this.#studio?.dispose();
		this.#open?.dispose();
		this.#sun.shadow.map?.dispose();
		this.#shade.dispose();
		this.#glow.dispose();
		this.#composer.dispose();
	}
}
