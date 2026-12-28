import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import * as React from "react";
import { attempt } from "./api";
import { isDesktop } from "./desktop";
import { OneOpening, within } from "./one-opening";

// The browser is a webview on top of the window, one for each Thread that uses it. This side only says where it goes. In a
// normal browser, which is only used for development, a frame stands in for it.

/** The Thread it belongs to, or `new` for one that hasn't begun. */
type Key = string;
type Bounds = { x: number; y: number; width: number; height: number };
export type Page = {
	url: string;
	isLoading: boolean;
	/** The agent does something in it right now. */
	isUsed: boolean;
};
type View = {
	/** What the window calls it. It stays the same when the Thread begins. */
	id: string;
	page: Page;
	/** The webview exists. Without it, the page is only remembered. */
	isOpen: boolean;
	/** A second webview at the same time would get in the way of the first. */
	opening: OneOpening;
	bounds: Bounds | null;
	/** How large it was the last time someone saw it. */
	size: { width: number; height: number };
	/** Its panel is on the screen. */
	isShown: boolean;
	usedAt: number;
	seenAt: number;
	/** What was told to the window last. */
	told: string;
	timer?: ReturnType<typeof setTimeout>;
};

const empty: Page = { url: "", isLoading: false, isUsed: false };
const views = new Map<Key, View>();
const listeners = new Set<() => void>();
/** So many pages stay open at the same time. The others are loaded again when someone looks at them. */
const MOST = 5;
/** After this long, an agent is done with a page nobody sees. */
const LEFT = 60_000;

function viewOf(key: Key) {
	const known = views.get(key);
	if (known) return known;
	const view: View = {
		id: crypto.randomUUID(),
		page: empty,
		isOpen: false,
		opening: new OneOpening(),
		bounds: null,
		size: { width: 1000, height: 720 },
		isShown: false,
		usedAt: 0,
		seenAt: Date.now(),
		told: "",
	};
	views.set(key, view);
	return view;
}

function setPage(view: View, change: Partial<Page>) {
	view.page = { ...view.page, ...change };
	for (const listener of listeners) listener();
}

if (isDesktop) {
	void listen<{ view: string; url: string; is_loading: boolean }>(
		"browser-page",
		({ payload }) => {
			const view = [...views.values()].find(({ id }) => id === payload.view);
			if (view) {
				setPage(view, { url: payload.url, isLoading: payload.is_loading });
			}
		},
	);
}

/** The page beside a Thread. */
export const usePage = (key: Key) =>
	React.useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		() => views.get(key)?.page ?? empty,
	);

/** A Thread that was just started keeps the page that was open while it was written. */
export function carryPage(id: Key) {
	const view = views.get("new");
	if (!view) return;
	views.delete("new");
	views.set(id, view);
	setPage(view, {});
}

/** Outside of the window. It's drawn there as usual, so an agent can go on while the user looks at something else. */
const parked = ({ size }: View): Bounds => ({
	x: -size.width - 200,
	y: 0,
	...size,
});

const tellPlace = (view: View) => {
	if (!view.isOpen) return Promise.resolve();
	const isNeeded = Date.now() - view.usedAt < LEFT;
	const bounds = view.bounds ?? (isNeeded ? parked(view) : null);
	const told = JSON.stringify([bounds, view.isShown]);
	if (told === view.told) return Promise.resolve();
	view.told = told;
	return invoke<void>("browser_place", {
		view: view.id,
		bounds,
		isSilent: !view.isShown,
	});
};

/** Windows usually takes less than a second for it. */
const SLOWEST_OPEN = 20_000;

/** The panel and an agent often ask for the same page at the same moment. */
async function openPage(view: View, url: string) {
	setPage(view, { url, isLoading: isDesktop });
	if (isDesktop) await view.opening.open(url, () => makePage(view, url));
}

