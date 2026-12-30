import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type {
	Place,
	Project,
	Designs as ProjectDesigns,
} from "@kubyx-studio/api/contract";
import { Hono } from "hono";
import { HiddenBrowser } from "./browser";
import { Designs } from "./designs";
import { Sources } from "./sources";
import { Stills } from "./stills";

/** The page that a hidden browser opens to draw Designs. It's made from its source the first time it's needed. */
async function buildPage() {
	const entry = fileURLToPath(
		import.meta.resolve("@kubyx-studio/design/still"),
	);
	const built = await Bun.build({
		entrypoints: [entry, join(dirname(entry), "worker.ts")],
		target: "browser",
		format: "esm",
		naming: "[name].[ext]",
		minify: true,
	});
	return new Map(
		await Promise.all(
			built.outputs.map(
				async (file) =>
					[file.path.replace(/^.*[\\/]/, ""), await file.text()] as const,
			),
		),
	);
}

const PAGE = `<!doctype html><meta charset="utf-8"><title>Design</title><style>html,body{margin:0;background:#000;overflow:hidden}</style><body><script type="module" src="./still.js"></script>`;

/** Everything about Designs in one place: their files, what they need to run, and pictures of them. */
export class DesignRoom {
	readonly designs: Designs;
	readonly sources: Sources;
	readonly stills: Stills;
	/** Part of every address, so only the app and its hidden browser find them. */
	readonly #token = randomUUID();
	#page: ReturnType<typeof buildPage> | undefined;

	constructor(
		private readonly host: {
			changed: () => void;
			projects: () => Project[];
			places: () => Place[];
			/** The app's own folder on this PC. */
			dataFolder: string;
			/** Of this server, such as "http://127.0.0.1:3000". */
			address: string;
		},
	) {
		const cache = join(host.dataFolder, "designs");
		this.designs = new Designs(host.changed);
		this.sources = new Sources(
			this.designs,
			cache,
			({ id }) =>
				host.places().find(({ projectId, rojo }) => projectId === id && rojo)
					?.rojo ?? null,
		);
		this.stills = new Stills(
			this.designs,
			new HiddenBrowser(join(cache, "browser")),
			(project) => `${host.address}/${this.path(project)}`,
			cache,
		);
	}

	path({ id }: Pick<Project, "id">) {
		return `design/${this.#token}/${id}/`;
	}

	async all(
		project: Project,
		/** The Threads a Design was in. */
		threadsOf: (design: string) => string[],
	): Promise<ProjectDesigns> {
		const [designs, kit] = await Promise.all([
			this.designs.list(project),
			this.designs.kit(project),
		]);
		// Whoever sees the list may open one next.
		if (designs.length > 0) this.sources.warm(project);
		return {
			designs: designs.map((design) => ({
				...design,
				threads: threadsOf(design.id),
			})),
			kit,
			files: this.path(project),
			kits: this.host
				.projects()
				.filter(
					(other) => other.id !== project.id && this.designs.hasKit(other),
				)
				.map(({ id, name }) => ({ projectId: id, name })),
		};
	}

	/** The variant the user wants. Its picture joins the kit, so the next Designs are measured against it. */
	async choose(project: Project, id: string, variant: string | null) {
		await this.designs.choose(project, id, variant);
		if (!variant) return this.designs.removeScreen(project, id);
		void this.stills
			.look(project, id, [{ device: "pc", variant }])
			.then(({ pictures: [picture] }) =>
				picture
					? this.designs.saveScreen(
							project,
							id,
							Buffer.from(picture.data, "base64"),
						)
					: undefined,
			)
			.catch((error) => console.warn(`The picture of ${id}: ${error}`));
	}

	forget(projectId: string) {
		this.designs.forget(projectId);
		this.sources.forget(projectId);
	}

	close() {
		this.designs.close();
		return this.stills.close();
	}

	/** What a running Design asks for, below `/design`. */
	routes() {
		const app = new Hono<{ Variables: { project: Project } }>();
		app.use("/:token/:project/*", async (c, next) => {
			const project = this.host
				.projects()
				.find(({ id }) => id === c.req.param("project"));
			if (c.req.param("token") !== this.#token || !project) return c.notFound();
			c.set("project", project);
			await next();
		});
		app.onError((error, c) => c.text(error.message, 400));
		const file = (
			found: { file: Blob; headers: Record<string, string> } | null,
		) =>
			found
				? new Response(found.file, {
						headers: {
							"X-Content-Type-Options": "nosniff",
							...found.headers,
						},
					})
				: new Response("There’s no such file.", { status: 404 });

		app.get("/:token/:project/start", async (c) =>
			c.json(
				await this.sources.start(
					c.get("project"),
					c.req.query("design") ?? "",
					c.req.query("variant") ?? null,
				),
			),
		);
		app.get("/:token/:project/source", async (c) => {
			const text = await this.sources.file(
				c.get("project"),
				c.req.query("design") ?? "",
				c.req.query("path") ?? "",
			);
			return text === null ? c.notFound() : c.text(text);
		});
		app.get("/:token/:project/picture/:id{\\d+}", async (c) =>
			file(await this.sources.picture(c.get("project"), c.req.param("id"))),
		);
		app.get("/:token/:project/font/:family/:weight/:style", async (c) => {
			const { family, weight, style } = c.req.param();
			const found = await this.sources.font(family, Number(weight), style);
			return file(
				found && {
					file: found,
					headers: { "Cache-Control": "private, max-age=86400" },
				},
			);
		});
		app.get("/:token/:project/image", (c) =>
			file(this.sources.image(c.get("project"), c.req.query("path") ?? "")),
		);
		const jpeg = (data: Buffer | null) =>
			file(
				data && {
					file: new Blob([new Uint8Array(data)]),
					headers: { "Content-Type": "image/jpeg" },
				},
			);
		app.get("/:token/:project/thumb/:design", async (c) =>
			jpeg(await this.stills.thumb(c.get("project"), c.req.param("design"))),
		);
		app.get("/:token/:project/screen/:design", async (c) =>
			jpeg(await this.designs.screen(c.get("project"), c.req.param("design"))),
		);
		app.get("/:token/:project/still", (c) => c.html(PAGE));
		app.get("/:token/:project/:file{(still|worker)\\.js}", async (c) => {
			this.#page ??= buildPage();
			const code = (await this.#page).get(c.req.param("file"));
			return code
				? c.body(code, 200, { "Content-Type": "text/javascript" })
				: c.notFound();
		});
		return app;
	}
}
