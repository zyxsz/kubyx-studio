import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import type {
	ElevenLabsKey,
	Project,
	SoundJob,
	SoundKind,
	SoundMaker,
	Sounds,
} from "@kubyx-studio/api/contract";
import { Hono } from "hono";
import { z } from "zod";
import type { AgentProvider, SoundTalk } from "../agents/agent";
import { HiddenBrowser } from "../designs/browser";
import type { ModelRoom } from "../models/room";
import { protect, unprotect } from "../roblox/windows";
import type { Store } from "../store";
import {
	describeMoments,
	describeTake,
	designer,
	finished,
	finishInput,
	oneSound,
	placed,
	placeInput,
	reviewer,
	syncer,
} from "./astra";
import {
	CREDITS_PER_SECOND,
	creditsLeft,
	KeyProblem,
	type MadeSound,
	type MusicPart,
	makeEffect,
	makeMusic,
	NEARLY_USED,
	readAccount,
} from "./elevenlabs";
import { measure, readWav } from "./measure";
import { audioTypes, SoundStore } from "./sounds";

export type Measured = ReturnType<typeof measure>;
export type Take = MadeSound & { by: SoundMaker; prompt: string } & {
	facts: Measured;
};

export type WantedSound = {
	by: SoundMaker;
	kind: SoundKind;
	text: string;
	seconds?: number;
	loops: boolean;
	influence?: number;
	parts?: MusicPart[];
	hasVocals?: boolean;
	count: number;
	folder: string;
	signal: AbortSignal;
};

/** An animation, the way a model that sees pictures and hears can follow it. */
export type WatchedAnimation = {
	model: string;
	clip: string;
	fps: number;
	start: number;
	seconds: number;
	parts: SoundTalk["parts"];
};

/** A page that only listens. It has everything it needs in itself, so nothing has to be built. */
const page =
	() => `<!doctype html><meta charset="utf-8"><title>Sound</title><script>
const measure = ${measure.toString()};
window.kubyx = { measure: async (url) => {
	const answer = await fetch(url);
	const context = new OfflineAudioContext(2, 1, 48000);
	const sound = await context.decodeAudioData(await answer.arrayBuffer());
	return measure(Array.from({ length: sound.numberOfChannels }, (_, one) => sound.getChannelData(one)), sound.sampleRate);
} };</script>`;

/** A model that listens to more at once mixes them up. */
export const MOST_AT_ONCE = 12;

const listenInput = {
	takes: z.array(z.string()).max(MOST_AT_ONCE).optional(),
};
const effectInput = {
	description: z.string().min(1).max(2000),
	seconds: z.number().min(0.5).max(30),
	loops: z.boolean().optional(),
};
const musicInput = {
	description: z.string().min(1).max(4000),
	seconds: z.number().min(3).max(300),
};

/** The Sound tool gets a caption and timed sections. Of those, only the words are worth keeping. */
function describeWanted(wanted: string) {
	try {
		const { caption, sections = [] } = JSON.parse(wanted) as {
			caption?: { description?: string };
			sections?: { description?: string }[];
		};
		return (
			caption?.description ??
			sections.map(({ description }) => description).join(", ")
		);
	} catch {
		return "";
	}
}

/** How many pictures of an animation say enough. More would only cost. */
const FRAMES = 16;
const ON_ONE_SHEET = 8;

export type SoundRoomHost = {
	changed: () => void;
	projects: () => Project[];
	dataFolder: string;
	/** Of this server, such as "http://127.0.0.1:3000". */
	address: string;
};

/** Everything about sounds in one place: their files, what makes them, and the model that hears them. */
export class SoundRoom {
	readonly sounds: SoundStore;
	/** Part of every address, so only the app and its hidden browser find them. */
	readonly #token = randomUUID();
	readonly #browser: HiddenBrowser;
	/** Recordings the hidden browser has to look at. */
	readonly #looking = new Map<string, { data: Uint8Array; ending: string }>();
	readonly #jobs = new Map<string, { job: SoundJob; stop: AbortController }>();
	#key: { value: string; about: ElevenLabsKey } | null = null;

	private constructor(
		private readonly host: SoundRoomHost,
		private readonly store: Store,
		private readonly hearing: Pick<AgentProvider, "talkAboutSounds">,
	) {
		this.sounds = new SoundStore(host.changed);
		this.#browser = new HiddenBrowser(join(host.dataFolder, "sounds-browser"));
	}