async function makePage(view: View, url: string) {
	const { id } = view;
	const bounds = view.bounds ?? parked(view);
	try {
		await within(
			SLOWEST_OPEN,
			invoke("browser_open", { view: id, url, bounds }),
			() => {
				// Whatever holds this one up, the next try gets a new one.
				view.id = crypto.randomUUID();
				view.isOpen = false;
				void invoke("browser_close", { view: id }).catch(() => {});
				return new Error(
					"The browser beside this Thread didn't open in time. The next try gets a new one, so try once more.",
				);
			},
		);
	} catch (error) {
		setPage(view, { isLoading: false });
		throw error;
	}
	view.isOpen = true;
	view.told = "";
	// It may have moved, or been covered, while it was opening.
	await tellPlace(view);
	closeOld();
}

function closeOld() {
	const old = [...views.values()]
		.filter(
			({ isOpen, isShown, usedAt }) =>
				isOpen && !isShown && Date.now() - usedAt > LEFT,
		)
		.sort((a, b) => a.seenAt - b.seenAt);
	const open = [...views.values()].filter(({ isOpen }) => isOpen).length;
	for (const view of old.slice(0, Math.max(0, open - MOST))) {
		view.isOpen = false;
		void invoke("browser_close", { view: view.id }).catch(() => {});
	}
}

export const goTo = (key: Key, url: string) =>
	void attempt(openPage(viewOf(key), url));

export function movePage(key: Key, to: "back" | "forward" | "reload" | "stop") {
	const view = viewOf(key);
	if (view.isOpen) void attempt(invoke("browser_move", { view: view.id, to }));
	if (to === "stop") setPage(view, { isLoading: false });
}

const overlaps = (a: DOMRect, b: DOMRect) =>
	b.width > 0 &&
	a.left < b.right &&
	b.left < a.right &&
	a.top < b.bottom &&
	b.top < a.bottom;

/** Menus, dialogs and toasts. The page would cover them, so it makes room. */
const IN_FRONT =
	"[role=dialog], [role=menu], [role=tooltip], [data-slot=composer-menu], [data-sonner-toast]";

/** Keeps the page exactly over `element`, for as long as it's on the screen. */
export function followElement(key: Key, element: HTMLElement) {
	const view = viewOf(key);
	let frame = 0;
	view.isShown = true;
	// It was closed to save memory.
	if (isDesktop && !view.isOpen && view.page.url) {
		void attempt(openPage(view, view.page.url));
	}
	const update = () => {
		frame = requestAnimationFrame(update);
		const box = element.getBoundingClientRect();
		const isCovered = [...document.querySelectorAll(IN_FRONT)].some((other) =>
			overlaps(box, other.getBoundingClientRect()),
		);
		if (isCovered || box.width < 1) view.bounds = null;
		else {
			view.size = {
				width: Math.round(box.width),
				height: Math.round(box.height),
			};
			view.bounds = {
				x: Math.round(box.x),
				y: Math.round(box.y),
				...view.size,
			};
		}
		if (isDesktop) void tellPlace(view);
	};
	update();
	return () => {
		cancelAnimationFrame(frame);
		view.isShown = false;
		view.bounds = null;
		view.seenAt = Date.now();
		if (isDesktop) void tellPlace(view);
	};
}

/** Says that the agent is at it, and lets go of the page once it isn't anymore. */
function use(view: View) {
	view.usedAt = Date.now();
	if (!view.page.isUsed) setPage(view, { isUsed: true });
	clearTimeout(view.timer);
	view.timer = setTimeout(() => {
		setPage(view, { isUsed: false });
		view.timer = setTimeout(() => {
			void tellPlace(view);
			closeOld();
		}, LEFT);
	}, 2500);
}

export async function openForAgent(key: Key, url: string) {
	const view = viewOf(key);
	use(view);
	await openPage(view, url);
}

/** One command of the browser's own remote control. */
export async function callForAgent(
	key: Key,
	method: string,
	params: Record<string, unknown>,
): Promise<unknown> {
	const view = viewOf(key);
	if (!view.page.url) {
		throw new Error(
			"No page is open beside this Thread. Open one with browser_open.",
		);
	}
	use(view);
	if (!view.isOpen) await openPage(view, view.page.url);
	await tellPlace(view);
	return JSON.parse(
		await invoke<string>("browser_call", {
			view: view.id,
			method,
			params: JSON.stringify(params),
		}),
	);
}
