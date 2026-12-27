import type { Shown } from "@kubyx-studio/api/contract";
import * as React from "react";

// Opening a Design loads the game's whole interface, so the one that's open stays as it is while it moves: from beside a Thread
// to its page, and to the full screen. `LiveDesign` draws it into an element of its own, and that element goes where the slot is.

/** Where a Design is shown. `threadId` is null for a Thread that hasn't begun. */
export type DesignPlace =
	{ kind: "page" } | { kind: "panel"; threadId: string | null };

type Live = {
	id: string;
	/** What it was opened with, by whoever opened it. */
	asked?: Pick<Shown, "variant" | "device">;
	place: DesignPlace;
	/** The empty element it stands in. */
	slot: HTMLElement;
	owner: symbol;
	isFull: boolean;
};

let live: Live | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: Live | null) {
	live = next;
	for (const listener of listeners) listener();
}

export const useLiveDesign = () =>
	React.useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		() => live,
	);

export const setFullDesign = (isFull: boolean) =>
	live && live.isFull !== isFull && set({ ...live, isFull });

/** Long enough to get from one place to the other. */
const WAIT = 1500;

/** Shows this Design in an element, for as long as it's there. */
export function useDesignSlot(
	id: string,
	place: DesignPlace,
	asked?: Pick<Shown, "variant" | "device">,
) {
	const slot = React.useRef<HTMLDivElement>(null);
	const [owner] = React.useState(() => Symbol(id));
	const { kind } = place;
	const threadId = place.kind === "panel" ? place.threadId : null;
	React.useLayoutEffect(() => {
		if (!slot.current) return;
		clearTimeout(timer);
		set({
			id,
			asked,
			place: kind === "page" ? { kind } : { kind, threadId },
			slot: slot.current,
			owner,
			isFull: live?.id === id && live.isFull,
		});
	}, [id, asked, kind, threadId, owner]);
	React.useLayoutEffect(
		() => () => {
			// Someone else may have taken it meanwhile.
			if (live?.owner !== owner) return;
			timer = setTimeout(() => live?.owner === owner && set(null), WAIT);
		},
		[owner],
	);
	return slot;
}
