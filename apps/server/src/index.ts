import { trpcServer } from "@hono/trpc-server";
import { appRouter } from "@kubyx-studio/api/routers/index";
import { installed } from "@kubyx-studio/db/installed";
import { initLogger } from "evlog";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { toolRoutes } from "./agents/app-mcp";
import { jobRoutes } from "./agents/jobs";
import type { LanguageLink } from "./editor/editor";
import { desktopOrigins, devOrigin } from "./env.server";
import {
	attachments,
	designs,
	editor,
	models,
	PORT,
	pages,
	sounds,
	studio,
} from "./services";

initLogger({ env: { service: "kubyx-studio-server" } });

const origins = [...(devOrigin ? [devOrigin] : []), ...desktopOrigins];
/** The window gives everything it watches a name of its own, such as "a1b2c3-4.localhost". They all are this PC. */
const isOwnHost = (host: string) =>
	host === `127.0.0.1:${PORT}` ||
	(/^([\w-]+\.)?localhost:\d+$/.test(host) && host.endsWith(`:${PORT}`));

const app = new Hono();

app.use(
	cors({
		origin: origins,
		allowMethods: ["GET", "POST", "OPTIONS"],
		// How large a picture really is.
		exposeHeaders: ["x-size", "x-guessed"],
	}),
);

// This server runs commands on the user's computer, so only the app itself may talk to it. Checking the
// host too keeps out websites that point their own domain at this computer.
const isOwn = ({ headers }: Request) =>
	origins.includes(headers.get("origin") ?? "") &&
	isOwnHost(headers.get("host") ?? "");

app.use("/trpc/*", async (c, next) => {
	if (!isOwn(c.req.raw)) {
		return c.text("Only Kubyx Studio can use this.", 403);
	}
	return next();
});

app.use(
	"/trpc/*",
	trpcServer({
		endpoint: "/trpc",
		router: appRouter,
		createContext: () => ({ studio, editor }),
	}),
);

// Pictures load without an origin. Their ids can't be guessed.
app.get("/attachments/:id", async (c) => {
	const file = await attachments.find(c.req.param("id"));
	if (!file) return c.notFound();
	return c.body(new Uint8Array(file.data), 200, {
		"Content-Type": file.type,
		"Cache-Control": "private, max-age=31536000, immutable",
		"X-Content-Type-Options": "nosniff",
	});
});

app.get(
	"/pages/films/:name",
	async (c) =>
		(await pages.film(c.req.param("name"), c.req.header("range"))) ??
		c.notFound(),
);
app.get(
	"/pages/:id",
	async (c) => (await pages.answer(c.req.param("id"))) ?? c.notFound(),
);

// Studio fetches the pictures it uploads from here. Each address works only while that upload runs.
app.get("/uploads/:token", async (c) => {
	const path = studio.uploadedFile(c.req.param("token"));
	return path ? new Response(Bun.file(path)) : c.notFound();
});

// What Designs are made of: the game's own files, fonts and pictures. The address can't be guessed either.
if (designs) app.route("/design", designs.routes());
if (models) app.route("/model", models.routes());
if (sounds) app.route("/sound", sounds.routes());

// Only the programs the app starts for Codex and Gemini know such an address.
app.route("/jobs", jobRoutes);
// Gemini takes the app's tools from here. Each address belongs to one agent, too.
app.route("/tools", toolRoutes);

app.get("/", (c) => c.text("OK"));

const close = () => void studio.close().finally(() => process.exit(0));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, close);
// The window of the installed app closed. Windows has no signal for that.
if (installed) {
	process.stdin.on("end", close).on("close", close).resume();
}

export default {
	port: PORT,
	// Not reachable from other devices.
	hostname: "127.0.0.1",
	// Threads are watched for as long as they're open.
	idleTimeout: 0,
	fetch: (request: Request, server: Bun.Server<LanguageLink>) => {
		const { pathname } = new URL(request.url);
		if (!pathname.startsWith("/language/")) return app.fetch(request);
		// A website may open a connection to any address, so this one asks who it is too.
		const link = isOwn(request) && editor.linkOf(pathname);
		return link && server.upgrade(request, { data: link })
			? undefined
			: new Response("Only Kubyx Studio can use this.", { status: 403 });
	},
	websocket: editor.socket,
};
