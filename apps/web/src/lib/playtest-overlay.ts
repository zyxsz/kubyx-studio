import { invoke } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";
import * as React from "react";
import { api } from "./api";
import { isDesktop } from "./desktop";
import { useOverview } from "./overview";

/** What the overlay over Roblox knows. */
export type OverlayState = { id: string; startedAt: number; comments: number };

export const PLAYTEST = "playtest";
export const READY = "overlay-ready";

/** Where the user left the overlay, from the top left of the game. */
const OFFSET = "playtest-overlay";
export const saveOffset = (offset: [number, number]) =>
	localStorage.setItem(OFFSET, JSON.stringify(offset));

function readOffset(): [number, number] | null {
	try {
		return JSON.parse(localStorage.getItem(OFFSET) ?? "null");
	} catch {
		return null;
	}
}

/** The playtest that's running, if there is one. */
export const usePlaying = () =>
	useOverview().playtests.find(({ endedAt }) => endedAt === null);

/** Puts the overlay over Roblox while the user plays one of their games. */
export function PlaytestOverlay() {
	const playing = usePlaying();
	const id = playing?.id;
	const latest = React.useRef(playing);
	latest.current = playing;
	const tell = React.useCallback(() => {
		const { current } = latest;
		if (!current) return;
		const { id, startedAt, comments } = current;
		const state: OverlayState = { id, startedAt, comments };
		void emitTo("overlay", PLAYTEST, state);
		void emitTo("capture", PLAYTEST, state);
	}, []);
	React.useEffect(() => {
		if (!isDesktop) return;
		const listening = listen(READY, tell);
		return () => void listening.then((stop) => stop());
	}, [tell]);
	React.useEffect(() => {
		if (!isDesktop || !id) return;
		void invoke("playtest_begin", { offset: readOffset() });
		const listening = listen("playtest-gone", () => {
			void api.playtest.gone.mutate({ id }).catch(() => {});
		});
		return () => {
			void listening.then((stop) => stop());
			void invoke("playtest_end");
		};
	}, [id]);
	const comments = playing?.comments;
	// biome-ignore lint/correctness/useExhaustiveDependencies: these are what the overlay shows.
	React.useEffect(() => {
		if (isDesktop) tell();
	}, [id, comments, tell]);
	return null;
}
