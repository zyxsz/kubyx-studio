import { setAsleep } from "@kubyx-studio/ui/lib/asleep";
import { t, tt } from "@kubyx-studio/ui/lib/language";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "./api";
import { onShown, onTrayAct, showInTray, type TrayAct } from "./desktop";
import { useOverview, useThreads } from "./overview";

// The app's own window does what's chosen beside the clock, also while nobody sees it.

/** Settings are part of the app behind other pages, so they may have to wait until that's there. */
type Asked = "images" | "schedules";
let wantsSettings: "any" | Asked | null = null;
const SETTINGS = "kubyx-settings";

/** Opens the settings from anywhere in the app, at one of their pages. */
export function askForSettings(page: "any" | Asked) {
	wantsSettings = page;
	window.dispatchEvent(new Event(SETTINGS));
}

/** Opens the settings when something else asked for them, such as the menu beside the clock. */
export function useAskedSettings(open: (page?: Asked) => void) {
	const ask = React.useEffectEvent(() => {
		if (!wantsSettings) return;
		const page = wantsSettings;
		wantsSettings = null;
		open(page === "any" ? undefined : page);
	});
	React.useEffect(() => {
		const onAsk = () => ask();
		onAsk();
		window.addEventListener(SETTINGS, onAsk);
		return () => window.removeEventListener(SETTINGS, onAsk);
	}, []);
}

/** What the icon beside the clock shows, and what its menu does. */
export function useTray(onQuit: () => void) {
	const { projects } = useOverview();
	const threads = useThreads();
	const navigate = useNavigate();
	const asking = threads.filter(({ status }) => status === "needs-you").length;
	const working = threads.filter(
		({ status, parentId }) => status === "working" && !parentId,
	).length;

	React.useEffect(() => {
		const parts = [
			asking > 0 &&
				(asking === 1 ? t("1 needs you") : tt("{0} need you", [asking])),
			working > 0 &&
				(working === 1 ? t("1 agent works") : tt("{0} agents work", [working])),
		].filter(Boolean);
		showInTray(
			asking > 0 ? "needs-you" : working > 0 ? "working" : "idle",
			["Kubyx Studio", parts.join(", ")].filter(Boolean).join("\n"),
		);
	}, [asking, working]);

	const act = React.useEffectEvent(async ({ name, thread: id }: TrayAct) => {
		if (name === "quit") return onQuit();
		if (name === "settings") {
			wantsSettings = "any";
			if (location.pathname === "/new") await navigate({ to: "/" });
			window.dispatchEvent(new Event(SETTINGS));
		} else if (name === "new") {
			await navigate({ to: "/" });
		} else if (name === "thread") {
			const thread = threads.find((one) => one.id === id);
			if (!thread) return;
			const project = projects.find(({ id }) => id === thread.projectId);
			if (project && project !== projects[0]) {
				await attempt(api.project.open.mutate({ path: project.path }));
			}
			await navigate({
				to: "/threads/$threadId",
				params: { threadId: thread.id },
			});
		}
	});
	React.useEffect(() => onTrayAct((chosen) => void act(chosen)), []);
	React.useEffect(() => onShown((isShown) => setAsleep(!isShown)), []);
}
