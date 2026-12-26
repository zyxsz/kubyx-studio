import type { Thread } from "@kubyx-studio/api/contract";
import { notify } from "@kubyx-studio/ui/components/sonner";
import {
	language,
	openedWith,
	setLanguage,
} from "@kubyx-studio/ui/lib/language";
import * as React from "react";
import { api } from "./api";
import { changeLook } from "./appearance";
import { OverviewContext } from "./contexts";
import { type Known, OverviewStore, type QuietThread } from "./overview-store";

const LOST_AFTER = 2500;

/** Keeps everything outside a single conversation up to date. */
export function OverviewProvider({
	fallback,
	children,
}: {
	/** Shown until the server answers. */
	fallback: React.ReactNode;
	children: React.ReactNode;
}) {
	const [store] = React.useState(() => new OverviewStore());
	React.useEffect(() => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		let wasLost = false;
		const { unsubscribe } = api.overview.subscribe(undefined, {
			onData: store.set,
			onConnectionStateChange: ({ state }) => {
				clearTimeout(timer);
				if (state === "connecting") {
					// Short breaks aren't worth mentioning.
					timer = setTimeout(() => {
						wasLost = true;
						notify(
							{
								kind: "loading",
								title: "Reconnecting",
								description: "The part that runs the agents stopped answering.",
							},
							{ id: "connection" },
						);
					}, LOST_AFTER);
				} else if (state === "pending" && wasLost) {
					wasLost = false;
					notify(
						{ kind: "success", title: "Connected again" },
						{ id: "connection" },
					);
				}
			},
		});
		return () => {
			clearTimeout(timer);
			unsubscribe();
		};
	}, [store]);
	const settings = React.useSyncExternalStore(
		store.subscribe,
		() => store.get()?.settings,
	);
	React.useLayoutEffect(() => {
		if (settings) changeLook(settings);
	}, [settings]);
	const wanted = settings?.language;
	const isOther = Boolean(
		wanted && wanted !== openedWith && wanted !== language(),
	);
	React.useEffect(() => {
		if (!wanted || !isOther) return;
		setLanguage(wanted);
		location.reload();
	}, [wanted, isOther]);
	if (!settings || isOther) return fallback;
	return <OverviewContext value={store}>{children}</OverviewContext>;
}

function useStore() {
	const store = React.use(OverviewContext);
	if (!store) throw new Error("This must be used inside OverviewProvider.");
	return store;
}

/** One part of it. The component is only drawn again when that part changes. */
export function useOverviewPart<Part>(select: (known: Known) => Part): Part {
	const store = useStore();
	return React.useSyncExternalStore(store.subscribe, () =>
		// It's there before anything inside the provider is.
		select(store.get() as Known),
	);
}

/** Everything. The component is only drawn again when one of the parts it reads changes. */
export function useOverview(): Known {
	const store = useStore();
	const [{ read, shown, parts }] = React.useState(() => {
		const read = new Set<keyof Known>();
		return {
			read,
			shown: { current: store.get() as Known },
			parts: new Proxy({} as Known, {
				get: (_, key: keyof Known) => {
					read.add(key);
					return (store.get() as Known)[key];
				},
			}),
		};
	});
	React.useSyncExternalStore(store.subscribe, () => {
		const next = store.get() as Known;
		for (const key of read) {
			if (shown.current[key] !== next[key]) {
				shown.current = next;
				break;
			}
		}
		return shown.current;
	});
	return parts;
}

/** Every Thread, without what changes all the time while an agent works. */
export const useThreads = () =>
	useOverviewPart(({ quietThreads }) => quietThreads);

/** One Thread, without what changes all the time. */
export const useQuietThread = (id: string | null): QuietThread | undefined =>
	useOverviewPart(({ quietThreads }) =>
		quietThreads.find((thread) => thread.id === id),
	);

/** The Project that was opened last. */
export function useProject() {
	return useOverview().projects[0];
}

/** The places of a Project that the user wants to see on the pages. */
export function useShownPlaces(projectId: string | undefined) {
	const { places, settings } = useOverview();
	const own = places.filter((place) => place.projectId === projectId);
	const shown = settings.hidePlaceFiles
		? own.filter(({ placeId }) => placeId !== null)
		: own;
	return { shown, hidden: own.length - shown.length };
}

/** An agent works in it, or waits for something. */
export const isBusy = ({ status }: Pick<Thread, "status">) =>
	status !== "idle" && status !== "done";

/** What the panel's button and switch show about a Thread's sub-agents. */
export const signalOf = (children: Pick<Thread, "status">[]) =>
	children.some(({ status }) => status === "needs-you")
		? ("needs-you" as const)
		: children.some(isBusy)
			? ("active" as const)
			: undefined;

/** The Delegates and subagents of a Thread, the newest first. */
export function useChildren(id: string | null): Thread[] {
	const { threads } = useOverview();
	return React.useMemo(
		() =>
			id === null
				? []
				: threads
						.filter(({ parentId }) => parentId === id)
						.toSorted((a, b) => b.createdAt - a.createdAt),
		[threads, id],
	);
}

/** The models that can be chosen. The one that's in use stays, even after it was turned off. */
export function useActiveModels(current?: string) {
	const { models, settings } = useOverview();
	return models.filter(
		({ id }) => id === current || !settings.hiddenModels.includes(id),
	);
}

export function useThreadSummary(id: string): Thread | undefined {
	return useOverviewPart(({ threads }) =>
		threads.find((thread) => thread.id === id),
	);
}
