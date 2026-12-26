import { createRouter, RouterProvider } from "@tanstack/react-router";
import { createRoot } from "react-dom/client";
import "./index.css";
import { restoreLook } from "./lib/appearance";
import { restoreDrafts } from "./lib/drafts";
import { Bar, Picker } from "./overlay/overlay";
import { routeTree } from "./routeTree.gen";
import { Tray } from "./tray/tray";

// The windows over Roblox and the menu beside the clock are the same page, without the app.
const overlay = new URLSearchParams(location.search).get("overlay");

// The app opens where the user left it.
const LAST_PAGE = "last-page";
if (!overlay && location.pathname === "/") {
	const last = localStorage.getItem(LAST_PAGE);
	if (last?.startsWith("/")) history.replaceState(null, "", last);
}
const router = createRouter({ routeTree });
if (!overlay) {
	router.subscribe("onResolved", ({ toLocation }) =>
		localStorage.setItem(LAST_PAGE, toLocation.href),
	);
}

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}

restoreLook();
const root = document.getElementById("app");
if (!root) throw new Error("Root element not found");
if (!overlay) void restoreDrafts();
if (overlay) {
	document.documentElement.style.background = "transparent";
	document.body.style.background = "transparent";
	root.style.height = "100vh";
	document.addEventListener("contextmenu", (event) => event.preventDefault());
}
createRoot(root).render(
	overlay === "overlay" ? (
		<Bar />
	) : overlay === "capture" ? (
		<Picker />
	) : overlay === "tray" ? (
		<Tray />
	) : (
		<RouterProvider router={router} />
	),
);
