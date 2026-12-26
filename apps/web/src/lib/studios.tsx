import type {
	StudioAction,
	StudiosState,
	StudioWindow,
} from "@kubyx-studio/api/contract";
import { notify } from "@kubyx-studio/ui/components/sonner";
import * as React from "react";
import { api, attempt } from "./api";
import { StudiosContext } from "./contexts";

/** Keeps every Roblox Studio on this computer up to date. It changes more often than anything else, so it's on its own. */
export function StudiosProvider({ children }: { children: React.ReactNode }) {
	const [state, setState] = React.useState<StudiosState | null>(null);
	React.useEffect(() => {
		const { unsubscribe } = api.roblox.studios.subscribe(undefined, {
			onData: setState,
		});
		return unsubscribe;
	}, []);
	return <StudiosContext value={state}>{children}</StudiosContext>;
}

/** `null` until the server answered. */
export const useStudios = () => React.use(StudiosContext);

export const changeStudio = (id: string, action: StudioAction) =>
	attempt(api.roblox.change.mutate({ id, action }));

/** Saves what's in Studio, and says so. Answers whether it worked. */
export async function saveStudio({ id, name }: StudioWindow) {
	const toast = notify({ kind: "loading", title: `Saving ${name}` });
	try {
		await api.roblox.change.mutate({ id, action: "save" });
		notify({ kind: "success", title: `${name} is saved` }, { id: toast });
		return true;
	} catch (error) {
		notify(
			{
				kind: "error",
				title: `${name} wasn’t saved`,
				description: error instanceof Error ? error.message : undefined,
			},
			{ id: toast },
		);
		return false;
	}
}

/** Studio has the place open, and it's one the app may save. */
export const canSave = (studio: StudioWindow | undefined) =>
	studio?.isManaged &&
	(studio.state === "ready" ||
		studio.state === "asleep" ||
		(studio.state === "playing" && !studio.threadId));

/** The Studio a Thread works in or waits for. */
export function useThreadStudio(threadId: string | null) {
	const studios = useStudios()?.studios ?? [];
	if (!threadId) return undefined;
	const waiting = studios.find((studio) => studio.waiting.includes(threadId));
	if (waiting) return { studio: waiting, isWaiting: true };
	const own = studios.filter((studio) => studio.threadId === threadId);
	// The one that does something says more than one that sleeps.
	const studio =
		own.find(({ state }) => state !== "asleep" && state !== "ready") ?? own[0];
	return studio && { studio, isWaiting: false };
}
