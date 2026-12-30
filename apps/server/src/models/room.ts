import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type {
	BlenderJob,
	BlenderWork,
	ModelPace,
	ModelSize,
	MoveModels,
	Project,
	Models as ProjectModels,
} from "@kubyx-studio/api/contract";
import type { Moment } from "@kubyx-studio/viewer/moments";
import type { Plan } from "@kubyx-studio/viewer/plan";
import type { LookShot } from "@kubyx-studio/viewer/shot";
import { Hono } from "hono";
import { HiddenBrowser, type Tab } from "../designs/browser";
import { replaceFile } from "../shared/replace";
import { exportModel, runBlender, type Source } from "./blender";
import { readGameLight } from "./game-light";
import { areSame, readGlb } from "./glb";
import { ModelGroups } from "./groups";
import { Models, type SavedClip, type SavedVariant, toSlug } from "./models";
import { ThumbQueue } from "./thumbs";
import { blenderUsage } from "./usage";
import { wayOf, wayOfFile } from "./way";

/** The page that a hidden browser opens to look at a model. */
async function buildPage() {
	const built = await Bun.build({
		entrypoints: [
			fileURLToPath(import.meta.resolve("@kubyx-studio/viewer/look")),
		],
		target: "browser",
		format: "esm",
		minify: true,
	});
	return (await built.outputs[0]?.text()) ?? "";
}

const PAGE = `<!doctype html><meta charset="utf-8"><title>3D model</title><style>html,body{margin:0;background:#151418;overflow:hidden}</style><body><script type="module" src="./look.js"></script>`;

/** Where three.js keeps what unpacks the shapes. */
const decoder = () => {
	const viewer = fileURLToPath(
		import.meta.resolve("@kubyx-studio/viewer/look"),
	);
	return join(
		dirname(Bun.resolveSync("three/package.json", dirname(viewer))),
		"examples/jsm/libs/draco/gltf",
	);
};

/** One that hangs shouldn't keep the others from their pictures. */
const SLOWEST_THUMB = 90_000;

/** More at once would only make each of them slower. */
const AT_ONCE = 2;

export type WantedVariant = Source & {
	id?: string;
	title: string;
	about?: string;
};
export type WantedPace = {
	title: string;
	speed: number;
	rate?: number;
	size?: string;
};

/** Left out, an animation plays as fast as its feet need to stay in place. That's what games usually do. */
export const toPaces = (
	paces: WantedPace[],
	speed: number | null,
	sizes: ModelSize[] = [],
): ModelPace[] =>
	paces.flatMap((pace): ModelPace[] => {
		const { title, size = null } = pace;
		const own = sizes.filter((one) => !size || one.title === size);
		if (size && own.length === 0) {
			throw new Error(
				`“${title}” is for the size “${size}”, which isn't one of its sizes: ${sizes.map((one) => one.title).join(", ") || "none yet"}. Say it in \`sizes\`.`,
			);
		}
		const toRate = (scale: number) =>
			pace.rate ??
			// Longer legs reach further, so they step less often for the same way.
			(speed ? Math.round((pace.speed / speed / scale) * 100) / 100 : 1);
		return own.length > 0
			? own.map((one) => ({
					title,
					speed: pace.speed,
					rate: toRate(one.scale),
					size: one.title,
				}))
			: [{ title, speed: pace.speed, rate: toRate(1), size: null }];
	});

/** For a GLB with only a few keys that says nothing about it. */
const USUAL_FPS = 30;

export type WantedClip = {
	name: string;
	/** Only for a GLB, when the file itself doesn't tell. */
	fps?: number;
	title?: string;
	about?: string;
	loops?: boolean;
	speed?: number;
	paces?: WantedPace[];
};

type Exporting = { share: number; doing: string; at: number; of: number };

/** Everything about 3D models in one place: their files, their way out of Blender, and pictures of them. */
export class ModelRoom {
	readonly models: Models;
	readonly groups: ModelGroups;
	readonly thumbs = new ThumbQueue<Project>(
		(project, next) => this.#drawThumbs(project, next),
		() => this.models.tell(),
	);
	/** Part of every address, so only the app and its hidden browser find them. */
	readonly #token = randomUUID();
	readonly #cache: string;
	readonly #browser: HiddenBrowser;
	readonly #exporting = new Map<string, Exporting>();
	readonly #jobs = new Map<string, BlenderJob>();
	readonly #stops = new Set<AbortController>();
	/** By the script that runs in Blender. */
	readonly #runs = new Map<string, AbortController>();
	#page: ReturnType<typeof buildPage> | undefined;
	#decoder: string | undefined;

