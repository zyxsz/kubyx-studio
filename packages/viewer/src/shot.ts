// What a stage can be asked for. Without anything of the browser, so the server can use it too.

export type StageKind = "map" | "object" | "entity";
/** `plain` shows only the shapes, and `lines` how they're built. */
export type StageLook = "real" | "plain" | "lines";
/** Blender's soft studio, or the sun and sky of a Roblox game. */
export type StageLight = "blender" | "game";

type Tint = [r: number, g: number, b: number];
/** Roblox's Lighting, in its own numbers. */
export type GameLight = {
	/** The hour of the day. */
	clock: number;
	latitude: number;
	brightness: number;
	ambient: Tint;
	outdoor: Tint;
	/** What the sun is tinted with. */
	shift: Tint;
	diffuse: number;
	specular: number;
	exposure: number;
	/** In studs. */
	fog: { start: number; end: number; color: Tint } | null;
	saturation: number;
	contrast: number;
	bloom: number;
	/** From the Project, and not what every new place has. */
	isOwn: boolean;
};

export const views = ["corner", "front", "side", "back", "top"] as const;
export type StageView = (typeof views)[number];
export type Point = [x: number, y: number, z: number];
export type CameraSpot = {
	position: Point;
	target: Point;
	/** From top to bottom, in degrees. */
	fov?: number;
	/** Width by height of what it saw. */
	aspect?: number;
};
/** Of the page's own camera. Walking sees more at once. */
export const LENS = 38;

/** One picture for an agent. */
export type LookShot = {
	url: string;
	kind: StageKind;
	clip?: string;
	/** Several moments of the clip come side by side in one picture. */
	frames?: { name: string; time: number }[];
	view?: StageView | CameraSpot;
	look?: StageLook;
	light?: StageLight;
	game?: GameLight | null;
	bones?: boolean;
	effects?: boolean;
	player?: boolean;
	width: number;
	height: number;
};
