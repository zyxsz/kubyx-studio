import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl, revealItemInDir } from "@tauri-apps/plugin-opener";

// What only the desktop window can do. In a normal browser, which is only used for development, there are simple stand-ins.

export const isDesktop = isTauri();

/** One of Windows' own notifications. A click on it opens the Thread. */
export async function notifyUser(notice: {
	title: string;
	line: string;
	text?: string;
	thread: string | null;
	/** The app makes a sound itself. */
	isSilent?: boolean;
}) {
	if (!isDesktop) return console.info("Notification", notice);
	await invoke("app_notify", notice).catch((error) =>
		console.warn(`Windows didn't show a notification: ${error}`),
	);
}

export type TrayAct = {
	name: "open" | "new" | "thread" | "settings" | "quit";
	thread: string | null;
};

/** Something was chosen in the menu beside the clock, or a notification was clicked. */
export function onTrayAct(run: (act: TrayAct) => void) {
	if (!isDesktop) return () => {};
	const listening = listen<TrayAct>("tray-act", ({ payload }) => run(payload));
	return () => void listening.then((stop) => stop());
}

/** The icon beside the clock, and what it says when someone points at it. */
export function showInTray(
	look: "idle" | "working" | "needs-you",
	text: string,
) {
	if (isDesktop) void invoke("tray_look", { look, text });
}

/** What only the menu beside the clock does. In a browser it's just open. */
export const trayMenu = {
	isAlwaysOpen: !isDesktop,
	act: (name: TrayAct["name"], thread?: string) =>
		isDesktop
			? void invoke("tray_act", { name, thread })
			: console.info("Chosen", name, thread),
	close: () => isDesktop && void invoke("tray_close"),
	resize: (height: number) =>
		isDesktop && void invoke("tray_resize", { height }),
	/** Says on which side of the icon it opened, and null when it closed. */
	onChange(run: (side: "below" | "above" | null) => void) {
		if (!isDesktop) return () => {};
		const listening = [
			listen<boolean>("tray-open", ({ payload }) =>
				run(payload ? "below" : "above"),
			),
			listen("tray-closed", () => run(null)),
		];
		return () => {
			for (const one of listening) void one.then((stop) => stop());
		};
	},
};

export async function pickFolder(title?: string): Promise<string | null> {
	if (!isDesktop) return window.prompt("Path of the folder");
	return open({ directory: true, title: title ?? "Open a Project folder" });
}

/** A Roblox place file, starting in the Project's folder. */
export async function pickPlaceFile(folder: string): Promise<string | null> {
	if (!isDesktop) return window.prompt("Path of the place file");
	return open({
		title: "Open a place file",
		defaultPath: folder,
		filters: [{ name: "Roblox place", extensions: ["rbxl", "rbxlx"] }],
	});
}

/** A program on this PC. */
export async function pickProgram(title: string): Promise<string | null> {
	if (!isDesktop) return window.prompt("Path of the program");
	return open({ title, filters: [{ name: "Program", extensions: ["exe"] }] });
}

export const windowActions = {
	onMinimize: () => isDesktop && getCurrentWindow().minimize(),
	onMaximize: () => isDesktop && getCurrentWindow().toggleMaximize(),
	onClose: () => (isDesktop ? getCurrentWindow().close() : closing?.()),
};

let closing: (() => void) | undefined;

/** Runs instead of closing the window, however the user closes it. */
export function onClosing(run: () => void) {
	closing = run;
	const listening = isDesktop
		? getCurrentWindow().onCloseRequested((event) => {
				event.preventDefault();
				run();
			})
		: undefined;
	return () => {
		closing = undefined;
		void listening?.then((stop) => stop());
	};
}

/** Ends the app, with everything that belongs to it. */
export async function quitNow() {
	if (isDesktop) await invoke("app_quit");
}

export type NewVersion = { version: string; notes: string };

/** A newer version of the app, or null. */
export const findUpdate = () =>
	isDesktop ? invoke<NewVersion | null>("update_check") : null;

/** Loads the version that was found, and tells how much is there, from 0 to 1. */
export async function loadUpdate(onProgress: (part: number) => void) {
	const progress = new Channel<number>();
	progress.onmessage = onProgress;
	await invoke("update_load", { progress });
}

/** Ends the app, installs the version that was loaded, and opens that one. */
export const installUpdate = () => invoke<void>("update_install");

/** Whether the app opens together with Windows. `null` where that isn't possible. */
export const opensWithWindows = async () =>
	isDesktop ? invoke<boolean | null>("autostart_get") : null;
export const openWithWindows = (on: boolean) =>
	invoke<void>("autostart_set", { on });

/** Closes the window. The app goes on beside the clock. */
export async function hideWindow() {
	if (isDesktop) await invoke("app_hide");
}

/** Whether there's a window right now, or only the icon beside the clock. */
export function onShown(run: (isShown: boolean) => void) {
	if (!isDesktop) return () => {};
	const listening = listen<boolean>("app-shown", ({ payload }) => run(payload));
	return () => void listening.then((stop) => stop());
}

export async function showWindow() {
	if (isDesktop) await invoke("app_show");
}

export function openOutside(url: string) {
	if (isDesktop) void openUrl(url);
	else window.open(url, "_blank", "noreferrer");
}

/** Shows a file in Windows' own Explorer. */
export function showInFolder(path: string) {
	if (isDesktop) void revealItemInDir(path);
}

/** Opens the Roblox app and joins the game, like the play button on its page. */
export async function openInRoblox(placeId: number) {
	const url = `roblox://placeId=${placeId}`;
	if (isDesktop) await openUrl(url);
	else window.location.href = url;
}

/** The web view's own menu has nothing to do with the app. Only what the app opens itself shows up. */
export function hideBrowserMenu() {
	const onMenu = (event: MouseEvent) => event.preventDefault();
	document.addEventListener("contextmenu", onMenu);
	return () => document.removeEventListener("contextmenu", onMenu);
}

/** Links open in the user's browser, never inside the app. */
export function openLinksOutside() {
	const onClick = (event: MouseEvent) => {
		const link = (event.target as Element | null)?.closest?.("a[href]");
		const href = link?.getAttribute("href");
		if (!href || !/^(https?|mailto):/.test(href)) return;
		event.preventDefault();
		openOutside(href);
	};
	document.addEventListener("click", onClick);
	return () => document.removeEventListener("click", onClick);
}