	static async open(
		host: SoundRoomHost,
		store: Store,
		hearing: Pick<AgentProvider, "talkAboutSounds">,
	) {
		const room = new SoundRoom(host, store, hearing);
		const saved = await store.value<{ secret: string; about: ElevenLabsKey }>(
			"elevenLabsKey",
		);
		const value = saved && unprotect(saved.secret);
		if (saved && value) room.#key = { value, about: saved.about };
		return room;
	}

	path({ id }: Pick<Project, "id">) {
		return `sound/${this.#token}/${id}/`;
	}

	async all(project: Project): Promise<Sounds> {
		const found = await this.sounds.all(project);
		return {
			sounds: await Promise.all(
				found.map(({ id, sound }) => this.sounds.summary(project, id, sound)),
			),
			jobs: this.jobs().filter(({ projectId }) => projectId === project.id),
			files: this.path(project),
		};
	}

	// The key

	get key() {
		return this.#key?.about ?? null;
	}

	async setKey(value: string) {
		if (!value) {
			this.#key = null;
			await this.store.saveValue("elevenLabsKey", null);
			this.host.changed();
			return;
		}
		const about = await readAccount(value);
		const secret = protect(value);
		if (!secret) throw new Error("Windows couldn’t encrypt the key.");
		this.#key = { value, about };
		await this.store.saveValue("elevenLabsKey", { secret, about });
		this.host.changed();
	}

	/** What's left changes with every sound, also with those from elsewhere. */
	async refreshKey() {
		const key = this.#key;
		if (!key) return null;
		const about = await readAccount(key.value).catch((error: Error) => ({
			...key.about,
			// Without a connection, the key is still fine.
			problem: error instanceof KeyProblem ? error.message : key.about.problem,
		}));
		if (this.#key !== key) return this.key;
		if (JSON.stringify(about) !== JSON.stringify(key.about)) {
			this.#key = { ...key, about };
			await this.store.saveValue("elevenLabsKey", {
				secret: protect(key.value),
				about,
			});
			this.host.changed();
		}
		return about;
	}

	/** Why the user should be asked before more credits are used, or null. */
	whyAsk({ kind, seconds, count }: Omit<WantedSound, "by" | "folder">) {
		const left = creditsLeft(this.key);
		const { limit } = this.key ?? {};
		if (left === null || !limit) return null;
		const cost =
			kind === "music" ? 0 : CREDITS_PER_SECOND * (seconds ?? 5) * count;
		return left - cost < limit * NEARLY_USED
			? `Only ${left.toLocaleString("en-US")} of ${limit.toLocaleString("en-US")} ElevenLabs credits are left${cost ? `, and this takes about ${cost.toLocaleString("en-US")}` : ""}.`
			: null;
	}

	// Making

	async measure(data: Uint8Array, ending: string): Promise<Measured> {
		const wav = readWav(data);
		if (wav) return measure(wav.channels, wav.rate);
		const id = randomUUID();
		this.#looking.set(id, { data, ending });
		try {
			return await this.#browser.open(
				`${this.host.address}/sound/${this.#token}/listen`,
				(tab) => tab.run<Measured>(`window.kubyx.measure("./heard/${id}")`),
			);
		} catch (error) {
			throw new Error(
				`This recording can’t be read. ${error instanceof Error ? error.message : error}`,
			);
		} finally {
			this.#looking.delete(id);
		}
	}

	/** Makes takes of one description. What worked counts, also when others didn't. */
	async make(wanted: WantedSound): Promise<{ takes: Take[]; notes: string[] }> {
		const { by, kind, text, count, loops } = wanted;
		const notes: string[] = [];
		let made: MadeSound[];
		if (by === "codex") {
			if (wanted.hasVocals) {
				throw new Error(
					"Codex makes music without singing only. ElevenLabs can sing: the user can put a key into the settings, under Sounds.",
				);
			}
			made = await this.#withCodex(wanted);
			if (made.length < count && made.length > 0) {
				notes.push(`Only ${made.length} of ${count} were made.`);
			}
		} else {
			const key = this.#needKey();
			const results = await Promise.allSettled(
				Array.from({ length: count }, () =>
					kind === "music"
						? makeMusic(
								{ ...wanted, hasVocals: wanted.hasVocals ?? false },
								key,
							)
						: makeEffect(wanted, key),
				),
			);
			made = results.flatMap((one) =>
				one.status === "fulfilled" ? [one.value] : [],
			);
			const failed = results.find((one) => one.status === "rejected");
			void this.refreshKey();
			if (failed && made.length === 0) throw failed.reason;
			if (failed) {
				notes.push(
					`Only ${made.length} of ${count} worked. ${failed.reason?.message}`,
				);
			}
		}
		if (made.length === 0) throw new Error("No sound came back.");
		const takes = await Promise.all(
			made.map(async (one) => ({
				...one,
				by,
				prompt: text,
				facts: await this.measure(one.data, one.ending),
			})),
		);
		for (const [index, { facts }] of takes.entries()) {
			if (facts.peak < 0.01) notes.push(`Number ${index + 1} is silent.`);
			if (facts.endsLoud && !loops) {
				notes.push(`Number ${index + 1} is cut off at its end.`);
			}
		}
		return { takes, notes };
	}

