import { notify } from "@kubyx-studio/ui/components/sonner";
import { t, tt } from "@kubyx-studio/ui/lib/language";
import * as React from "react";
import { api } from "./api";
import {
	findUpdate,
	installUpdate,
	loadUpdate,
	type NewVersion,
} from "./desktop";

// Newer versions of the app itself. It looks for them alone, and only installs one when the user says so.

const FIRST_LOOK = 15_000;
const EVERY = 4 * 60 * 60_000;
const TOLD = "told-version";

type AppUpdateState = {
	found: NewVersion | null;
	/** What's going on with the version that was found. */
	step: "found" | "loading" | "loaded" | "installing";
	/** How much of it is loaded, from 0 to 1. */
	loaded: number;
	isLooking: boolean;
	/** The last look found nothing newer. */
	isUpToDate: boolean;
	problem: string | null;
	/** The window that says what's new is open. */
	isShown: boolean;
};

let state: AppUpdateState = {
	found: null,
	step: "found",
	loaded: 0,
	isLooking: false,
	isUpToDate: false,
	problem: null,
	isShown: false,
};
const listeners = new Set<() => void>();
function set(change: Partial<AppUpdateState>) {
	state = { ...state, ...change };
	for (const run of listeners) run();
}
const subscribe = (run: () => void) => {
	listeners.add(run);
	return () => void listeners.delete(run);
};

export const useAppUpdate = () =>
	React.useSyncExternalStore(subscribe, () => state);

export const showUpdate = (isShown: boolean) => set({ isShown });

const wordsOf = (error: unknown) =>
	error instanceof Error ? error.message : String(error);

export async function lookForUpdate() {
	// Once one is being loaded, it stays with that one.
	if (state.isLooking || state.step !== "found") return;
	set({ isLooking: true, problem: null });
	try {
		const found = await findUpdate();
		set({ found, isUpToDate: !found });
		if (found) tellOnce(found.version);
	} catch (error) {
		set({ problem: wordsOf(error), isUpToDate: false });
	} finally {
		set({ isLooking: false });
	}
}

/** Once for each version. After that, only a dot at the settings remembers it. */
function tellOnce(version: string) {
	if (localStorage.getItem(TOLD) === version) return;
	localStorage.setItem(TOLD, version);
	notify(
		{
			title: tt("Version {0} is ready for you", [version]),
			description: t("See what’s new, and install it when it suits you."),
			action: { label: t("See what’s new"), onClick: () => showUpdate(true) },
		},
		{ id: "app-update", stays: true },
	);
}

/** Looks a little after the start, and then every few hours. */
export function useUpdateLooks(isOn: boolean) {
	React.useEffect(() => {
		if (!isOn) return;
		const first = setTimeout(() => void lookForUpdate(), FIRST_LOOK);
		const every = setInterval(() => void lookForUpdate(), EVERY);
		return () => {
			clearTimeout(first);
			clearInterval(every);
		};
	}, [isOn]);
}

export async function loadNewVersion() {
	set({ step: "loading", loaded: 0, problem: null });
	try {
		await loadUpdate((loaded) => set({ loaded }));
		set({ step: "loaded", loaded: 1 });
		return true;
	} catch (error) {
		set({ step: "found", problem: wordsOf(error) });
		return false;
	}
}

let restart: (() => void) | undefined;

/** Closing the app is asked for in one place, because Studios may have to be saved first. */
export function onRestart(run: () => void) {
	restart = run;
	return () => {
		restart = undefined;
	};
}

export async function restartToUpdate() {
	set({ step: "installing", problem: null });
	try {
		// Before anything is saved, so nobody changes it anymore.
		await api.roblox.pauseAll.mutate();
	} catch (error) {
		set({ step: "loaded", problem: wordsOf(error) });
		return;
	}
	restart?.();
}

const goOn = () => void api.roblox.goOn.mutate().catch(() => {});

/** The user doesn't want to close now after all. */
export function stayOpen() {
	if (state.step !== "installing") return;
	set({ step: "loaded" });
	goOn();
}

/** The app is gone after this, except when the installer can't start. */
export async function installAndRestart() {
	try {
		await installUpdate();
	} catch (error) {
		set({ step: "loaded", problem: wordsOf(error), isShown: true });
		goOn();
	}
}
