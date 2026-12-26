import type {
	GameLight,
	ModelSummary,
	Models,
	ModelVariant,
} from "@kubyx-studio/api/contract";
import type { ModelStage } from "@kubyx-studio/viewer/stage";
import { api } from "./api";
import { modelUrls, toBase64 } from "./models-3d";

// Small pictures for the list. The first window that needs one draws it, and the server keeps it.

const W = 480;
const H = 360;
const known = new Map<string, Promise<string>>();
let queue: Promise<unknown> = Promise.resolve();
let studio: { stage: ModelStage; decoder: string } | undefined;
let idle: ReturnType<typeof setTimeout> | undefined;

async function draw(
	{ kind }: ModelSummary,
	url: string,
	decoder: string,
	light: GameLight | null,
): Promise<Blob> {
	clearTimeout(idle);
	if (studio?.decoder !== decoder) {
		studio?.stage.dispose();
		const { ModelStage } = await import("@kubyx-studio/viewer/stage");
		const canvas = document.createElement("canvas");
		studio = {
			decoder,
			stage: new ModelStage(canvas, { decoder, isStill: true }),
		};
		studio.stage.resize(W, H);
	}
	const { stage } = studio;
	await stage.load(url, { kind, clips: [] });
	stage.setLight(kind === "map" ? "game" : "blender", light);
	stage.goTo("corner", true);
	const picture = await stage.picture({}, W);
	idle = setTimeout(() => {
		studio?.stage.dispose();
		studio = undefined;
	}, 20_000);
	return picture;
}

export function thumbOf(
	projectId: string,
	model: ModelSummary,
	variant: ModelVariant,
	{ files, light }: Pick<Models, "files" | "light">,
): Promise<string> {
	const key = `${projectId}/${model.id}/${variant.stamp}`;
	const before = known.get(key);
	if (before) return before;
	const urls = modelUrls(files, model.id);
	const find = async () => {
		const saved = await fetch(urls.thumb(variant.stamp));
		if (saved.ok) return URL.createObjectURL(await saved.blob());
		// One at a time, so a long list doesn't load every model at once.
		const turn = queue.then(() =>
			draw(model, urls.variant(variant), urls.decoder, light),
		);
		queue = turn.catch(() => {});
		const picture = await turn;
		void toBase64(picture).then((data) =>
			api.model.thumb
				.mutate({ id: projectId, model: model.id, picture: data })
				.catch(() => {}),
		);
		return URL.createObjectURL(picture);
	};
	const found = find();
	known.set(key, found);
	found.catch(() => known.delete(key));
	return found;
}
