import type { Viewport } from "@xyflow/react";
import type { Area } from "./canvas";

// What a canvas looks like is only about this window, so it stays here. Where issues and plans stand is part of them.

/** A conversation on the canvas. */
export type ThreadCard = Area & {
	/** Stays the same when a new Thread gets its id. */
	key: string;
	/** `null` while its first message is being written. */
	threadId: string | null;
	/** The plan that a new orchestrator is for. */
	planId?: string;
	isOpen: boolean;
	/** The one touched last is on top. */
	z: number;
};

type CanvasState = {
	cards: ThreadCard[];
	/** Where the user was looking. */
	viewport?: Viewport;
};

/** More closed conversations than this aren't remembered. */
const MOST = 40;
const keyOf = (id: string) => `canvas-${id}`;

/** How the user left the canvas of a plan, or of a whole Project. */
export function readCanvas(id: string): CanvasState {
	const saved = localStorage.getItem(keyOf(id));
	return saved ? JSON.parse(saved) : { cards: [] };
}

export function saveCanvas(id: string, change: Partial<CanvasState>) {
	const next = { ...readCanvas(id), ...change };
	const cards = next.cards
		// One that was never sent has nothing to come back to.
		.filter(({ threadId }) => threadId !== null)
		.sort((a, b) => a.z - b.z)
		.slice(-MOST);
	localStorage.setItem(keyOf(id), JSON.stringify({ ...next, cards }));
}
