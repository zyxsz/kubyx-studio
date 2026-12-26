// How a model is put together again in Roblox.

type Numbers = number[];
/** [x, y, z, and the turn as a quaternion]. In Roblox's own axes, where the front looks along -Z. */
export type Spot = Numbers;

export type Plan = {
	/** The meshes in the file, by their number: `m0`, `m1`. How large each is. */
	meshes: { size: Numbers; triangles: number; hasPicture: boolean }[];
	looks: {
		material: string;
		color: Numbers;
		transparency: number;
		castsShadow: boolean;
		isThin: boolean;
	}[];
	parts: {
		name: string;
		mesh: number;
		look: number;
		at: Spot;
		scale: Numbers;
		/** The joint it hangs on. */
		joint: number | null;
	}[];
	lights: { at: Spot; color: Numbers; range: number; brightness: number }[];
	solids: { at: Spot; size: Numbers; isRound: boolean }[];
	spawns: Spot[];
	joints: { name: string; parent: number | null; at: Spot }[];
	clips: {
		name: string;
		loops: boolean;
		/** Of each moment, how far every joint that moves is from where it rests. */
		frames: { time: number; poses: [joint: number, ...Spot][] }[];
	}[];
	problems: string[];
};
