import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow, UserAttentionType } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { sendNotification } from "@tauri-apps/plugin-notification";
import { openUrl, revealItemInDir } from "@tauri-apps/plugin-opener";

// What only the desktop window can do. In a normal browser, which is only used for development, there are simple stand-ins.

export const isDesktop = isTauri();

/** Tells the user something while they look at another window: with a Windows notification, and on the taskbar. */
export async function alertUser(title: string, body: string) {
	if (!isDesktop || document.hasFocus()) return;
	sendNotification({ title, body });
	await getCurrentWindow().requestUserAttention(
		UserAttentionType.Informational,
	);
}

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

/** Runs instead of closing the window, however the user closes it. `closeNow` closes it then. */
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

export async function closeNow() {
	if (isDesktop) await getCurrentWindow().destroy();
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