	constructor(
		private readonly host: {
			changed: () => void;
			projects: () => Project[];
			/** An agent works in this Thread right now. */
			isWorking: (threadId: string) => boolean;
			/** The app's own folder on this PC. */
			dataFolder: string;
			/** Of this server, such as "http://127.0.0.1:3000". */
			address: string;
		},
	) {
		this.#cache = join(host.dataFolder, "models");
		this.models = new Models(host.changed);
		this.groups = new ModelGroups(() => this.models.tell());
		this.#browser = new HiddenBrowser(join(this.#cache, "browser"));
	}

	path({ id }: Pick<Project, "id">) {
		return `model/${this.#token}/${id}/`;
	}

	#key = (project: Pick<Project, "id">, id: string) => `${project.id}/${id}`;

	/** What only this PC needs: rough versions, and small pictures for the list. */
	#own = (project: Pick<Project, "id">, id: string, file: string) =>
		join(this.#cache, project.id, id, file);

	async all(project: Project): Promise<ProjectModels> {
		const [found, groups] = await Promise.all([
			this.models.all(project),
			this.groups.all(project),
		]);
		const known = new Set(groups.map(({ id }) => id));
		const models = await Promise.all(
			found.map(async ({ id, model }) => {
				const draft = await stat(this.#own(project, id, "draft.glb")).catch(
					() => null,
				);
				const exporting = this.#exporting.get(this.#key(project, id)) ?? null;
				return {
					...(await this.models.summary(project, id, model)),
					group: model.group && known.has(model.group) ? model.group : null,
					isWorking:
						model.threadId !== null && this.host.isWorking(model.threadId),
					// The app was closed in the middle of it.
					...(model.status === "exporting" &&
						!exporting && { status: "working" as const }),
					draft:
						model.status !== "ready" && draft
							? String(Math.round(draft.mtimeMs))
							: null,
					exporting,
					thumb: await this.#thumbOf(project, id),
				};
			}),
		);
		return {
			way: wayOf(project),
			models,
			groups,
			light: await readGameLight(project.path),
			order: await this.groups.order(project),
			favorites: await this.groups.favorites(project),
			files: this.path(project),
		};
	}

	async move(project: Project, { models, groups, to }: Omit<MoveModels, "id">) {
		for (const group of groups) {
			await this.groups.save(project, { group, parent: to });
		}
		if (
			to !== null &&
			!(await this.groups.all(project)).some(({ id }) => id === to)
		) {
			throw new Error("This group no longer exists.");
		}
		await Promise.all(
			models.map((id) =>
				this.models.change(project, id, (model) => {
					model.group = to;
				}),
			),
		);
	}

	favor(project: Project, model: string, isOn: boolean) {
		return this.groups.favor(project, model, isOn);
	}

	sort(project: Project, group: string | null, order: string[]) {
		return this.groups.sort(project, group, order);
	}

	async deleteGroup(project: Project, id: string) {
		const inside = (await this.models.all(project)).filter(
			({ model }) => model.group === id,
		);
		const to = await this.groups.delete(project, id);
		await this.move(project, {
			models: inside.map(({ id }) => id),
			groups: [],
			to,
		});
	}

	/** A file as an agent writes it, from the Project's folder. */
	file({ path }: Project, file: string) {
		return isAbsolute(file) ? file : resolve(path, file);
	}

	/** Shows a rough version while the agent goes on. Nothing depends on it, so it never fails loudly. */
	draft(project: Project, id: string, source: Source) {
		const out = this.#own(project, id, "draft.glb");
		const work = async () => {
			await mkdir(dirname(out), { recursive: true });
			const next = `${out}.${randomUUID()}.glb`;
			try {
				await exportModel(
					{ ...source, file: this.file(project, source.file) },
					next,
					{ folder: join(this.#cache, "jobs"), isDraft: true },
				);
				await replaceFile(next, out);
				this.models.tell();
			} finally {
				await rm(next, { force: true });
			}
		};
		return work();
	}

	/** Takes variants out of Blender and shows them. The ones that aren't named stay as they are. */
	async show(
		project: Project,
		id: string,
		variants: WantedVariant[],
		clips: WantedClip[] | undefined,
		remove: string[] = [],
		/** Variants that come first, in this order. */
		first: string[] = [],
	) {
		const key = this.#key(project, id);
		if (this.#exporting.has(key)) {
			throw new Error("This model is being exported already. Wait for that.");
		}
		const before = await this.models.get(project, id);
		const stop = new AbortController();
		this.#stops.add(stop);
		const shares = variants.map(() => 0);
		const say = (doing: string) => {
			this.#exporting.set(key, {
				share: shares.reduce((sum, one) => sum + one, 0) / shares.length,
				doing,
				at: Math.min(
					shares.length,
					shares.filter((one) => one >= 1).length + 1,
				),
				of: shares.length,
			});
			this.models.tell();
		};
		say(
			variants.every(({ file }) => wayOfFile(file) === "code")
				? "Running the script"
				: "Opening Blender",
		);
		try {
			await this.models.change(project, id, (model) => {
				model.status = "exporting";
			});
			const taken = new Set<string>();
			const wanted = variants.map((variant) => {
				const base = variant.id ?? toSlug(variant.title);
				let own = base;
				for (let count = 2; taken.has(own); count++) own = `${base}-${count}`;
				taken.add(own);
				return { ...variant, id: own };
			});
			const made: { variant: SavedVariant; notes: string[] }[] = [];
			const failed: string[] = [];
			const waiting = wanted.map((variant, index) => async () => {
				const out = this.models.file(project, id, variant.id);
				const next = `${out}.tmp`;
				const fresh = join(this.#cache, "jobs", `${randomUUID()}.glb`);
				try {
					await mkdir(dirname(fresh), { recursive: true });
					const file = this.file(project, variant.file);
					const { fps, size, ...result } = await exportModel(
						{ ...variant, file },
						fresh,
						{
							folder: join(this.#cache, "jobs"),
							clips: clips?.map(({ name }) => name),
							signal: stop.signal,
							onProgress: (share, doing) => {
								shares[index] = Math.min(0.99, share);
								say(doing);
							},
						},
					);
					const facts = await readGlb(fresh);
					if (facts.parts === 0) {
						throw new Error(
							"Nothing of it came out. Look at which collection or objects hold it.",
						);
					}
					const old = before.variants.find(({ id }) => id === variant.id);
					const same = await sameClips(
						old?.clips ?? [],
						facts.clips,
						out,
						fresh,
					);
					// Copied first: it may lie on another drive.
					await writeFile(next, await readFile(fresh));
					await replaceFile(next, out);
					const problems = [...result.problems];
					if (facts.bytes > 95_000_000) {
						problems.push(
							`The file has ${Math.round(facts.bytes / 1e6)} MB, and GitHub takes at most 100. Smaller pictures or fewer triangles help.`,
						);
					}
					made.push({
						notes: result.notes,
						variant: {
							id: variant.id,
							title: variant.title,
							about: variant.about ?? old?.about ?? "",
							clips: facts.clips.map((clip): SavedClip => {
								const { name, seconds } = clip;
								const stamp = same.get(name) ?? clip.stamp;
								const said = clips?.find((clip) => clip.name === name);
								const known = old?.clips.find((clip) => clip.name === name);
								const speed =
									said?.speed ?? result.speeds[name] ?? known?.speed ?? null;
								return {
									name,
									title: said?.title ?? known?.title ?? spoken(name),
									about: said?.about ?? known?.about ?? "",
									loops:
										said?.loops ??
										result.loops?.[name] ??
										known?.loops ??
										isLoop(name),
									speed,
									paces: said?.paces
										? toPaces(said.paces, speed, before.sizes)
										: (known?.paces ?? []),
									seconds,
									fps: fps ?? said?.fps ?? clip.fps ?? USUAL_FPS,
									start:
										result.clips[name]?.[0] ??
										(fps === null ? clip.start : null) ??
										0,
									stamp,
									approved: known?.approved ?? null,
								};
							}),
							facts: {
								triangles: facts.triangles,
								parts: facts.parts,
								materials: facts.materials,
								bones: facts.bones,
								effects: facts.effects,
								bytes: facts.bytes,
								size: size ?? facts.size,
							},
							problems,
							isApproved: false,
							madeAt: Date.now(),
							source: variant.file,
						},
					});
				} catch (error) {
					failed.push(
						`${variant.title}: ${error instanceof Error ? error.message : error}`,
					);
				} finally {
					await rm(fresh, { force: true }).catch(() => {});
				}
				shares[index] = 1;
				say("Next one");
			});
			await Promise.all(
				Array.from({ length: AT_ONCE }, async () => {
					for (let next = waiting.shift(); next; next = waiting.shift()) {
						await next();
					}
				}),
			);
			// A still variant shown together with a moving one has nothing to repair.
			const there = new Set(
				made.flatMap(({ variant }) => variant.clips.map(({ name }) => name)),
			);
			if (clips?.every(({ name }) => there.has(name))) {
				for (const { variant } of made) {
					variant.problems = variant.problems.filter(
						(problem) => !problem.startsWith("No animation called "),
					);
				}
			}
			const order = new Map(wanted.map(({ id }, index) => [id, index]));
			made.sort(
				(a, b) =>
					(order.get(a.variant.id) ?? 0) - (order.get(b.variant.id) ?? 0),
			);
			const gone = remove.filter((one) => !taken.has(one));
			const after = await this.models.change(project, id, (model) => {
				for (const { variant } of made) {
					const at = model.variants.findIndex(({ id }) => id === variant.id);
					if (at < 0) model.variants.push(variant);
					else model.variants[at] = variant;
				}
				model.variants = model.variants.filter(({ id }) => !gone.includes(id));
				const place = (id: string) => {
					const at = first.indexOf(id);
					return at < 0 ? first.length : at;
				};
				model.variants.sort((a, b) => place(a.id) - place(b.id));
				if (!model.variants.some(({ id }) => id === model.chosen)) {
					model.chosen = null;
				}
				model.status = model.variants.length > 0 ? "ready" : "working";
				model.updatedAt = Date.now();
			});
			for (const one of gone) {
				await rm(this.models.file(project, id, one), { force: true });
			}
			await rm(this.#own(project, id, "draft.glb"), { force: true });
			await this.forgetThumb(project, id);
			return { made, failed, before, after };
		} finally {
			this.#stops.delete(stop);
			this.#exporting.delete(key);
			// Whatever happened, it isn't exported anymore.
			await this.models
				.change(project, id, (model) => {
					if (model.status !== "exporting") return;
					model.status = model.variants.length > 0 ? "ready" : "working";
				})
				.catch(() => {});
			this.models.tell();
		}
	}

	/** Runs an agent's own script in Blender, and shows how far it is. */
	running() {
		return [...this.#jobs.values()];
	}

	/** Says whether there was one. */
	stopRun(id: string) {
		const run = this.#runs.get(id);
		run?.abort();
		return run !== undefined;
	}

	async run(
		project: Project,
		{
			title,
			modelId,
			threadId,
			script,
			blend,
			args,
		}: {
			title: string;
			modelId: string | null;
			threadId: string;
			script: string;
			blend?: string;
			args?: string[];
		},
	) {
		const path = this.file(project, script);
		if (!existsSync(path)) throw new Error(`There's no script ${script}.`);
		const id = randomUUID();
		const stop = new AbortController();
		this.#stops.add(stop);
		const job: BlenderJob = {
			id,
			title,
			modelId,
			threadId,
			startedAt: Date.now(),
			share: null,
			doing: "",
		};
		this.#jobs.set(id, job);
		this.#runs.set(id, stop);
		this.models.tell();
		try {
			const { code, output } = await runBlender({
				script: path,
				blend: blend && this.file(project, blend),
				args,
				cwd: project.path,
				signal: stop.signal,
				onProgress: (share, doing) => {
					job.share = share;
					job.doing = doing;
				},
			});
			return {
				code,
				output,
				seconds: Math.round((Date.now() - job.startedAt) / 1000),
				said: job.share !== null,
			};
		} finally {
			this.#stops.delete(stop);
			this.#jobs.delete(id);
			this.#runs.delete(id);
			this.models.tell();
		}
	}

	work(): BlenderWork {
		return { jobs: [...this.#jobs.values()], usage: blenderUsage() };
	}

	/** Pictures from the same stage the user sees, one for each shot. */
	async look(
		project: Project,
		id: string,
		shots: Omit<LookShot, "url">[],
		variant: string,
	) {
		const file = this.models.file(project, id, variant);
		const info = await stat(file).catch(() => null);
		if (!info) throw new Error(`The variant “${variant}” was never shown.`);
		const url = `./file/${id}/${variant}.glb?v=${Math.round(info.mtimeMs)}`;
		return this.#browser.open(
			`${this.host.address}/${this.path(project)}look`,
			async (tab) => {
				const game = await readGameLight(project.path);
				const pictures: { mediaType: string; data: string }[] = [];
				for (const shot of shots) {
					const data = await tab.run<string>(
						`window.kubyx.shoot(${JSON.stringify({ ...shot, url, game })})`,
					);
					pictures.push({ mediaType: "image/webp", data });
				}
				return pictures;
			},
		);
	}

	/** Moments of an animation that one would hear, worked out from how its parts move. */
	async moments(
		project: Project,
		id: string,
		variant: string,
		clip: string,
	): Promise<Moment[]> {
		const file = this.models.file(project, id, variant);
		const info = await stat(file).catch(() => null);
		if (!info) throw new Error(`The variant “${variant}” was never shown.`);
		const { kind } = await this.models.get(project, id);
		const url = `./file/${id}/${variant}.glb?v=${Math.round(info.mtimeMs)}`;
		return this.#browser.open(
			`${this.host.address}/${this.path(project)}look`,
			(tab) =>
				tab.run<Moment[]>(
					`window.kubyx.moments(${JSON.stringify(url)}, ${JSON.stringify(kind)}, ${JSON.stringify(clip)})`,
				),
		);
	}

	/** Takes a shown model apart for Roblox: a file with every different mesh, and how they're put together. */
	async pack(project: Project, id: string, variant: SavedVariant) {
		const file = this.models.file(project, id, variant.id);
		const info = await stat(file).catch(() => null);
		if (!info) throw new Error(`The variant “${variant.id}” was never shown.`);
		const url = `./file/${id}/${variant.id}.glb?v=${Math.round(info.mtimeMs)}`;
		const loops = Object.fromEntries(
			variant.clips.map(({ name, loops }) => [name, loops]),
		);
		const packed = await this.#browser.open(
			`${this.host.address}/${this.path(project)}look`,
			(tab) =>
				tab.run<{ file: string; plan: Plan }>(
					`window.kubyx.pack(${JSON.stringify(url)}, ${JSON.stringify(loops)})`,
				),
			// A whole map has hundreds of meshes.
			10 * 60_000,
		);
		const path = join(this.#cache, "jobs", `${randomUUID()}.glb`);
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, Buffer.from(packed.file, "base64"));
		return { path, plan: packed.plan };
	}

	async #thumbOf(project: Pick<Project, "id">, id: string) {
		const file = await stat(this.#own(project, id, "thumb.webp")).catch(
			() => null,
		);
		return file && String(Math.round(file.mtimeMs));
	}

	/** It looks different now. */
	async forgetThumb(project: Project, id: string) {
		this.thumbs.forget(project, id);
		await rm(this.#own(project, id, "thumb.webp"), { force: true });
		this.models.tell();
	}

	/** Draws the small pictures of several models of one Project, in a browser of its own, so the app's window never waits. */
	#drawThumbs(project: Project, next: () => string | undefined) {
		return this.#browser.open(
			`${this.host.address}/${this.path(project)}look`,
			async (tab) => {
				const game = await readGameLight(project.path);
				for (let id = next(); id; id = next()) {
					await this.#drawThumb(project, id, game, tab).catch((error) =>
						console.error(`Couldn't draw the model ${id}`, error),
					);
				}
			},
			// Large maps take half a minute each.
			30 * 60_000,
		);
	}

	async #drawThumb(
		project: Project,
		id: string,
		game: Awaited<ReturnType<typeof readGameLight>>,
		tab: Tab,
	) {
		if (await this.#thumbOf(project, id)) return;
		const { kind, variants, chosen } = await this.models.get(project, id);
		const variant = variants.find(({ id }) => id === chosen) ?? variants[0];
		if (!variant) return;
		const info = await stat(this.models.file(project, id, variant.id));
		const shot: LookShot = {
			url: `./file/${id}/${variant.id}.glb?v=${Math.round(info.mtimeMs)}`,
			kind,
			game,
			width: 480,
			height: 360,
		};
		const data = await Promise.race([
			tab.run<string>(`window.kubyx.shoot(${JSON.stringify(shot)})`),
			Bun.sleep(SLOWEST_THUMB).then(() => {
				throw new Error("It took too long.");
			}),
		]);
		const now = await stat(this.models.file(project, id, variant.id));
		// It was exported again meanwhile, so this picture is old already.
		if (now.mtimeMs !== info.mtimeMs) return;
		const path = this.#own(project, id, "thumb.webp");
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, Buffer.from(data, "base64"));
	}

