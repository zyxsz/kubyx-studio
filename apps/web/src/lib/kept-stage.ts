import type { ModelStage, StageOptions } from "@kubyx-studio/viewer/stage";

// A 3D view takes a while to start, and its model to load. When the same model is opened somewhere else, such as on the whole
// page instead of beside a Thread, the view moves there as it is.

type View = {
	variant: string;
	lock: string[];
	speed: number;
	isPlaying: boolean;
	size: string | null;
};
type Kept = {
	stage: ModelStage;
	canvas: HTMLCanvasElement;
	/** Its callbacks can be given to someone else. */
	options: StageOptions;
	/** The file that's loaded. */
	url: string | null;
	/** What the user chose in it. */
	view: View | null;
	owner: symbol;
	timer?: ReturnType<typeof setTimeout>;
};

const all = new Map<string, Kept>();
/** Long enough to get from one place to the other. */
const WAIT = 4000;

/** The view of this model, if there is one. From then on it belongs to whoever asked. */
export function takeStage(id: string, owner: symbol): Kept | undefined {
	const kept = all.get(id);
	if (!kept) return undefined;
	clearTimeout(kept.timer);
	kept.owner = owner;
	return kept;
}

export const peekStage = (id: string) => all.get(id);

export function keepStage(id: string, kept: Kept) {
	const before = all.get(id);
	if (before && before.stage !== kept.stage) before.stage.dispose();
	all.set(id, kept);
}

/** Nobody shows it anymore, unless someone else took it meanwhile. */
export function leaveStage(id: string, owner: symbol) {
	const kept = all.get(id);
	if (!kept || kept.owner !== owner) return;
	kept.options.onFrame = undefined;
	kept.options.onRelease = undefined;
	kept.stage.endWalk();
	kept.timer = setTimeout(() => {
		all.delete(id);
		kept.stage.dispose();
	}, WAIT);
}
