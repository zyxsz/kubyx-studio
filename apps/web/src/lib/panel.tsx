import type { Shown } from "@kubyx-studio/api/contract";
import * as React from "react";
import { PanelContext } from "./contexts";

export type PanelViewId = "agents" | "browser" | "changes" | "design" | "3d";

export type PanelState = {
	isOpen: boolean;
	/** `null` shows the panel's menu. */
	view: PanelViewId | null;
	/** The Delegate or subagent whose conversation is open. */
	delegateId?: string;
	/** The turn whose changes are open. */
	changes?: { threadId: string; outcomeId: string };
	/** The Design that's open. Without one, the panel shows the list. */
	design?: Shown;
	/** The 3D model that's open, or the group whose models are listed. */
	model?: Partial<Shown> & { group?: string | null };
};

const closed: PanelState = { isOpen: false, view: null };

/** What the conversation can open beside itself. */
export type PanelActions = {
	openView: (view: PanelViewId) => void;
	/** `at` is the Thread it opens beside, if that isn't the one that's open. */
	openDelegate: (threadId: string, at?: string) => void;
	openChanges: (threadId: string, outcomeId: string) => void;
	/** Nothing goes back to the list. `at` is the Thread it opens beside, if that isn't the one that's open or was open last. */
	openDesign: (id: string | undefined, variant?: string, at?: string) => void;
	/** The same, for one that's set to something. */
	openShown: (kind: "design" | "model", shown: Shown, at?: string) => void;
	/** `at` is the Thread it opens beside, if that isn't the one that's open or was open last. */
	openModel: (open: PanelState["model"], at?: string) => void;
	/** The Thread that's open, or was open before this page. `new` is one that hasn't begun. */
	besideOf: () => string;
};

export const PanelProvider = PanelContext.Provider;

export function usePanelActions() {
	const actions = React.use(PanelContext);
	if (!actions) throw new Error("This must be used inside PanelProvider.");
	return actions;
}

/** Each Thread remembers what was open beside it. */
export function usePanel(
	threadId: string | null,
	/** Something else is open instead of a Thread. */
	isPage = false,
) {
	const [states, setStates] = React.useState<Record<string, PanelState>>({});
	const lastKey = React.useRef("new");
	if (!isPage) lastKey.current = threadId ?? "new";
	const key = lastKey.current;
	const state = states[key] ?? closed;
	const [actions] = React.useState(() => {
		const latest = { key };
		const change = (next: (before: PanelState) => PanelState, at?: string) =>
			setStates((all) => ({
				...all,
				[at ?? latest.key]: next(all[at ?? latest.key] ?? closed),
			}));
		return {
			latest,
			toggle: () => change((state) => ({ ...state, isOpen: !state.isOpen })),
			close: () => change((state) => ({ ...state, isOpen: false })),
			/** Sub-agents always open as a list, never with the one that was open before. */
			openView: (view: PanelViewId | null, at?: string) =>
				change(
					(state) => ({
						...state,
						isOpen: true,
						view,
						delegateId: view === "agents" ? undefined : state.delegateId,
					}),
					at,
				),
			/** `at` is the Thread it belongs to, if that isn't the open one yet. */
			openDelegate: (delegateId: string | undefined, at?: string) =>
				change(
					(state) => ({ ...state, isOpen: true, view: "agents", delegateId }),
					at,
				),
			openChanges: (threadId: string, outcomeId: string) =>
				change((state) => ({
					...state,
					isOpen: true,
					view: "changes",
					changes: { threadId, outcomeId },
				})),
			openDesign: (id: string | undefined, variant?: string, at?: string) =>
				change(
					(state) => ({
						...state,
						isOpen: true,
						view: "design",
						design: id ? { id, variant } : undefined,
					}),
					at,
				),
			openShown: (kind: "design" | "model", shown: Shown, at?: string) =>
				change(
					(state) => ({
						...state,
						isOpen: true,
						...(kind === "design"
							? { view: "design", design: shown }
							: { view: "3d", model: shown }),
					}),
					at,
				),
			openModel: (model: PanelState["model"], at?: string) =>
				change((state) => ({ ...state, isOpen: true, view: "3d", model }), at),
			besideOf: () => latest.key,
			/** A Thread that was just started keeps what was open while it was written. */
			carryOver: (id: string) =>
				setStates(({ new: before, ...rest }) =>
					before ? { ...rest, [id]: before } : rest,
				),
		};
	});
	actions.latest.key = key;
	return { state, ...actions };
}

const WIDTH = "panel-width";

/** Which part of the window the user gave the panel, from 0 to 1. */
export function usePanelWidth() {
	const [width, setWidth] = React.useState(() => {
		const saved = Number(localStorage.getItem(WIDTH)) || undefined;
		// It was in pixels before.
		return saved && saved > 1 ? saved / window.innerWidth : saved;
	});
	return [
		width,
		(next: number) => {
			setWidth(next);
			localStorage.setItem(WIDTH, next.toFixed(4));
		},
	] as const;
}
