import { pack } from "./pack";
import type { LookShot } from "./shot";
import { ModelStage } from "./stage";

// The page a hidden browser opens to take pictures of a model for agents. It's the same stage the user sees.

const canvas = document.createElement("canvas");
document.body.append(canvas);
const stage = new ModelStage(canvas, { decoder: "./draco/", isStill: true });
let shown = "";

async function shoot({
	url,
	kind,
	clip,
	frames = [],
	view = "corner",
	look = "real",
	light = kind === "map" ? "game" : "blender",
	game = null,
	bones = false,
	effects = true,
	player = false,
	width,
	height,
}: LookShot) {
	const columns = frames.length > 4 ? 4 : frames.length > 1 ? 2 : 1;
	const rows = Math.max(1, Math.ceil(frames.length / columns));
	const [w, h] = columns > 1 ? [width * 0.6, height * 0.6] : [width, height];
	stage.resize(w, h, 1);
	if (shown !== url) {
		await stage.load(url, { kind, clips: [] });
		shown = url;
	}
	stage.setClips(clip ? [{ name: clip, seconds: 1e4, loops: false }] : []);
	stage.setLook(look);
	stage.setLight(light, game);
	stage.setEffects(effects);
	stage.setBones(bones);
	stage.setPlayer(player);
	stage.setLens(typeof view === "string" ? undefined : view.fov);
	// One zoom for all of its frames, wide enough for a leap or an effect.
	if (clip && typeof view === "string") {
		stage.goTo(view, true);
		stage.goToReach(
			view,
			clip,
			frames.map(({ time }) => time),
		);
	} else stage.goTo(view, true);
	const sheet = document.createElement("canvas");
	sheet.width = w * columns;
	sheet.height = h * rows;
	const context = sheet.getContext("2d");
	if (!context) throw new Error("There's nothing to draw on.");
	const moments = frames.length > 0 ? frames : [{ name: "", time: 0 }];
	for (const [index, { name, time }] of moments.entries()) {
		if (clip) stage.seek(clip, time);
		stage.draw();
		const [x, y] = [(index % columns) * w, Math.floor(index / columns) * h];
		context.drawImage(canvas, x, y, w, h);
		if (!name) continue;
		context.font = "500 17px sans-serif";
		context.fillStyle = "#f7f5fb";
		context.fillText(name, x + 14, y + 28);
	}
	return sheet.toDataURL("image/webp", 0.86).split(",")[1] ?? "";
}

Object.assign(window, {
	kubyx: {
		shoot,
		stage,
		moments: async (url: string, kind: LookShot["kind"], clip: string) => {
			if (shown !== url) {
				await stage.load(url, { kind, clips: [] });
				shown = url;
			}
			return stage.momentsOf(clip);
		},
		pack: (url: string, loops: Record<string, boolean>) =>
			pack(url, "./draco/", loops),
	},
});
