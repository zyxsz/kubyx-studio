import { type Scene, Stage } from "@kubyx-studio/ui/lib/scenes";
import { onTick } from "@kubyx-studio/ui/lib/ticker";

export type ToBackdrop =
	| {
			type: "add";
			id: number;
			canvas: OffscreenCanvas;
			scene: Scene;
			w: number;
			h: number;
	  }
	| { type: "scene"; id: number; scene: Scene }
	| { type: "resize"; id: number; w: number; h: number }
	| { type: "remove"; id: number };

const stages = new Map<number, Stage>();
let stop: (() => void) | undefined;

const run = (now: number) => {
	const moving = [...stages.values()].filter(({ scene }) => scene.isMoving);
	for (const stage of moving) stage.paint(now);
	if (moving.length > 0) return;
	stop?.();
	stop = undefined;
};

self.onmessage = ({ data }: MessageEvent<ToBackdrop>) => {
	if (data.type === "remove") {
		stages.delete(data.id);
		return;
	}
	if (data.type === "add") {
		const stage = new Stage(data.canvas, data.scene);
		stages.set(data.id, stage);
		stage.resize(data.w, data.h);
		stage.paint(performance.now());
	} else {
		const stage = stages.get(data.id);
		if (!stage) return;
		if (data.type === "scene") stage.scene = data.scene;
		else stage.resize(data.w, data.h);
		// What moves is painted in a moment anyway, but a new size has to show at once.
		if (data.type === "resize" || !stage.scene.isMoving) {
			stage.paint(performance.now());
		}
	}
	stop ??= onTick(run);
};
