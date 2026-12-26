import { type PixelCube, paintCubes } from "@kubyx-studio/ui/lib/pixel-cubes";
import {
	LIGHT_CELL,
	type LightOptions,
	paintLight,
} from "@kubyx-studio/ui/lib/pixel-light";
import {
	moveTrail,
	paintTrail,
	TRAIL_CELL,
	type TrailCube,
	type TrailLook,
	type TrailSpot,
} from "@kubyx-studio/ui/lib/trail";

/** What's painted behind the page. Only plain data, because a worker paints it. */
export type Scene =
	| { kind: "light"; options: LightOptions; isMoving: boolean }
	/** They sway faster while an agent works. */
	| { kind: "cubes"; cubes: PixelCube[]; pace: number; isMoving: boolean }
	| {
			kind: "trail";
			steps: { look: TrailLook; spot: TrailSpot }[];
			/** Where the text is, in pixels. */
			quiet: { from: number; to: number };
			/** Which shape comes first. */
			first: number;
			/** The step under the pointer. */
			pointed: number | null;
			isMoving: boolean;
	  };

/** How many pixels of the page one of a scene's covers. */
export const cellOf = ({ kind }: Scene) =>
	kind === "trail" ? TRAIL_CELL : LIGHT_CELL;

type Canvas = OffscreenCanvas;

/** One canvas and what's on it. */
export class Stage {
	#image: ImageData | undefined;
	#last = 0;
	#time = 0;
	#trail: TrailCube[] = [];

	constructor(
		private readonly canvas: Canvas,
		public scene: Scene,
	) {}

	resize(w: number, h: number) {
		if (this.canvas.width === w && this.canvas.height === h && this.#image)
			return;
		this.canvas.width = w;
		this.canvas.height = h;
		this.#image = undefined;
	}

	/** `now` is in milliseconds. */
	paint(now: number) {
		const context = this.canvas.getContext("2d");
		const { width: w, height: h } = this.canvas;
		if (!context || w === 0 || h === 0) return;
		this.#image ??= context.createImageData(w, h);
		const { data } = this.#image;
		const { scene } = this;
		const passed = this.#last ? Math.min(now - this.#last, 200) / 1000 : 0;
		this.#last = now;
		if (scene.kind === "light") {
			paintLight(data, w, h, scene.isMoving ? now / 1000 : 2.2, scene.options);
		} else if (scene.kind === "cubes") {
			// Counted up, so they don't jump when the pace changes.
			if (scene.isMoving) this.#time += passed * scene.pace;
			paintCubes(data, w, h, this.#time, scene.cubes);
		} else {
			const { steps, quiet, first, isMoving } = scene;
			this.#trail = moveTrail(
				this.#trail,
				steps,
				isMoving ? passed : 100,
				scene.pointed,
			);
			paintTrail(
				data,
				w,
				h,
				isMoving ? now / 1000 : 2,
				this.#trail,
				{ from: quiet.from / TRAIL_CELL, to: quiet.to / TRAIL_CELL },
				first,
			);
		}
		context.putImageData(this.#image, 0, 0);
	}
}