	async delete(project: Project, id: string) {
		await this.models.delete(project, id);
		await rm(dirname(this.#own(project, id, "thumb.webp")), {
			recursive: true,
			force: true,
		});
	}

	close() {
		for (const stop of this.#stops) stop.abort();
		this.thumbs.close();
		this.models.close();
		return this.#browser.close();
	}

	/** What the app's window and the hidden browser ask for, below `/model`. */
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
		const send = async (path: string, type: string, isForever = false) => {
			const file = Bun.file(path);
			if (!(await file.exists())) {
				return new Response("There’s no such file.", { status: 404 });
			}
			return new Response(file, {
				headers: {
					"Content-Type": type,
					"X-Content-Type-Options": "nosniff",
					// Its address changes with its content.
					"Cache-Control": isForever
						? "private, max-age=31536000, immutable"
						: "no-cache",
				},
			});
		};
		const glb = "model/gltf-binary";
		app.get("/:token/:project/file/:model/:file{[\\w-]+\\.glb}", (c) => {
			const { model, file } = c.req.param();
			const variant = file.replace(/\.glb$/, "");
			const path = this.models.file(c.get("project"), model, variant);
			return send(path, glb, c.req.query("v") !== undefined);
		});
		app.get("/:token/:project/draft/:model", (c) => {
			const { model } = c.req.param();
			this.models.folder(c.get("project"), model);
			return send(this.#own(c.get("project"), model, "draft.glb"), glb);
		});
		app.get("/:token/:project/thumb/:model", (c) => {
			const { model } = c.req.param();
			this.models.folder(c.get("project"), model);
			const path = this.#own(c.get("project"), model, "thumb.webp");
			return send(path, "image/webp", c.req.query("v") !== undefined);
		});
		app.get("/:token/:project/group/:group", (c) =>
			send(
				this.groups.picture(c.get("project"), c.req.param("group")),
				"image/webp",
				true,
			),
		);
		app.get("/:token/:project/picture/:model/:comment", (c) => {
			const { model, comment } = c.req.param();
			const path = this.models.picture(c.get("project"), model, comment);
			return send(path, "image/webp", true);
		});
		app.get("/:token/:project/draco/:file{[\\w.]+}", (c) => {
			this.#decoder ??= decoder();
			const file = c.req.param("file");
			const type = file.endsWith(".wasm")
				? "application/wasm"
				: "text/javascript";
			return send(join(this.#decoder, file), type);
		});
		app.get("/:token/:project/look", (c) => c.html(PAGE));
		app.get("/:token/:project/look.js", async (c) => {
			this.#page ??= buildPage();
			return c.body(await this.#page, 200, {
				"Content-Type": "text/javascript",
			});
		});
		return app;
	}
}

/**
 * The stamps of animations that move exactly as before, though the file around them is different, such as after others were
 * added to its timeline. They keep their stamp, and with it what the user said about them.
 */
async function sameClips(
	before: Pick<SavedClip, "name" | "stamp">[],
	now: { name: string; stamp: string }[],
	oldFile: string,
	newFile: string,
) {
	const unsure = before.filter(({ name, stamp }) =>
		now.some((clip) => clip.name === name && clip.stamp !== stamp),
	);
	const same = new Map<string, string>();
	if (unsure.length === 0 || !existsSync(oldFile)) return same;
	const [old, next] = await Promise.all(
		[oldFile, newFile].map((file) => readGlb(file, true).catch(() => null)),
	);
	for (const { name, stamp } of unsure) {
		const [was, is] = [old, next].map(
			(facts) => facts?.clips.find((clip) => clip.name === name)?.moves,
		);
		if (was && is && areSame(was, is)) same.set(name, stamp);
	}
	return same;
}

/** "Chicken_TurnLeft" as "Turn left". */
export const spoken = (name: string) => {
	const parts = name
		.split(/[_\s.|]+/)
		.filter(Boolean)
		.flatMap((part) => part.split(/(?<=[a-z])(?=[A-Z0-9])/));
	// The model's own name in front says nothing here.
	const own = name.includes("_") && parts.length > 1 ? parts.slice(1) : parts;
	const text = own.join(" ").toLowerCase();
	return text.charAt(0).toUpperCase() + text.slice(1);
};

const isLoop = (name: string) =>
	/idle|walk|run|swim|fly|hover|loop|float|sit|sleep|lie/i.test(name);
