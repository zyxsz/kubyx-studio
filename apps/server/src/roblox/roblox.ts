import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import {
	copyFile,
	mkdir,
	readdir,
	readFile,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import {
	basename,
	dirname,
	extname,
	isAbsolute,
	join,
	relative,
	resolve,
} from "node:path";
import type {
	AccessMode,
	Place,
	PlaceDetails,
	PlaceVersion,
	PlaytestRun,
	Project,
	RobloxGame,
	RobloxKey,
	RojoAction,
	StudioAction,
	StudiosState,
	Versions,
} from "@kubyx-studio/api/contract";
import { bringTools } from "../bring/tools";
import { Channel, onlyLatest, throttle } from "../channel";
import { isInside } from "../files";
import type { SharedPlace } from "../shared/sections";
import type { Store } from "../store";
import { takeTurn } from "./busy";
import {
	aboutPlace,
	canUpload,
	checkKey,
	isModelFile,
	uploadPictures,
	versionsOf,
} from "./cloud";
import { EDIT_POINT } from "./luau";
import { foldLines } from "./output";
import {
	findPlaces,
	gamesFrom,
	iconsOf,
	isPublicGame,
	placeKey,
	placesOf,
	universeOf,
} from "./places";
import {
	connectRojo,
	differentScripts,
	RojoServers,
	rojoVersion,
} from "./rojo";
import { StudioMcp } from "./studio-mcp";
import {
	type OpenStudio,
	ROJO_OFF,
	type SavedStudio,
	StudioLost,
	type StudioSystem,
	Studios,
	type Target,
} from "./studios";
import type { Upload } from "./system";
import { studioTools } from "./tools";
import { Tries } from "./tries";
import { runUpdate, type UpdateKind } from "./updates";
import {
	installedRojoPlugin,
	installedStudio,
	latestRojo,
	latestStudio,
	toVersion,
	updateStudio,
} from "./versions";
import { readWayIn, saveWayIn } from "./way-in";
import { freeMemory, protect, unprotect } from "./windows";

const BACKUPS = 10;
const GAMES_FRESH = 5 * 60_000;
/** A large place takes Studio a while to publish. */
const PUBLISHING = 4 * 60_000;
/** Studio may first look through the place, or ask something. */
const BEGINS_WITHIN = 45_000;
/** How long scripts may take to arrive in Studio before they count as not synced. */
const SYNCING = 20_000;

/** Adds something the agent should know. Nothing when the answer has no text for it. */
function withNote<Result>(result: Result, note: string): Result | undefined {
	const add = (text: string) => `${text}\n\nNote: ${note}`;
	if (typeof result === "string") return add(result) as Result;
	if (
		result &&
		typeof result === "object" &&
		"text" in result &&
		typeof result.text === "string"
	) {
		return { ...result, text: add(result.text) };
	}
}

const MOST_FILES = 500;

/** What an agent named: files, folders and patterns, from the Project's folder. */
export async function filesOf(folder: string, wanted: string[]) {
	const found = new Set<string>();
	for (const one of wanted) {
		const path = resolve(folder, one);
		const about = await stat(path).catch(() => null);
		if (about?.isDirectory()) {
			for (const name of (await readdir(path)).sort()) {
				if (canUpload(name)) found.add(join(one, name).replaceAll("\\", "/"));
			}
		} else if (!about && /[*?{[]/.test(one)) {
			const pattern = one.replaceAll("\\", "/");
			if (isAbsolute(one)) {
				throw new Error(`Write ${one} from the Project's folder.`);
			}
			const all = await Array.fromAsync(
				new Bun.Glob(pattern).scan({ cwd: folder, onlyFiles: true }),
			);
			for (const file of all.sort()) {
				if (canUpload(file)) found.add(file.replaceAll("\\", "/"));
			}
		} else found.add(one);
	}
	if (found.size === 0) {
		throw new Error(
			`There are no pictures or meshes in ${wanted.join(", ")}. PNG, JPG, BMP, TGA, FBX and GLB files count.`,
		);
	}
	if (found.size > MOST_FILES) {
		throw new Error(
			`These are ${found.size} files, and one call takes ${MOST_FILES}. Name a part of them.`,
		);
	}
	return [...found];
}

/** Writes the ids of an upload into a file, beside the ones that are in it already. Says only what matters. */
export async function keepIds(path: string, name: string, said: string) {
	const before = await readFile(path, "utf8").catch(() => null);
	let known: Record<string, unknown> = {};
	if (before !== null) {
		try {
			const read: unknown = JSON.parse(before);
			if (!read || typeof read !== "object" || Array.isArray(read)) throw read;
			known = read as Record<string, unknown>;
		} catch {
			return `${name} isn't a JSON object, so nothing was written into it.\n\n${said}`;
		}
	}
	const lines = said.split("\n");
	const ids = lines.flatMap((line) => {
		const [, file, id] = line.match(/^(.*): (rbxassetid:\/\/\d+)$/) ?? [];
		return file && id ? [[file, id] as const] : [];
	});
	const failed = lines.filter((line) => /: FAILED, /.test(line));
	await mkdir(dirname(path), { recursive: true });
	await writeFile(
		path,
		`${JSON.stringify({ ...known, ...Object.fromEntries(ids) }, null, "\t")}\n`,
	);
	return [
		`${ids.length} of ${ids.length + failed.length} are on Roblox, and ${name} has the id of each.`,
		failed.length > 0 && `These didn't work:\n${failed.join("\n")}`,
	]
		.filter(Boolean)
		.join("\n\n");
}

/** The Thread that uses Roblox Studio. */
export type RobloxUser = {
	threadId: string;
	project: Project;
	accessMode(): AccessMode;
	/** Throws when the user doesn't allow it. */
	ask(tool: string, input: string): Promise<void>;
	/** Wakes the agent up with a message from the app. */
	tell(text: string): void;
	/** What another Thread is called. */
	titleOf(threadId: string): string | undefined;
};

/** Everything the app does with Roblox: Studios, the places of each Project, Rojo and the user's key. */
export class Roblox {
	readonly #studios: Studios;
	readonly #rojo = new RojoServers({
		changed: () => this.#send.request(),
		gone: (project) => this.#studios.rojoChanged(project, true),
	});
	/** Rojo projects the user stopped. They stay off until the user starts them, or publishes. */
	readonly #rojoOff = new Set<string>();
	/** Where the Projects are. */
	#folders = new Map<string, string>();
	/** Threads that know that Rojo leaves files alone. */
	readonly #toldAboutFiles = new Set<string>();
	readonly #state = new Channel<StudiosState>(onlyLatest);
	readonly #send = throttle(() => this.#state.send(this.state()), 150);
	readonly #jobs = new Map<string, number>();
	readonly #stops = new Map<string, number>();
	/** Files that Studio may fetch while it uploads them. */
	readonly #served = new Map<string, string>();
	#watchers = 0;
	#versions: Versions | null = null;
	#isUpdating = false;
	#places: Place[] = [];
	#key: { value: string; about: RobloxKey } | null = null;
	#uploads: Record<string, string> = {};
	/** Which of them belong to which Project. */
	#uploadsOf: Record<string, string[]> = {};
	/** Something that everyone in a Project shares is different now. */
	onShared: (projectId: string) => void = () => {};
	#games: { at: number; found: Promise<RobloxGame[]> } | undefined;

	private constructor(
		private readonly store: Store,
		private readonly dataFolder: string,
		private readonly address: string,
		private readonly system: StudioSystem,
		/** Places or the key changed. */
		private readonly changed: () => void,
	) {
		this.#studios = new Studios(new StudioMcp(), system, {
			changed: () => this.#send.request(),
			save: (saved) => void store.saveValue("studios", saved),
			connect: async (studio, target) =>
				target.rojo && this.#rojoOff.has(target.rojo)
					? ROJO_OFF
					: this.#connect(studio, target),
			keep: (studio, target) => this.#save(studio, target),
			recovered: (target, files) => this.#recovered.set(target.name, files),
		});
	}

	static async open({
		store,
		dataFolder,
		address,
		system,
		changed,
	}: {
		store: Store;
		dataFolder: string;
		/** Where Studio reaches this server. */
		address: string;
		system: StudioSystem;
		changed: () => void;
	}) {
		const roblox = new Roblox(store, dataFolder, address, system, changed);
		roblox.#places = (await store.value<Place[]>("places")) ?? [];
		roblox.#uploadsOf =
			(await store.value<Record<string, string[]>>("projectUploads")) ?? {};
		roblox.#uploads =
			(await store.value<Record<string, string>>("uploads")) ?? {};
		const key = await store.value<{ secret: string; about: RobloxKey }>(
			"robloxKey",
		);
		const value = key && unprotect(key.secret);
		if (key && value) roblox.#key = { value, about: key.about };
		roblox.#studios.begin((await store.value<SavedStudio[]>("studios")) ?? []);
		// Memory and processor use change without anyone doing something.
		setInterval(() => {
			if (roblox.#watchers > 0) roblox.#send.request();
		}, 2000).unref();
		void roblox.#lookUpVersions();
		setInterval(() => {
			if (roblox.#watchers > 0) void roblox.#lookUpVersions();
		}, 15_000).unref();
		setInterval(() => {
			if (roblox.#watchers === 0) return;
			void roblox.#rojo.look([...roblox.#rojoProjects().keys()]);
		}, 5000).unref();
		return roblox;
	}

	close() {
		this.#studios.end();
		this.#rojo.close();
	}

	// Studios

	state(): StudiosState {
		return {
			isInstalled: this.system.isInstalled(),
			isSignedIn: this.system.isSignedIn(),
			freeMemory: freeMemory(),
			studios: this.#studios.list(),
			rojo: [...this.#rojoProjects()].map(([id, about]) => ({
				id,
				...about,
				...this.#rojo.about(id),
				studios: this.#studios.connectedTo(id),
			})),
			versions: this.#versions && {
				...this.#versions,
				isStudioUpdating: this.#isUpdating,
			},
		};
	}

	/** Every Rojo project that belongs to a place, by its full path. */
	#rojoProjects() {
		const found = new Map<
			string,
			{ projectId: string; name: string; file: string }
		>();
		for (const { projectId, rojo: file, name } of this.#places) {
			const folder = file && this.#folders.get(projectId);
			if (!folder) continue;
			const id = resolve(folder, file);
			const before = found.get(id);
			found.set(id, {
				projectId,
				file,
				name: before ? `${before.name}, ${name}` : name,
			});
		}
		return found;
	}

	async changeRojo(id: string, action: RojoAction) {
		if (!this.#rojoProjects().has(id)) {
			throw new Error("This Rojo project no longer exists.");
		}
		if (action !== "start") {
			this.#rojoOff.add(id);
			this.#rojo.stop(id);
		}
		if (action === "stop") {
			this.#studios.rojoChanged(id, false);
			return;
		}
		this.#rojoOff.delete(id);
		await this.#rojo.serve(id);
		this.#studios.rojoChanged(id, true);
	}

	/** What's installed is read from the disk each time. What's new is asked at most once an hour. */
	async #lookUpVersions() {
		const [studio, rojo, projects] = await Promise.all([
			latestStudio(),
			latestRojo(),
			this.store.projects(),
		]);
		const folders = new Map(projects.shown.map(({ id, path }) => [id, path]));
		this.#folders = folders;
		const wanted = new Map<string, Versions["rojo"][number]>();
		for (const { projectId, rojo: file } of this.#places) {
			const path = file && folders.get(projectId);
			if (!path) continue;
			const version = rojoVersion(dirname(resolve(path, file)));
			wanted.set(`${projectId} ${version}`, {
				projectId,
				...toVersion(version, rojo),
			});
		}
		this.#versions = {
			studio: toVersion(installedStudio(), studio),
			isStudioUpdating: this.#isUpdating,
			rojoPlugin: toVersion(installedRojoPlugin(), rojo),
			rojo: [...wanted.values()],
		};
		this.#send.request();
	}

	/** Closes every Studio the app opened, because the app closes. */
	async leave(save: boolean) {
		await this.#studios.closeAll(save);
		this.#rojo.close();
	}

	async updateStudio() {
		if (this.#isUpdating) return;
		try {
			await this.#studios.whileClosed(async () => {
				this.#isUpdating = true;
				this.#send.request();
				await updateStudio();
			});
		} finally {
			this.#isUpdating = false;
			await this.#lookUpVersions();
		}
	}

	/** Afterwards, the versions are looked up again. */
	async *runUpdate(project: Project, what: UpdateKind, signal: AbortSignal) {
		try {
			yield* runUpdate(what, project.path, signal);
		} finally {
			await this.#lookUpVersions();
		}
	}

	async *watch(signal: AbortSignal) {
		const changes = this.#state.listen(signal);
		const first = changes.next();
		this.#watchers += 1;
		try {
			yield this.state();
			let next = await first;
			while (!next.done) {
				yield next.value;
				next = await changes.next();
			}
		} finally {
			this.#watchers -= 1;
		}
	}

	change(id: string, action: StudioAction) {
		return this.#studios.change(id, action);
	}

	output(projectId: string) {
		return this.#studios.output(projectId, this.placesIn(projectId));
	}

	openScript(projectId: string, path: string, line: number) {
		return this.#studios.openScript(
			projectId,
			this.placesIn(projectId),
			path,
			line,
		);
	}

	setLimits(limits: { maxStudios: number; studiosSleep: boolean }) {
		this.#studios.setLimits(limits);
	}

	async #connect(
		studio: OpenStudio,
		{ rojo }: Target,
		isAnew = false,
	): Promise<string | null> {
		if (!rojo) return null;
		const problem = await this.#rojo
			.serve(rojo)
			.then((port) => connectRojo(studio, port, isAnew))
			.catch((error) =>
				error instanceof Error ? error.message : String(error),
			);
		// The place is open and useful anyway. The agent hears about it with its next answer.
		if (problem) this.#warnings.set(studio.name, problem);
		else this.#warnings.delete(studio.name);
		return problem;
	}

	/** Connects Rojo, and doesn't believe it before every script in Studio is the same as in the Project's files. */
	async #sync(studio: OpenStudio, target: Target): Promise<string | null> {
		if (!target.rojo) return null;
		this.#rojoOff.delete(target.rojo);
		// Rojo doesn't notice a script that was changed in Studio. Connecting anew compares everything.
		for (const isAnew of [false, true]) {
			const problem = await this.#connect(studio, target, isAnew);
			if (problem) return problem;
			const giveUp = Date.now() + (isAnew ? SYNCING : SYNCING / 4);
			for (;;) {
				const { count, names } = await differentScripts(studio, target.rojo);
				if (count === 0) return null;
				if (Date.now() < giveUp) {
					await new Promise((resolve) => setTimeout(resolve, 1000));
					continue;
				}
				if (!isAnew) break;
				const some = `${names.slice(0, 3).join(", ")}${count > 3 ? " and more" : ""}`;
				return count === 1
					? `1 script in Studio isn’t the same as in the Project’s files: ${some}.`
					: `${count} scripts in Studio aren’t the same as in the Project’s files: ${some}.`;
			}
		}
		return null;
	}

	readonly #warnings = new Map<string, string>();
	/** Recovery copies that were put away when a place opened, until an agent heard about them. */
	readonly #recovered = new Map<string, string[]>();
	readonly #runs = new Map<string, PlaytestRun>();
	readonly #tries = new Tries();

	/** The user wrote, so an agent that was told to stop playtesting may try again. */
	heardFromUser(threadId: string) {
		this.#tries.forget(threadId);
	}

	playtestRuns() {
		return [...this.#runs.values()];
	}

	// Threads

	/** Whether something still runs that will wake this Thread's agent up. */
	isBusyFor(threadId: string) {
		return (this.#jobs.get(threadId) ?? 0) > 0;
	}

	/** Its turn is over, so other Threads can have its Studios. */
	release(threadId: string) {
		if (!this.isBusyFor(threadId)) this.#studios.release(threadId);
	}

	/** The user stopped the agent. */
	stop(threadId: string) {
		this.#stops.set(threadId, (this.#stops.get(threadId) ?? 0) + 1);
		this.#jobs.delete(threadId);
		this.#studios.release(threadId);
	}

	/** Studios a Thread waits for without holding anything up, by the Thread and the place. */
	readonly #coming = new Set<string>();

	toolsFor({ threadId, project, accessMode, ask, tell, titleOf }: RobloxUser) {
		const stops = () => this.#stops.get(threadId) ?? 0;
		/** Goes on after the tool answered. The agent stays in the Thread's work, and hears how it went. */
		const later = (run: () => Promise<string>) => {
			const before = stops();
			this.#jobs.set(threadId, (this.#jobs.get(threadId) ?? 0) + 1);
			void run().then((text) => {
				if (stops() !== before) return;
				this.#jobs.set(threadId, (this.#jobs.get(threadId) ?? 1) - 1);
				tell(`[From Kubyx Studio, not the user] ${text}`);
			});
		};
		/** Uses a Studio, but never sits and waits for long until it's free or open. */
		const useSoon = async <Result>(
			target: Target,
			run: (studio: OpenStudio) => Promise<Result>,
		) => {
			if (target.rojo) await this.#rojo.check(target.rojo);
			return takeTurn(run, {
				key: `${threadId} ${target.name}`,
				name: target.name,
				coming: this.#coming,
				use: (once, isWanted) =>
					this.#studios.use(threadId, target, once, isWanted),
				about: () => {
					const { threadId: by, note } = this.#studios.about(target);
					return {
						by:
							by !== null && by !== threadId
								? { title: titleOf(by) ?? "another one" }
								: undefined,
						note,
					};
				},
				later,
			});
		};
		const use = async <Result>(
			wanted: string | undefined,
			run: (studio: OpenStudio) => Promise<Result>,
		) => useSoon(this.#find(project, threadId, wanted), run);
		/** Waits as long as it takes, for something that goes on after the tool answered. */
		const patient = async <Result>(
			wanted: string | undefined,
			run: (studio: OpenStudio) => Promise<Result>,
		) => {
			const target = this.#find(project, threadId, wanted);
			if (target.rojo) await this.#rojo.check(target.rojo);
			return this.#studios.use(threadId, target, run);
		};
		/** A window on the user's screen is only closed after they said yes. */
		const mayClose = async (tool: string, target: Target) => {
			if (!this.#studios.about(target).isShown) return false;
			await ask(
				tool,
				`“${target.name}” is on your screen right now. The agent wants to ${tool === "studio_close" ? "close it" : "close it and open it again"}.`,
			);
			return true;
		};
		const bring = bringTools({
			folder: project.path,
			mayChange: async (tool, input) => {
				if (accessMode() === "ask") await ask(tool, input);
			},
			nameOf: (wanted) => this.#find(project, threadId, wanted).name,
			use,
			patient,
			read: async (wanted, run) => {
				const target = this.#find(project, threadId, wanted);
				const { threadId: by } = this.#studios.about(target);
				// Reading holds nobody up, so it doesn't need a turn. In the middle of a playtest it would.
				if (by !== null && by !== threadId) {
					const seen = await this.#studios.peek(target, async (studio) =>
						studio.isPlaying ? null : { result: await run(studio) },
					);
					if (seen?.result) return seen.result.result;
				}
				return patient(wanted, run);
			},
			later,
			watchStop: () => {
				const before = stops();
				return () => stops() !== before;
			},
			saveCopy: (file) =>
				patient(file, async (studio) => {
					studio.markUnsaved(true);
					await this.#save(studio, this.#find(project, threadId, file));
				}),
			addCopy: async (file, name) => {
				await this.#addCopy(project, file, name);
				// Only now it counts as a copy, so its Rojo project may write into it.
				const target = this.#find(project, threadId, name);
				if (!target.rojo) return this.#whyNotSynced(target);
				await patient(name, async () => {});
				const problem = this.#warnings.get(target.name);
				this.#warnings.delete(target.name);
				const { port } = this.#rojo.about(target.rojo);
				return (
					problem ??
					this.#whyNotSynced(target) ??
					`Rojo is connected on port ${port}, so its scripts follow the files beside it.`
				);
			},
		});
		const tools = studioTools({
			places: () => this.placesIn(project.id),
			accessMode,
			ask,
			use: async (wanted, run, how) => {
				const target = this.#find(project, threadId, wanted);
				if (how === "looks") {
					const { threadId: by } = this.#studios.about(target);
					const seen =
						by !== null && by !== threadId
							? await this.#studios.peek(target, run)
							: undefined;
					if (seen) return seen.result;
				}
				const result =
					how === "patient"
						? await this.#studios.use(threadId, target, run)
						: await useSoon(target, run);
				const warning =
					this.#aboutQuestions(threadId, target) ??
					this.#warnings.get(target.name) ??
					this.#aboutRecovery(target) ??
					this.#aboutFile(threadId, target);
				const noted = warning && withNote(result, warning);
				if (!noted) return result;
				this.#warnings.delete(target.name);
				return noted;
			},
			later,
			nameOf: (wanted) => this.#find(project, threadId, wanted).name,
			wayIn: (place) => readWayIn(project.path, place),
			saveWayIn: async (place, wayIn) => {
				await saveWayIn(project.path, place, wayIn);
			},
			tries: {
				check: (changed) => this.#tries.check(threadId, changed),
				fail: () => this.#tries.fail(threadId),
				forget: () => this.#tries.forget(threadId),
			},
			script: async (file) => {
				const path = resolve(project.path, file);
				if (!isInside(project.path, path) || !/\.luau?$/i.test(path)) {
					throw new Error("`file` has to be a .luau file in the Project.");
				}
				const text = await readFile(path, "utf8").catch(() => null);
				if (text === null) throw new Error(`There's no file ${file}.`);
				return text;
			},
			show: (run) => {
				if (run) this.#runs.set(threadId, { ...run, threadId });
				else this.#runs.delete(threadId);
			},
			watchStop: () => {
				const before = stops();
				return () => stops() !== before;
			},
			aboutOldScripts: (wanted, studio) =>
				this.#aboutOldScripts(studio, this.#find(project, threadId, wanted)),
			reopen: async (wanted, isDiscarding) => {
				const target = this.#find(project, threadId, wanted);
				const isAllowed = await mayClose("studio_reopen", target);
				await this.#studios.reopen(threadId, target, isDiscarding, isAllowed);
				// It may have stopped again right away, and then this connects it once more.
				if (this.#whyNotSynced(target)) {
					await this.#studios.use(threadId, target, (studio) =>
						studio.connect(),
					);
				}
				const why = this.#whyNotSynced(target);
				this.#warnings.delete(target.name);
				if (!why || !target.rojo) return why;
				// Its window can look strange while everything arrives, so what counts is what's in the scripts.
				const { rojo } = target;
				const count = await this.#studios
					.use(threadId, target, (studio) => differentScripts(studio, rojo))
					.then(
						(found) => found.count,
						() => null,
					);
				return count === null
					? why
					: count === 0
						? `${why} But every script in Studio is the same as in the files right now. Change one and look whether it arrives before you rely on it.`
						: `${why} ${count} scripts in Studio aren't the same as in the files.`;
			},
			close: async (wanted, isDiscarding) => {
				const target = this.#find(project, threadId, wanted);
				const isAllowed = await mayClose("studio_close", target);
				await this.#studios.closeFor(threadId, target, isDiscarding, isAllowed);
				return target.name;
			},
			reveal: async (wanted, isShown) => {
				const target = this.#find(project, threadId, wanted);
				if (!isShown) {
					await this.#studios.hideFor(target);
					return target.name;
				}
				await this.#studios.showFor(threadId, target);
				return target.name;
			},
			save: async (studio) => {
				const [target] = this.#studios.heldBy(threadId);
				if (target?.kind !== "place") return this.#save(studio, target);
				const saved = this.#studios.saveSoon(target, () =>
					this.#save(studio, target),
				);
				// What goes wrong right away is still an answer.
				const early = await Promise.race([
					saved,
					new Promise<null>((resolve) => setTimeout(resolve, 2500, null)),
				]);
				if (early) return early;
				const before = stops();
				saved.catch((error) => {
					if (stops() !== before) return;
					tell(
						`[From Kubyx Studio, not the user] ${target.name} was NOT saved: ${error instanceof Error ? error.message : error}`,
					);
				});
				return `${target.name} is being saved to Roblox, which takes about 40 seconds. Go on without waiting: you only hear from it if it fails. Whatever you do next in this place starts once it's done.`;
			},
			publish: (wanted) => this.#publishFor(project, threadId, wanted, ask),
			upload: async (files, group, studio, into) => {
				const all = await filesOf(project.path, files);
				if (!into) return this.#upload(project, all, group, studio);
				const path = resolve(project.path, into);
				if (!isInside(project.path, path)) {
					throw new Error("`ids_file` has to be in the Project.");
				}
				const said = await this.#upload(project, all, group, studio);
				return keepIds(path, into, said);
			},
			whoUses: () => this.#whoUses(project, threadId, titleOf),
			allTools: () => this.#studios.tools(),
		});
		return [...tools, ...bring];
	}

	/** For an agent that wants to know before it asks for a place. Looks at nothing in Studio itself. */
	#whoUses(project: Project, threadId: string, titleOf: RobloxUser["titleOf"]) {
		const name = (id: string) =>
			id === threadId ? "you" : `the Thread “${titleOf(id) ?? "another one"}”`;
		const open = this.#studios
			.list()
			.filter(({ projectId }) => projectId === project.id);
		const lines = open.map((studio) => {
			const { state, waiting, rojo, isManaged } = studio;
			const by = studio.threadId;
			return `- ${studio.name}: ${[
				by ? `used by ${name(by)}` : "open, and nobody uses it",
				state === "playing" && "the game is being played",
				state === "waiting" && "still has to be opened",
				state === "starting" && "opening",
				state === "crashed" && "its Studio isn't open right now",
				!isManaged && "in the user's own Studio",
				waiting.length > 0 && `next: ${waiting.map(name).join(", then ")}`,
				rojo?.state === "connected" && "takes scripts from the Project's files",
			]
				.filter(Boolean)
				.join("; ")}`;
		});
		const closed = this.placesIn(project.id)
			.map((place) => place.name)
			.filter((place) => !open.some((studio) => studio.name === place));
		return [
			lines.join("\n") || "No place of this Project is open.",
			closed.length > 0 &&
				`Not open, so free for anyone: ${closed.join(", ")}.`,
		]
			.filter(Boolean)
			.join("\n");
	}

	/** A copy of a place that an agent works in. A Rojo project in the same folder belongs to it. */
	async #addCopy(project: Project, path: string, name: string) {
		const file = relative(project.path, path).replaceAll("\\", "/");
		const beside = join(dirname(path), "default.project.json");
		const isThere = await stat(beside).catch(() => null);
		const id = placeKey(project.id, { placeId: null, file: path });
		this.#setPlaces(project.id, [
			...this.placesIn(project.id).filter((place) => place.id !== id),
			{
				id,
				projectId: project.id,
				name,
				placeId: null,
				universeId: null,
				file,
				rojo: isThere
					? relative(project.path, beside).replaceAll("\\", "/")
					: null,
				isStart: false,
				isCopy: true,
				source: "user",
				icon: null,
			},
		]);
	}

	/** Questions of a hidden Studio that an agent heard about. */
	readonly #toldQuestions = new Set<string>();

	/** Told once for each: only the user should answer what Studio asks about their place. */
	#aboutQuestions(threadId: string, target: Target) {
		const [title] = this.#studios.questionsOf(target);
		if (title === undefined) return;
		const key = `${threadId} ${target.name} ${title}`;
		if (this.#toldQuestions.has(key)) return;
		this.#toldQuestions.add(key);
		return `Studio asks something in the hidden window of ${target.name}${title && title !== "Roblox Studio" ? `: “${title}”` : ". Its title says nothing, and it's often the offer to restore an older state"}. It may change the place, so don't answer it yourself. Tell the user, and bring it to them with studio_show when they're ready. Until then, some things in this Studio may not work.`;
	}

	/** Told once: a Studio that ended without saving may have left something worth having. */
	#aboutRecovery({ name }: Target) {
		const files = this.#recovered.get(name);
		if (!files) return;
		this.#recovered.delete(name);
		return `Studio had recovery copies of ${name} from a time it wasn't closed the usual way. The app put them away and opened the place as it was last saved: ${files.join(", ")}. They only matter if something you or the user did is missing now.`;
	}

	/** Why the scripts in a place aren't the Project's, or null when they are. */
	#whyNotSynced(place: Target) {
		const { kind, rojo, ...target } = place;
		const now = this.#studios.rojoOf(place);
		if (rojo && now?.state === "connected") return null;
		if (!rojo) {
			return kind === "file"
				? "Rojo isn't connected, because there's no default.project.json beside the file: its scripts are the ones saved in it."
				: null;
		}
		if (now && !now.isManaged) {
			return "The user opened this Studio themselves, so the app doesn't connect Rojo in it, and its scripts may be old. Ask them to connect it in Rojo's own window there, or to close this Studio, and the app then opens its own.";
		}
		if (this.#rojoOff.has(rojo)) {
			return "Rojo isn't connected, because the user stopped it on the Studios page. The scripts in Studio may be old until they start it there again.";
		}
		if (now?.problem) return now.problem;
		return kind === "file" && !("isCopy" in target && target.isCopy)
			? "Rojo isn't connected, though there's a Rojo project beside the file: its scripts are the ones saved in it, not the Project's newest. The app only syncs into files it copied itself, so it never changes one of the user's. For a copy to work in, use studio_copy. Otherwise build the file again with Rojo."
			: `Rojo isn't connected, so its scripts may be old. Rojo itself ${this.#rojo.about(rojo).problem ? `says: ${this.#rojo.about(rojo).problem}` : `is ${this.#rojo.about(rojo).state}`}.`;
	}

	/** What to tell about scripts in Studio that aren't what the Project's files say, right before they're played. */
	async #aboutOldScripts(studio: OpenStudio, target: Target) {
		const { rojo } = target;
		// Scripts of the user's own files are the ones saved in them.
		if (!rojo || (target.kind === "file" && !target.isCopy)) return null;
		try {
			let found = await differentScripts(studio, rojo);
			if (found.count === 0) return null;
			// Something may be on its way still, or its plugin lost Rojo without saying so.
			if (!studio.isPlaying) await studio.connect();
			const isComing = !this.#whyNotSynced(target);
			const giveUp = Date.now() + SYNCING / 4;
			while (isComing && found.count > 0 && Date.now() < giveUp) {
				await new Promise((resolve) => setTimeout(resolve, 1000));
				found = await differentScripts(studio, rojo);
			}
			const { count, names } = found;
			if (count === 0) return null;
			const why =
				this.#whyNotSynced(target) ??
				"Rojo is connected, so they were probably changed in Studio itself. studio_reopen brings the files in again.";
			// It's said here already.
			this.#warnings.delete(target.name);
			return `This played old scripts: ${names.slice(0, 5).join(", ")}${count > 5 ? ` and ${count - 5} more` : ""} ${count === 1 ? "isn't" : "aren't"} the same in Studio as in the Project's files. ${why}`;
		} catch (error) {
			if (error instanceof StudioLost) throw error;
			return `The app couldn't check whether Studio has the newest scripts. ${error instanceof Error ? error.message : error}`;
		}
	}

	/** Told once: in a place file, scripts don't change together with the Project's files. */
	#aboutFile(threadId: string, target: Target) {
		const { kind, rojo, name } = target;
		const key = `${threadId} ${name}`;
		if (kind !== "file" || !rojo || this.#toldAboutFiles.has(key)) return;
		this.#toldAboutFiles.add(key);
		if (this.#studios.rojoOf(target)?.state === "connected") return;
		return "This place is a local file, so Rojo isn't connected: its scripts are the ones in the file, not the Project's newest. Only copies made with studio_copy are synced. Otherwise build the file again with Rojo, or ask the user to connect Rojo on the Studios page.";
	}

	/** Runs Luau that only looks, in the place an agent used last or the start place. It asks nobody, so it must change nothing. */
	read(project: Project, threadId: string, code: string, seconds: number) {
		const target = this.#find(project, threadId, undefined);
		return this.#studios.use(threadId, target, async (studio) => {
			const { failed, text } = await studio.call(
				"execute_luau",
				{
					datamodel_type: studio.isPlaying ? "Client" : "Edit",
					code,
					timeout: seconds,
				},
				(seconds + 10) * 1000,
			);
			if (failed) throw new Error(text.slice(0, 1000));
			return text;
		});
	}

	/** Uploads the meshes of a 3D model, and gives back the id of the file. */
	async uploadModel(name: string, file: string, group?: number) {
		const { value, about } = this.#key ?? {};
		const userId = about?.userId;
		if (!value || about?.problem || !about?.scopes.includes("asset:write")) {
			throw new Error(
				"3D models go to Roblox with a key that may write assets (asset:write), and the app has none. The user can add one in Settings > Roblox.",
			);
		}
		if (!group && !userId) throw new Error("The key belongs to nobody.");
		const [result] = await uploadPictures({
			files: [file],
			name,
			key: value,
			creator: group ? { groupId: group } : { userId: userId ?? 0 },
			known: this.#uploads,
		});
		await this.store.saveValue("uploads", this.#uploads);
		if (!result?.id) throw new Error(result?.problem ?? "Roblox gave no id.");
		return result.id;
	}

	/** Uploads one recording, and gives back its id. Roblox counts how many each month. */
	async uploadSound(
		projectId: string,
		name: string,
		file: string,
		group?: number,
	) {
		const { value, about } = this.#key ?? {};
		const userId = about?.userId;
		if (!value || about?.problem || !about?.scopes.includes("asset:write")) {
			throw new Error(
				"Sounds go to Roblox with a key that may write assets (asset:write), and the app has none. The user can add one in Settings > Roblox.",
			);
		}
		if (!group && !userId) throw new Error("The key belongs to nobody.");
		const [result] = await uploadPictures({
			files: [file],
			name,
			key: value,
			creator: group ? { groupId: group } : { userId: userId ?? 0 },
			known: this.#uploads,
		});
		await this.store.saveValue("uploads", this.#uploads);
		if (!result?.id) throw new Error(result?.problem ?? "Roblox gave no id.");
		await this.#ownUploads(
			projectId,
			Object.keys(this.#uploads).filter(
				(key) => this.#uploads[key] === result.id,
			),
		);
		this.onShared(projectId);
		return result.id;
	}

	/** Runs Luau that changes a place, one script after the other. The whole change can be undone as one step. */
	runAll(
		project: Project,
		threadId: string,
		place: string | undefined,
		scripts: string[],
		/** What to run when one of them fails. */
		clean: string,
	) {
		const target = this.#find(project, threadId, place);
		return this.#studios.use(threadId, target, async (studio) => {
			if (studio.isPlaying) {
				throw new Error("The game is being played in Studio. Stop it first.");
			}
			studio.markUnsaved(true);
			const run = async (code: string) => {
				const { failed, text } = await studio.call(
					"execute_luau",
					{ datamodel_type: "Edit", code, timeout: 120 },
					130_000,
				);
				if (failed) throw new Error(text.slice(0, 1500));
				return text;
			};
			try {
				let last = "";
				for (const [index, code] of scripts.entries()) {
					last = await run(index === 0 ? `${EDIT_POINT}${code}` : code);
				}
				return { said: last, place: target.name };
			} catch (error) {
				await run(clean).catch(() => {});
				throw error;
			}
		});
	}

	/** Which place an agent means. */
	#find(
		project: Project,
		threadId: string,
		wanted: string | undefined,
	): Target {
		const places = this.placesIn(project.id);
		if (!wanted) {
			const [last] = this.#studios.heldBy(threadId);
			if (last) return last;
			const start = places.find(({ isStart }) => isStart) ?? places[0];
			if (start) return this.#targetOf(project, start);
			throw new Error(
				"This Project has no places. Give the path of a place file, or ask the user to add a place on the Places page.",
			);
		}
		const name = wanted.trim().toLowerCase();
		const found =
			places.find((place) => place.name.toLowerCase() === name) ??
			places.find((place) => String(place.placeId) === name) ??
			places.find((place) => place.file?.toLowerCase() === name);
		if (found) return this.#targetOf(project, found);
		if (/\.rbxlx?$/.test(name)) {
			// Such as a test copy an agent just built.
			const path = isAbsolute(wanted) ? wanted : resolve(project.path, wanted);
			const beside = join(dirname(path), "default.project.json");
			return {
				kind: "file",
				path,
				...(existsSync(beside) && { rojo: beside }),
				name: basename(path).replace(/\.rbxlx?$/i, ""),
				projectId: project.id,
			};
		}
		throw new Error(
			`There's no place called "${wanted}". There are: ${places.map((place) => place.name).join(", ") || "none"}.`,
		);
	}

	#targetOf(project: Project, place: Place): Target {
		const base = {
			name: place.name,
			projectId: project.id,
			rojo: place.rojo ? resolve(project.path, place.rojo) : undefined,
		};
		if (place.isCopy && place.file && !place.rojo) {
			// The Rojo project may have come after the copy.
			const beside = join(
				dirname(resolve(project.path, place.file)),
				"default.project.json",
			);
			if (existsSync(beside)) base.rojo = beside;
		}
		return place.placeId === null
			? {
					...base,
					kind: "file",
					path: resolve(project.path, place.file ?? ""),
					...(place.isCopy && { isCopy: true }),
				}
			: {
					...base,
					kind: "place",
					placeId: place.placeId,
					universeId: place.universeId,
				};
	}

	async #save(studio: OpenStudio, target: Target | undefined) {
		let backup = "";
		if (target?.kind === "file") {
			const folder = join(
				this.dataFolder,
				"backups",
				target.projectId ?? "others",
			);
			const extension = extname(target.path);
			const start = basename(target.path, extension);
			await mkdir(folder, { recursive: true });
			const time = new Date().toISOString().replace(/[:.]/g, "-");
			backup = join(folder, `${start} ${time}${extension}`);
			await copyFile(target.path, backup);
			const older = (await readdir(folder))
				.filter((name) => name.startsWith(`${start} `))
				.sort()
				.slice(0, -BACKUPS);
			for (const name of older) await rm(join(folder, name), { force: true });
		}
		const since = Date.now();
		let status: string | undefined;
		try {
			const { text, failed } = await studio.call("save_place", {}, 3 * 60_000);
			status = text.match(/"status":\s*"(\w+)"/)?.[1];
			if (failed || (status && !["Saved", "NotNeeded"].includes(status))) {
				throw new Error(text);
			}
		} catch (error) {
			// Studio's log knows better than its answer, which can get lost or come too early.
			if (target?.kind === "file" || !(await studio.arrived(since))) {
				throw error;
			}
		}
		studio.markUnsaved(false, since);
		return `${status === "NotNeeded" ? "There was nothing to save." : `Saved ${studio.name}.`}${backup ? ` The state before is in ${backup}.` : ""}`;
	}

	// Uploads

	servedFile(token: string) {
		return this.#served.get(token);
	}

	async #upload(
		project: Project,
		files: string[],
		group: number | undefined,
		withStudio: (
			run: (studio: OpenStudio) => Promise<string>,
		) => Promise<string>,
	) {
		const paths = files.map((file) => resolve(project.path, file));
		for (const path of paths) {
			if (!canUpload(path)) {
				throw new Error(
					`${path} isn't a PNG, JPG, BMP or TGA picture, or an FBX or GLB model.`,
				);
			}
			if (!(await stat(path).catch(() => null))) {
				throw new Error(`${path} doesn't exist.`);
			}
		}
		const say = (results: { file: string; id?: string; problem?: string }[]) =>
			results
				.map(({ id, problem }, index) =>
					id
						? `${files[index]}: rbxassetid://${id}`
						: `${files[index]}: FAILED, ${problem}`,
				)
				.join("\n");
		const { value, about } = this.#key ?? {};
		const userId = about?.userId;
		const canWrite =
			value && !about?.problem && about?.scopes.includes("asset:write");
		if (canWrite && (group || userId)) {
			const results = await uploadPictures({
				files: paths,
				key: value,
				creator: group ? { groupId: group } : { userId: userId ?? 0 },
				known: this.#uploads,
			});
			await this.store.saveValue("uploads", this.#uploads);
			const ids = new Set(results.map(({ id }) => id));
			await this.#ownUploads(
				project.id,
				Object.keys(this.#uploads).filter((key) => ids.has(this.#uploads[key])),
			);
			this.onShared(project.id);
			return say(results);
		}
		if (paths.some(isModelFile)) {
			throw new Error(
				"FBX and GLB models only upload with a key that may write assets (asset:write), and the app has none. The user can add one in Settings > Roblox.",
			);
		}
		// Without a key, Studio uploads them one after another.
		return withStudio(async (studio) => {
			const results: { file: string; id?: string; problem?: string }[] = [];
			for (let start = 0; start < paths.length; start += 8) {
				const batch = paths.slice(start, start + 8).map((path) => {
					const token = `${randomUUID()}${extname(path)}`;
					this.#served.set(token, path);
					return { path, token, url: `${this.address}/uploads/${token}` };
				});
				const { text, failed } = await studio
					.call(
						"upload_image",
						{ imagePaths: batch.map(({ url }) => url) },
						batch.length * 20_000 + 20_000,
					)
					.finally(() => {
						for (const { token } of batch) this.#served.delete(token);
					});
				for (const { path, url } of batch) {
					const id = text.match(
						new RegExp(
							`${url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\s*:\\s*"rbxassetid://(\\d+)`,
						),
					)?.[1];
					results.push({
						file: path,
						id,
						problem: id
							? undefined
							: failed
								? foldLines(text.split("\n")).join(" ").slice(0, 200)
								: "Roblox gave no id.",
					});
				}
			}
			return say(results);
		});
	}

	async #ownUploads(projectId: string, keys: string[]) {
		this.#uploadsOf[projectId] = [
			...new Set([...(this.#uploadsOf[projectId] ?? []), ...keys]),
		];
		await this.store.saveValue("projectUploads", this.#uploadsOf);
	}

	/** Ids of pictures by what's in them, so nobody in the Project uploads one twice. */
	uploadsOf(projectId: string) {
		return Object.fromEntries(
			(this.#uploadsOf[projectId] ?? []).flatMap((key) => {
				const id = this.#uploads[key];
				return id ? [[key, id]] : [];
			}),
		);
	}

	takeUploads(projectId: string, uploads: Record<string, string>) {
		Object.assign(this.#uploads, uploads);
		void this.store.saveValue("uploads", this.#uploads);
		void this.#ownUploads(projectId, Object.keys(uploads));
	}

	/** Places as they are for everyone. A file outside of the Project only exists on this PC. */
	sharedPlaces(project: Project): SharedPlace[] {
		return this.placesIn(project.id).flatMap(
			({ id: _, projectId: __, icon: ___, file, ...place }) => {
				const inside =
					file && relative(project.path, resolve(project.path, file));
				if (inside && (inside.startsWith("..") || isAbsolute(inside))) {
					return [];
				}
				return {
					name: place.name,
					placeId: place.placeId,
					universeId: place.universeId,
					file: inside ? inside.replaceAll("\\", "/") : null,
					rojo: place.rojo,
					isStart: place.isStart,
					...(place.isCopy && { isCopy: true }),
					source: place.source,
				};
			},
		);
	}

	takePlaces(project: Project, places: SharedPlace[]) {
		const before = this.placesIn(project.id);
		const pathOf = ({ file }: Pick<Place, "file">) =>
			file && resolve(project.path, file);
		const isSame = (a: SharedPlace, b: Place) =>
			a.placeId !== null
				? a.placeId === b.placeId
				: b.placeId === null && pathOf(a) === pathOf(b);
		const shared = new Set(
			this.sharedPlaces(project).map(({ placeId, file }) =>
				placeId === null ? file : placeId,
			),
		);
		const next = places.map((place): Place => {
			const known = before.find((other) => isSame(place, other));
			return {
				...place,
				id: known?.id ?? placeKey(project.id, place),
				projectId: project.id,
				file: known?.file ?? place.file,
				icon: known?.icon ?? null,
			};
		});
		// What only this PC has stays.
		const own = before.filter(
			(place) =>
				place.file !== null &&
				place.placeId === null &&
				!shared.has(
					relative(project.path, pathOf(place) ?? "").replaceAll("\\", "/"),
				),
		);
		this.#setPlaces(project.id, [...next, ...own]);
	}

	// Places

	get places() {
		return this.#places;
	}

	placesIn(projectId: string) {
		return this.#places.filter((place) => place.projectId === projectId);
	}

	/** Reads the Project's files, and asks Roblox for the names and for the places the files don't mention. */
	async findPlaces(project: Project) {
		const found = await findPlaces(project.path);
		const known = new Map(
			this.placesIn(project.id).map((place) => [place.id, place]),
		);
		const next = new Map<string, Place>();
		const add = (place: Omit<Place, "id" | "projectId">) => {
			const id = placeKey(project.id, place);
			const before = next.get(id) ?? known.get(id);
			next.set(id, {
				...place,
				id,
				projectId: project.id,
				name: place.name || before?.name || "Place",
				rojo: place.rojo ?? before?.rojo ?? null,
				icon: before?.icon ?? null,
			});
		};
		for (const place of found) add({ ...place, icon: null, source: "project" });
		for (const place of known.values()) {
			if (place.source === "user" && !next.has(place.id)) {
				next.set(place.id, place);
			}
		}
		await this.#learn(project, next);
	}

	/** Fills in what Roblox knows: real names, other places of the same game, which one players start in, and icons. */
	async #learn(project: Project, places: Map<string, Place>) {
		for (const place of places.values()) {
			if (place.placeId === null || place.universeId !== null) continue;
			places.set(place.id, {
				...place,
				universeId: await universeOf(place.placeId),
			});
		}
		const universes = new Set(
			[...places.values()].flatMap(({ universeId }) => universeId ?? []),
		);
		for (const universeId of universes) {
			for (const { placeId, name, isStart } of await placesOf(universeId)) {
				const id = placeKey(project.id, { placeId, file: null });
				const before = places.get(id);
				places.set(id, {
					id,
					projectId: project.id,
					placeId,
					universeId,
					name,
					isStart,
					file: null,
					rojo: before?.rojo ?? null,
					source: before?.source ?? "project",
					icon: before?.icon ?? null,
				});
			}
		}
		const icons = await iconsOf(
			[...places.values()].flatMap(({ placeId }) => placeId ?? []),
		);
		this.#setPlaces(
			project.id,
			[...places.values()].map((place) => ({
				...place,
				icon: (place.placeId && icons.get(place.placeId)) || place.icon,
			})),
		);
	}

	#setPlaces(projectId: string, places: Place[]) {
		const order = (place: Place) =>
			(place.isStart ? 0 : 2) + (place.placeId === null ? 1 : 0);
		this.#places = [
			...this.#places.filter((place) => place.projectId !== projectId),
			...places.sort(
				(a, b) => order(a) - order(b) || a.name.localeCompare(b.name),
			),
		];
		void this.store.saveValue("places", this.#places);
		void this.#lookUpVersions();
		this.changed();
		this.onShared(projectId);
	}

	async addPlaces(
		project: Project,
		{ universeId, file }: { universeId?: number; file?: string },
	) {
		const places = new Map(
			this.placesIn(project.id).map((place) => [place.id, place]),
		);
		const base = {
			projectId: project.id,
			rojo: null,
			isStart: false,
			source: "user" as const,
			icon: null,
		};
		if (file) {
			const path = resolve(project.path, file);
			if (!/\.rbxlx?$/i.test(path) || !(await stat(path).catch(() => null))) {
				throw new Error("This isn’t a Roblox place file.");
			}
			const id = placeKey(project.id, { placeId: null, file: path });
			places.set(id, {
				...base,
				id,
				name: basename(path).replace(/\.rbxlx?$/i, ""),
				placeId: null,
				universeId: null,
				file: path,
			});
		}
		if (universeId) {
			const found = await placesOf(universeId);
			if (found.length === 0) {
				throw new Error("Roblox didn’t say which places this game has.");
			}
			for (const { placeId, name, isStart } of found) {
				const id = placeKey(project.id, { placeId, file: null });
				places.set(id, {
					...base,
					...places.get(id),
					id,
					name,
					isStart,
					placeId,
					universeId,
					file: null,
				});
			}
		}
		await this.#learn(project, places);
	}

	forgetPlace(id: string) {
		const place = this.#places.find((candidate) => candidate.id === id);
		if (!place) return;
		this.#setPlaces(
			place.projectId,
			this.placesIn(place.projectId).filter((other) => other.id !== id),
		);
	}

	/** Its places are kept, for when the Project comes back. Studios stay open, because something may be unsaved in them. */
	hideProject(projectId: string) {
		for (const [id, about] of this.#rojoProjects()) {
			if (about.projectId !== projectId) continue;
			this.#rojo.stop(id);
			this.#studios.rojoChanged(id, false);
		}
		this.#folders.delete(projectId);
		this.#send.request();
	}

	showProject({ id, path }: Project) {
		this.#folders.set(id, path);
		this.#send.request();
	}

	#place(project: Project, id: string) {
		const place = this.placesIn(project.id).find(
			(candidate) => candidate.id === id,
		);
		if (!place) throw new Error("This place no longer exists.");
		return place;
	}

	openPlace(project: Project, id: string) {
		return this.#studios.openFor(
			this.#targetOf(project, this.#place(project, id)),
		);
	}

	async details(project: Project, id: string): Promise<PlaceDetails> {
		const { placeId, universeId, file } = this.#place(project, id);
		const none = {
			versions: null,
			published: null,
			isPublic: null,
			serverSize: null,
			file: null,
			backups: [],
		};
		if (placeId === null) {
			const path = resolve(project.path, file ?? "");
			const info = await stat(path).catch(() => null);
			return {
				...none,
				file: info && { path, size: info.size, changedAt: info.mtimeMs },
				backups: await this.#backupsOf(project.id, path),
			};
		}
		const key = this.#key?.value;
		const open = universeId ? isPublicGame(universeId) : null;
		if (!key) return { ...none, isPublic: await open };
		const [isOpen, versions, published, about] = await Promise.all([
			open,
			versionsOf(placeId, key),
			versionsOf(placeId, key, { count: 1, isPublished: true }),
			universeId ? aboutPlace(universeId, placeId, key) : undefined,
		]);
		return {
			...none,
			...about,
			// If the two ever disagree, it's safer to ask once more.
			isPublic: isOpen || about?.isPublic || (about?.isPublic ?? isOpen),
			versions: versions ?? null,
			published: published?.[0] ?? null,
		};
	}

	async #backupsOf(projectId: string, path: string) {
		const folder = join(this.dataFolder, "backups", projectId);
		const start = `${basename(path, extname(path))} `;
		const names = await readdir(folder).catch(() => []);
		const found = await Promise.all(
			names
				.filter((name) => name.startsWith(start))
				.map(async (name) => {
					const copy = join(folder, name);
					return { path: copy, at: (await stat(copy)).birthtimeMs };
				}),
		);
		return found.sort((a, b) => b.at - a.at);
	}

	/** The user says yes to every single one, whatever the Access Mode is. */
	async #publishFor(
		project: Project,
		threadId: string,
		wanted: string | undefined,
		ask: RobloxUser["ask"],
	) {
		const { name } = this.#find(project, threadId, wanted);
		const place = this.placesIn(project.id).find((one) => one.name === name);
		if (!place?.placeId) {
			throw new Error(
				"This place is only a file. The user publishes it once from Studio, and then it has a place on Roblox.",
			);
		}
		const isPublic = place.universeId
			? await isPublicGame(place.universeId)
			: null;
		await ask(
			"studio_publish",
			[
				name,
				isPublic
					? "This game is public. Everyone who plays it gets this version at once."
					: isPublic === false
						? "This game is private. Only you and people you allow can play it."
						: "Roblox didn’t say who can play this game. It may be public.",
				"What’s in Studio right now goes out, saved or not. Studio comes to the front for a moment.",
			].join("\n\n"),
		);
		const version = await this.publish(project, place.id, threadId);
		return `${name} is published${version ? `. Players get version ${version.number} now` : ""}. Publishing saved it too.`;
	}

	/** Players get what's in Studio now. */
	async publish(
		project: Project,
		id: string,
		by?: string,
	): Promise<PlaceVersion | null> {
		const place = this.#place(project, id);
		const { placeId } = place;
		if (placeId === null) {
			throw new Error(
				"This place is only a file. Publish it once from Studio, and it gets a place on Roblox.",
			);
		}
		const key = this.#key?.value;
		const newest = async () =>
			key
				? (await versionsOf(placeId, key, { count: 1, isPublished: true }))?.[0]
				: undefined;
		const before = await newest();
		const wait = (ms: number) =>
			new Promise((resolve) => setTimeout(resolve, ms));
		const waitForIt = async (upload: () => Upload | null) => {
			const canAsk =
				key && (await versionsOf(placeId, key, { count: 1 })) !== undefined;
			const start = Date.now();
			while (Date.now() - start < PUBLISHING) {
				await wait(1000);
				const state = upload();
				if (state === "done") {
					// Roblox lists it a moment later.
					for (let tries = 0; canAsk && tries < 5; tries++) {
						const latest = await newest();
						if (latest && latest.number !== before?.number) return latest;
						await wait(1000);
					}
					return null;
				}
				if (state === "failed") {
					throw new Error(
						"Studio couldn’t publish it. It’s on the screen now, and says why.",
					);
				}
				if (state === "none" && Date.now() - start > BEGINS_WITHIN) {
					throw new Error(
						"Studio didn’t begin to publish. Look at it: it may ask something.",
					);
				}
				if (state !== null) continue;
				// Without its log, only Roblox knows, and only for a key that may read versions.
				if (!canAsk) {
					await wait(50_000);
					return null;
				}
				const latest = await newest();
				if (latest && latest.number !== before?.number) return latest;
			}
			throw new Error(
				"Roblox doesn’t show a new version yet. Look at Studio: it may ask something, or still be publishing.",
			);
		};
		const isOut = async (upload: () => Upload | null) => {
			try {
				return await waitForIt(upload);
			} catch (error) {
				// Only what Roblox has counts.
				const latest = before && (await newest().catch(() => undefined));
				if (latest && latest.number !== before.number) return latest;
				throw error;
			}
		};
		return this.#studios.publish(this.#targetOf(project, place), isOut, {
			by,
			sync: (studio, target) => this.#sync(studio, target),
			before: async (studio) => {
				// A test save that's still chosen would go to every player.
				const wayIn = await readWayIn(project.path, place.name);
				if (!wayIn?.after) return;
				await studio.call("execute_luau", {
					datamodel_type: "Edit",
					code: wayIn.after,
				});
			},
		});
	}

	/** The user's own games and their groups', asked from a hidden Studio. */
	games() {
		if (!this.#games || Date.now() - this.#games.at > GAMES_FRESH) {
			const found = this.#studios.withStartPage(gamesFrom);
			this.#games = { at: Date.now(), found };
			found.catch(() => {
				this.#games = undefined;
			});
		}
		return this.#games.found;
	}

	// The user's key

	get key(): RobloxKey | null {
		return this.#key?.about ?? null;
	}

	async setKey(value: string) {
		if (!value) {
			this.#key = null;
			await this.store.saveValue("robloxKey", null);
			this.changed();
			return;
		}
		const about = await checkKey(value);
		const secret = protect(value);
		if (!secret) throw new Error("Windows couldn’t encrypt the key.");
		this.#key = { value, about };
		await this.store.saveValue("robloxKey", { secret, about });
		this.changed();
	}
}