	#needKey() {
		if (!this.#key) {
			throw new Error(
				"There's no key for ElevenLabs. The user can put one into the settings, under Sounds, or let Codex make the sounds.",
			);
		}
		return this.#key.value;
	}

	#talk(wanted: SoundTalk) {
		const { talkAboutSounds } = this.hearing;
		if (!talkAboutSounds) throw new Error("Codex isn't available here.");
		return talkAboutSounds.call(this.hearing, wanted);
	}

	async #withCodex({
		kind,
		text,
		seconds,
		loops,
		parts,
		count,
		folder,
		signal,
	}: WantedSound): Promise<MadeSound[]> {
		const made: MadeSound[] = [];
		const wishes = [
			`Kind: ${kind}${kind === "music" ? ", instrumental" : ""}.`,
			seconds && `Length: ${seconds} seconds.`,
			loops &&
				"It loops: its end goes over into its beginning without a seam, a fade or a pause.",
			parts?.length &&
				`Its parts, in order:\n${parts.map((part) => `- ${part.name}, ${part.seconds} seconds: ${part.styles.join(", ")}`).join("\n")}`,
		].filter(Boolean);
		const said = await this.#talk({
			folder,
			instructions: oneSound(count),
			parts: [{ type: "text", text: `${text}\n\n${wishes.join("\n")}` }],
			tools: [],
			onSound: async (data) => {
				made.push({ data, ending: "wav", credits: null });
			},
			signal,
		});
		if (made.length === 0) {
			throw new Error(
				`Codex made no sound. ${said || "Its Sound tool may not be part of the plan, or not be installed."}`,
			);
		}
		return made.slice(0, count);
	}

	// Watching and listening

	/** Pictures with their frames, and the moments between them that no picture shows. */
	async watch(
		models: ModelRoom,
		project: Project,
		{
			model: id,
			variant,
			animation,
		}: { model: string; variant?: string; animation: string },
	): Promise<WatchedAnimation> {
		const known = await models.models.get(project, id);
		const wanted = variant ?? known.chosen;
		const found = wanted
			? known.variants.find((one) => one.id === wanted)
			: known.variants[0];
		if (!found) {
			throw new Error(
				`It has no variant “${wanted}”. It has: ${known.variants.map((one) => one.id).join(", ") || "none yet"}.`,
			);
		}
		const clip = found.clips.find(
			({ name, title }) =>
				name === animation || title.toLowerCase() === animation.toLowerCase(),
		);
		if (!clip) {
			throw new Error(
				`It has no animation “${animation}”. It has: ${found.clips.map(({ name }) => name).join(", ") || "none"}.`,
			);
		}
		const { fps, start, seconds, name } = clip;
		const moments = await models.moments(project, id, found.id, name);
		const last = Math.max(1, Math.round(seconds * fps));
		const frames = new Set(
			moments
				.toSorted((a, b) => b.strength - a.strength)
				.slice(0, FRAMES / 2)
				.map(({ time }) => Math.min(last, Math.round(time * fps))),
		);
		const many = Math.min(FRAMES, last + 1);
		for (let index = 0; frames.size < many && index <= last; index++) {
			// Halves of halves, so they lie evenly whenever there are enough.
			frames.add(Math.round(((index * 0.618034) % 1) * last));
		}
		const sorted = [...frames].sort((a, b) => a - b);
		const sheets = Array.from(
			{ length: Math.ceil(sorted.length / ON_ONE_SHEET) },
			(_, index) =>
				sorted.slice(index * ON_ONE_SHEET, (index + 1) * ON_ONE_SHEET),
		);
		const pictures = await models.look(
			project,
			id,
			sheets.map((sheet) => ({
				kind: known.kind,
				clip: name,
				view: "corner" as const,
				frames: sheet.map((frame) => ({
					name: String(start + frame),
					time: Math.min(seconds, frame / fps),
				})),
				width: 960,
				height: 660,
			})),
			found.id,
		);
		return {
			model: id,
			clip: name,
			fps,
			start,
			seconds,
			parts: [
				{
					type: "text",
					text: [
						`The animation “${clip.title}” of the 3D model “${known.title}”${known.about ? ` (${known.about})` : ""}.${clip.about ? ` ${clip.about}` : ""}`,
						`It's ${seconds} seconds long with ${fps} frames a second, from frame ${start} to ${start + last}${clip.loops ? ", and it loops" : ""}. Each picture says its frame.`,
						describeMoments(moments, clip),
					].join("\n"),
				},
				...pictures.map((picture) => ({
					type: "picture" as const,
					...picture,
				})),
			],
		};
	}

	/** Astra makes the sounds, listens, repairs and places them. Nothing is saved until it's done. */
	async design({
		folder,
		brief,
		watched,
		heard,
		makers,
		maySpend,
		onDoing,
		signal,
	}: {
		folder: string;
		brief: string;
		watched: WatchedAnimation | null;
		/** Sounds the game has already, to fit to. */
		heard: { title: string; path: string }[];
		makers: { effect: SoundMaker; music: SoundMaker };
		maySpend(wanted: Omit<WantedSound, "by" | "folder">): Promise<void>;
		onDoing(doing: string): void;
		signal: AbortSignal;
	}) {
		const takes: Take[] = [];
		let unheard = 0;
		const result: { done: ReturnType<typeof finished.parse> | null } = {
			done: null,
		};
		const add = (take: Take) => {
			takes.push(take);
			onDoing(
				takes.length === 1 ? "1 take made" : `${takes.length} takes made`,
			);
			return `T${takes.length}`;
		};
		const find = (name: string) => {
			const take = takes[Number(name.replace(/^\D+/, "")) - 1];
			if (!take) {
				throw new Error(
					`There's no take “${name}”. There are ${takes.length}: ${takes.map((_, index) => `T${index + 1}`).join(", ") || "none"}.`,
				);
			}
			return take;
		};
		const spend = async (
			wanted: Pick<WantedSound, "kind" | "text" | "seconds" | "loops">,
		) => {
			const all = { ...wanted, count: 1, signal };
			await maySpend(all);
			const { takes: made, notes } = await this.make({
				...all,
				by: "elevenlabs",
				folder,
			});
			const names = made.map(add);
			return { text: [`It's ${names.join(", ")}.`, ...notes].join(" ") };
		};
		const said = await this.#talk({
			folder,
			instructions: designer(makers.effect, makers.music),
			parts: [
				{ type: "text", text: `The brief:\n${brief}` },
				...(watched?.parts ?? []),
				...(heard.length > 0
					? [
							{
								type: "text" as const,
								text: `Sounds the game has already, so yours fit to them: ${heard.map(({ title }) => title).join(", ")}. In this order:`,
							},
							...heard.map(({ path }) => ({ type: "sound" as const, path })),
						]
					: []),
			],
			tools: [
				{
					name: "listen",
					description:
						"Plays takes to you and gives their measurements. Without `takes`, all you haven't heard yet, in the order they were made.",
					input: { takes: listenInput.takes },
					run: async ({ takes: names }) => {
						const wanted = Array.isArray(names) ? names.map(String) : [];
						const all = wanted.length
							? wanted.map((name) => ({ name, take: find(name) }))
							: takes.slice(unheard).map((take, index) => ({
									name: `T${unheard + index + 1}`,
									take,
								}));
						if (all.length === 0) {
							throw new Error("There's nothing new to hear. Make one first.");
						}
						const some = all.slice(0, MOST_AT_ONCE);
						if (!wanted.length) unheard += some.length;
						onDoing("Listening");
						return {
							text: `You hear them in this order:\n${some
								.map(
									({ name, take }) =>
										`${describeTake(name, take.facts)} Wanted: ${take.prompt.slice(0, 300)}`,
								)
								.join(
									"\n",
								)}${all.length > some.length ? "\nCall it again for the rest." : ""}`,
							sounds: some.map(({ take }) => ({
								data: take.data,
								type: audioTypes[`.${take.ending}`] ?? "audio/wav",
							})),
						};
					},
				},
				...(makers.effect === "elevenlabs"
					? [
							{
								name: "elevenlabs_effect",
								description:
									"Makes one take of an effect or an ambience with ElevenLabs.",
								input: { ...effectInput },
								run: async (input: Record<string, unknown>) => {
									onDoing("Making a sound");
									return spend({
										kind: input.loops ? "ambience" : "effect",
										text: String(input.description),
										seconds: Number(input.seconds),
										loops: input.loops === true,
									});
								},
							},
						]
					: []),
				...(makers.music === "elevenlabs"
					? [
							{
								name: "elevenlabs_music",
								description:
									"Makes one take of instrumental music with ElevenLabs.",
								input: { ...musicInput },
								run: async (input: Record<string, unknown>) => {
									onDoing("Making music");
									return spend({
										kind: "music",
										text: String(input.description),
										seconds: Number(input.seconds),
										loops: false,
									});
								},
							},
						]
					: []),
				{
					name: "finish",
					description: "Hands the sounds over. Call it once, at the end.",
					input: finishInput,
					run: async (input) => {
						const done = finished.parse(input);
						for (const { variants, favorite } of done.sounds) {
							for (const { take } of variants) find(take);
							if (!variants.some(({ take }) => find(take) === find(favorite))) {
								throw new Error(
									`The favorite ${favorite} has to be one of the variants.`,
								);
							}
						}
						if (!watched && done.sounds.some(({ cues }) => cues?.length)) {
							throw new Error("There's no animation, so leave out the cues.");
						}
						result.done = done;
						return { text: "The app has them. Reply “Done”." };
					},
				},
			],
			onSound: async (data, wanted) => {
				if (makers.effect !== "codex" && makers.music !== "codex") return;
				add({
					data,
					ending: "wav",
					credits: null,
					by: "codex",
					prompt: describeWanted(wanted),
					facts: await this.measure(data, "wav"),
				});
			},
			onDoing,
			signal,
		});
		if (!result.done) {
			throw new Error(
				`Astra ended without a result.${said ? ` It said: ${said.slice(0, 600)}` : ""}`,
			);
		}
		return { ...result.done, find };
	}

	/** Astra listens and answers. */
	async review({
		folder,
		question,
		sounds,
		watched,
		signal,
	}: {
		folder: string;
		question: string;
		sounds: { name: string; path: string; facts: Measured | null }[];
		watched: WatchedAnimation | null;
		signal: AbortSignal;
	}) {
		return this.#talk({
			folder,
			instructions: reviewer,
			parts: [
				...(watched?.parts ?? []),
				{
					type: "text",
					text: `The sounds, in the order you hear them:\n${sounds
						.map(({ name, facts }) =>
							facts ? describeTake(name, facts) : name,
						)
						.join("\n")}\n\nThe question:\n${question}`,
				},
				...sounds.map(({ path }) => ({ type: "sound" as const, path })),
			],
			tools: [],
			signal,
		});
	}

	/** Astra decides on which frames sounds belong. */
	async place({
		folder,
		wish,
		sounds,
		watched,
		signal,
	}: {
		folder: string;
		wish: string;
		sounds: {
			id: string;
			title: string;
			kind: SoundKind;
			path: string;
			facts: Measured;
		}[];
		watched: WatchedAnimation;
		signal: AbortSignal;
	}) {
		const result: { done: ReturnType<typeof placed.parse> | null } = {
			done: null,
		};
		const ids = sounds.map(({ id }) => id);
		const said = await this.#talk({
			folder,
			instructions: syncer,
			parts: [
				...watched.parts,
				{
					type: "text",
					text: `The sounds, in the order you hear them:\n${sounds
						.map(({ id, title, kind, facts }) =>
							describeTake(`\`${id}\` (${title}, ${kind})`, facts, kind),
						)
						.join(
							"\n",
						)}${wish ? `\n\nWhat the other agent wants:\n${wish}` : ""}`,
				},
				...sounds.map(({ path }) => ({ type: "sound" as const, path })),
			],
			tools: [
				{
					name: "place",
					description: "Puts the sounds on their frames. Call it once.",
					input: placeInput,
					run: async (input) => {
						const done = placed.parse(input);
						const wrong = done.places.find(({ sound }) => !ids.includes(sound));
						if (wrong) {
							throw new Error(
								`There's no sound “${wrong.sound}”. There are: ${ids.join(", ")}.`,
							);
						}
						result.done = done;
						return { text: "The app has it. Reply “Done”." };
					},
				},
			],
			signal,
		});
		if (!result.done) {
			throw new Error(
				`Astra ended without a result.${said ? ` It said: ${said.slice(0, 600)}` : ""}`,
			);
		}
		return result.done;
	}

	// What runs in the background

	jobs() {
		return [...this.#jobs.values()].map(({ job }) => job);
	}

	isBusyFor(threadId: string) {
		return this.jobs().some((job) => job.threadId === threadId);
	}

	/** Runs until it's done. `told` gets what the agent should hear, or null when the user stopped the agent itself. */
	start(
		about: Pick<SoundJob, "projectId" | "threadId" | "title">,
		run: (
			signal: AbortSignal,
			onDoing: (doing: string) => void,
		) => Promise<string>,
		told: (text: string | null) => void,
	) {
		const id = randomUUID();
		const stop = new AbortController();
		const job = { ...about, id, doing: "Getting ready", startedAt: Date.now() };
		this.#jobs.set(id, { job, stop });
		this.sounds.tell();
		void run(stop.signal, (doing) => {
			job.doing = doing;
			this.sounds.tell();
		})
			.catch((error) =>
				stop.signal.aborted
					? stop.signal.reason === "thread"
						? null
						: `The work on “${about.title}” was stopped by the user.`
					: `“${about.title}” didn't work: ${error instanceof Error ? error.message : error}`,
			)
			.then((text) => {
				this.#jobs.delete(id);
				this.sounds.tell();
				told(text);
			});
		return id;
	}

	/** Says whether there was one. */
	stop(jobId: string) {
		const found = this.#jobs.get(jobId);
		found?.stop.abort("job");
		return found !== undefined;
	}

	stopThread(threadId: string) {
		for (const { job, stop } of this.#jobs.values()) {
			if (job.threadId === threadId) stop.abort("thread");
		}
	}

	close() {
		for (const { stop } of this.#jobs.values()) stop.abort("thread");
		return this.#browser.close();
	}

	/** One the agent has from elsewhere. */
	async fromFile(project: Pick<Project, "path">, file: string) {
		const path = resolve(project.path, file);
		const ending = extname(path).slice(1).toLowerCase();
		if (!(`.${ending}` in audioTypes)) {
			throw new Error(`${file} isn't a WAV, MP3, OGG or FLAC file.`);
		}
		const info = await stat(path).catch(() => null);
		if (!info?.isFile()) throw new Error(`There's no file ${file}.`);
		if (info.size > 60_000_000) throw new Error(`${file} is too large.`);
		const data = new Uint8Array(await readFile(path));
		return { data, ending, facts: await this.measure(data, ending) };
	}

	/** Lays a recording down for a program that only takes files. */
	async asFile<Result>(
		data: Uint8Array,
		ending: string,
		use: (path: string) => Promise<Result>,
	) {
		const folder = join(this.host.dataFolder, "sounds");
		await mkdir(folder, { recursive: true });
		const path = join(folder, `${randomUUID()}.${ending}`);
		await writeFile(path, data);
		try {
			return await use(path);
		} finally {
			await rm(path, { force: true }).catch(() => {});
		}
	}

	/** What the app's window and the hidden browser ask for, below `/sound`. */
	routes() {
		const app = new Hono();
		app.use("/:token/*", async (c, next) => {
			if (c.req.param("token") !== this.#token) return c.notFound();
			await next();
		});
		app.onError((error, c) => c.text(error.message, 400));
		app.get("/:token/listen", (c) => c.html(page()));
		app.get("/:token/heard/:id", (c) => {
			const found = this.#looking.get(c.req.param("id"));
			if (!found) return c.notFound();
			return c.body(new Uint8Array(found.data), 200, {
				"Content-Type": audioTypes[`.${found.ending}`] ?? "audio/wav",
			});
		});
		app.get("/:token/:project/file/:sound/:file", async (c) => {
			const { project: id, sound, file } = c.req.param();
			const project = this.host.projects().find((one) => one.id === id);
			if (!project) return c.notFound();
			const { variants } = await this.sounds.get(project, sound);
			const found = variants.find((one) => one.file === file);
			if (!found) return c.notFound();
			const recording = Bun.file(this.sounds.file(project, sound, found));
			if (!(await recording.exists())) return c.notFound();
			return new Response(recording, {
				headers: {
					"Content-Type": audioTypes[extname(file)] ?? "audio/wav",
					"X-Content-Type-Options": "nosniff",
					// Its address changes with its content.
					"Cache-Control": "private, max-age=31536000, immutable",
				},
			});
		});
		return app;
	}
}
