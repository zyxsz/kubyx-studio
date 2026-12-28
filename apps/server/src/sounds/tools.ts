import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
	type Project,
	type SoundCue,
	type SoundKind,
	type SoundMaker,
	soundGain,
	soundHeard,
	soundKinds,
	soundMakers,
} from "@kubyx-studio/api/contract";
import { z } from "zod";
import { type AgentTool, defineTool } from "../agents/agent";
import { toModuleName } from "../models/motion";
import { soundsFile, writeSounds } from "../models/motion-sounds";
import type { ModelRoom } from "../models/room";
import { describeTake } from "./astra";
import { creditsLeft } from "./elevenlabs";
import { toFit } from "./measure";
import {
	MOST_AT_ONCE,
	type SoundRoom,
	type Take,
	type WantedSound,
	type WatchedAnimation,
} from "./room";
import { shownSounds } from "./shown";
import type { SavedSound, SavedSoundVariant } from "./sounds";

export type SoundHost = {
	room: SoundRoom;
	models: ModelRoom | undefined;
	project: Project;
	/** Of the agent that uses the tools. */
	threadId: string;
	/** The one the user talks in. */
	rootId: string;
	/** What the user chose in the settings. */
	makers(): { effect: SoundMaker; music: SoundMaker };
	/** Throws when the user doesn't allow it. */
	ask(tool: string, input: string): Promise<void>;
	/** Puts Sounds into the user's conversation, to hear and to choose from. */
	present(ids: string[], text: string): Promise<void>;
	/** The user is away. */
	isAlone(): boolean;
	/** Goes on after the tool answered. The agent hears how it went. */
	later(
		title: string,
		run: (
			signal: AbortSignal,
			onDoing: (doing: string) => void,
		) => Promise<string>,
	): void;
	/** Puts a recording on Roblox. */
	upload?(name: string, file: string, group?: number): Promise<string>;
};

const line = (most: number) => z.string().trim().min(1).max(most);
const soundId = line(61).describe("Its id, as sound_list says.");
const by = z
	.enum(soundMakers)
	.optional()
	.describe(
		"Only when the user asked for one. Left out, it's what they chose in the settings.",
	);
const animated = {
	model: line(61).describe("The id of a 3D model, as model_list says."),
	variant: line(61).optional().describe("Left out: the chosen or first one."),
	animation: line(200),
};
const aboutSound = {
	title: line(60).describe(
		"What one hears, in a few words, in the language of the app, such as “Hammer hit”.",
	),
	about: z
		.string()
		.trim()
		.max(300)
		.optional()
		.describe("Where the game uses it."),
	add_to: soundId
		.optional()
		.describe(
			"A Sound that's there already: these become more variants of it.",
		),
	names: z
		.array(line(40))
		.max(4)
		.optional()
		.describe("What to call each one, such as “Short and dry”."),
};

const factsOf = (variant: SavedSoundVariant) =>
	describeTake(`\`${variant.id}\` (${variant.title})`, variant);

export function describeSound(
	id: string,
	{ title, about, kind, variants, chosen, ask }: SavedSound,
) {
	const heard = soundHeard({ variants, chosen });
	return [
		`\`${id}\`: ${title}, ${kind}${about ? `. ${about}` : ""}`,
		...variants.map(
			(variant) =>
				`  - ${factsOf(variant)}${variant.id === chosen ? " THE USER CHOSE THIS." : ""}${variant.asset ? ` In the game as rbxassetid://${variant.asset}.` : ""}`,
		),
		ask && !ask.isAnswered
			? "  The user still has to choose."
			: !chosen && heard && variants.length > 1
				? "  The user hasn't chosen one."
				: "",
	]
		.filter(Boolean)
		.join("\n");
}

const AWAY =
	"The user is away. The Sounds wait for them in the conversation and on the Sounds page. Go on with what doesn't depend on it, and say at the end that they wait.";
const END =
	"The user hears them in the conversation and chooses. End your turn now: their answer comes as a message. Don't ask again.";

/** How agents make sounds and music, hear them, and bring them into the game. */
export function soundTools(host: SoundHost): AgentTool[] {
	const { room, models, project } = host;
	const { sounds } = room;

	const maySpend = async (wanted: Omit<WantedSound, "by" | "folder">) => {
		const why = room.whyAsk(wanted);
		if (why) await host.ask("sound_generate", `${why}\n\n${wanted.text}`);
	};
	/** Makes takes and puts them on the Sounds page. */
	const make = async (
		wanted: Omit<WantedSound, "folder" | "signal">,
		{
			title,
			about,
			add_to: known,
			names = [],
		}: { title: string; about?: string; add_to?: string; names?: string[] },
	) => {
		if (known) await sounds.get(project, known);
		const { signal } = new AbortController();
		if (wanted.by === "elevenlabs") await maySpend({ ...wanted, signal });
		const { takes, notes } = await room.make({
			...wanted,
			folder: project.path,
			signal,
		});
		const id =
			known ??
			(await sounds.start(project, {
				title,
				about: about ?? "",
				kind: wanted.kind,
				threadId: host.threadId,
			}));
		for (const [index, take] of takes.entries()) {
			await keep(id, take, {
				title: names[index] ?? (takes.length > 1 ? `Take ${index + 1}` : title),
				loops: wanted.loops,
			});
		}
		const credits = takes.some((take) => take.credits !== null)
			? takes.reduce((sum, take) => sum + (take.credits ?? 0), 0)
			: null;
		return [
			describeSound(id, await sounds.get(project, id)),
			...notes,
			credits !== null && `It cost ${credits} ElevenLabs credits.`,
			"You can't hear them yourself. sound_review tells you how they sound, and sound_show lets the user hear them and choose.",
			shownSounds([id]),
		]
			.filter(Boolean)
			.join("\n\n");
	};
	const keep = (
		id: string,
		take: Pick<Take, "data" | "ending" | "facts" | "prompt"> & {
			by: SoundMaker | "file";
		},
		about: {
			title: string;
			about?: string;
			loops: boolean;
			isPick?: boolean;
		},
	) => {
		const { endsLoud: _, clips: __, ...facts } = take.facts;
		return sounds.addVariant(project, id, {
			...facts,
			data: take.data,
			ending: take.ending,
			by: take.by,
			prompt: take.prompt,
			title: about.title,
			about: about.about ?? "",
			loops: about.loops,
			isPick: about.isPick ?? false,
		});
	};
	const show = async (ids: string[]) => {
		const ask = { id: randomUUID(), threadId: host.rootId, isAnswered: false };
		for (const id of new Set(ids)) {
			await sounds.change(project, id, (sound) => {
				if (sound.variants.length === 0) {
					throw new Error(`“${sound.title}” has no recording yet.`);
				}
				sound.ask = ask;
			});
		}
	};
	const watch = (wanted: {
		model: string;
		variant?: string;
		animation: string;
	}) => {
		if (!models) throw new Error("3D models aren't available here.");
		return room.watch(models, project, wanted);
	};
	/** Puts Sounds on an animation. The ones it had of these Sounds are gone. */
	const place = async (
		{ model, clip, fps, start, seconds }: WatchedAnimation,
		cues: { sound: string; frame: number; volume?: number; rate?: number }[],
	) => {
		if (!models) throw new Error("3D models aren't available here.");
		const last = start + Math.round(seconds * fps);
		const wrong = cues.find(({ frame }) => frame < start || frame > last);
		if (wrong) {
			throw new Error(
				`Frame ${wrong.frame} isn't in the animation. It goes from ${start} to ${last}.`,
			);
		}
		const ids = new Set(cues.map(({ sound }) => sound));
		for (const id of ids) await sounds.get(project, id);
		await models.models.change(project, model, (next) => {
			next.cues = [
				...next.cues.filter((cue) => cue.clip !== clip || !ids.has(cue.sound)),
				...cues.map(
					({ sound, frame, volume = 1, rate = 1 }): SoundCue => ({
						id: randomUUID(),
						sound,
						clip,
						at: Math.round(((frame - start) / fps) * 1000) / 1000,
						volume,
						rate,
					}),
				),
			];
		});
	};
	/** Sounds whose recordings are on this PC, the way they're heard. */
	const heardIn = async (ids: string[]) =>
		Promise.all(
			ids.map(async (id) => {
				const sound = await sounds.get(project, id);
				const variant = soundHeard(sound);
				if (!variant) throw new Error(`“${sound.title}” has no recording yet.`);
				return {
					id,
					title: sound.title,
					kind: sound.kind,
					path: sounds.file(project, id, variant),
					facts: { ...variant, endsLoud: false, clips: false },
				};
			}),
		);

	return [
		defineTool({
			name: "sound_create",
			rare: "has GPT-6.3 Astra do everything for sounds: make variants, listen, repair them and put them on an animation",
			description:
				"Hands a whole sound job to GPT-6.3 Astra, which hears sounds and sees the animation. It plans the sounds, makes variants, listens, makes again what isn't right, puts each on its frame, and shows them to the user. Best for the sounds of an animation, for several sounds that belong together, and whenever quality matters. It takes 1 to 8 minutes and doesn't hold you up: go on with something else or end your turn, and you get a message. For one simple sound, sound_generate is quicker. Load the skill “sounds” first.",
			input: {
				title: line(60).describe(
					"What it's about, in the language of the app, such as “Sounds of the hammer attack”.",
				),
				brief: line(8000).describe(
					"Like a brief for a Delegate that knows nothing of your conversation: what the game is and how it looks, which events need a sound, how each should feel, what it's made of, how many variants, what the user said they like, and what it must not be. In English.",
				),
				...animated,
				model: animated.model.optional(),
				animation: animated.animation
					.optional()
					.describe("With `model`: the animation the sounds are for."),
				fit_to: z
					.array(soundId)
					.max(4)
					.optional()
					.describe("Sounds of the game that the new ones should go with."),
				show: z
					.boolean()
					.optional()
					.describe(
						"Whether the user gets them right away to choose from. True if left out.",
					),
			},
			run: async ({
				title,
				brief,
				model,
				variant,
				animation,
				fit_to: fit = [],
				show: isShown = true,
			}) => {
				if (Boolean(model) !== Boolean(animation)) {
					throw new Error(
						"`model` and `animation` belong together: give both or none.",
					);
				}
				const heard = await heardIn(fit);
				const watched =
					model && animation
						? await watch({ model, variant, animation })
						: null;
				host.later(title, async (signal, onDoing) => {
					const done = await room.design({
						folder: project.path,
						brief,
						watched,
						heard,
						makers: host.makers(),
						maySpend,
						onDoing,
						signal,
					});
					signal.throwIfAborted();
					const ids: string[] = [];
					for (const one of done.sounds) {
						const id = await sounds.start(project, {
							title: one.title,
							about: one.about,
							kind: one.kind,
							threadId: host.threadId,
						});
						const favorite = done.find(one.favorite);
						for (const { take, ...about } of one.variants) {
							const found = done.find(take);
							await keep(id, found, {
								...about,
								loops: one.kind === "ambience",
								isPick: found === favorite,
							});
						}
						ids.push(id);
					}
					if (watched) {
						await place(
							watched,
							done.sounds.flatMap(({ cues = [] }, index) =>
								cues.map((cue) => ({
									...cue,
									sound: ids[index] ?? "",
									frame: Math.min(
										watched.start + Math.round(watched.seconds * watched.fps),
										Math.max(watched.start, cue.frame),
									),
								})),
							),
						);
					}
					if (isShown) {
						await show(ids);
						await host.present(ids, title);
					}
					const all = await Promise.all(
						ids.map(async (id) =>
							describeSound(id, await sounds.get(project, id)),
						),
					);
					return [
						`The sounds for “${title}” are done.`,
						all.join("\n"),
						watched &&
							`They're on “${watched.clip}” of the model \`${watched.model}\`, where the user hears them with the animation.`,
						`Astra says: ${done.report}`,
						isShown
							? host.isAlone()
								? AWAY
								: END
							: "The user hasn't heard them yet. sound_show lets them choose.",
					]
						.filter(Boolean)
						.join("\n\n");
				});
				return "Astra is at it. It takes 1 to 8 minutes, and you get a message when it's done. Go on with something else, or end your turn. Don't wait for it or ask how far it is.";
			},
		}),
		defineTool({
			name: "sound_generate",
			rare: "makes a sound effect or an ambience from a description, in up to 4 variants",
			description:
				"Makes one sound effect or ambience, in up to 4 variants, and puts it on the user's Sounds page. The settings say what makes it: Codex on the user's plan, or ElevenLabs with their credits. Takes about a minute. Load the skill “sounds” before the first one: it says how to describe a sound.",
			input: {
				...aboutSound,
				description: line(2000).describe(
					"What one hears, in English: the source, material, force, distance and how it ends.",
				),
				kind: z.enum(["effect", "ambience"]).optional(),
				seconds: z
					.number()
					.min(0.5)
					.max(60)
					.optional()
					.describe("ElevenLabs makes at most 30."),
				loops: z
					.boolean()
					.optional()
					.describe("It repeats without a seam, such as rain or an engine."),
				closeness: z
					.number()
					.min(0)
					.max(1)
					.optional()
					.describe(
						"Only ElevenLabs: how closely it follows the description. 0.3 if left out, and more makes the variants alike.",
					),
				count: z.number().int().min(1).max(4).optional(),
				by,
			},
			run: async ({
				description,
				kind = "effect",
				seconds,
				loops = kind === "ambience",
				closeness,
				count = 1,
				by: wanted = host.makers().effect,
				...about
			}) => {
				if (wanted === "elevenlabs" && (seconds ?? 0) > 30) {
					throw new Error(
						"ElevenLabs makes at most 30 seconds. Let a shorter one loop.",
					);
				}
				return make(
					{
						by: wanted,
						kind,
						text: description,
						seconds,
						loops,
						influence: closeness,
						count,
					},
					about,
				);
			},
		}),
		defineTool({
			name: "sound_music",
			rare: "makes music for the game: a theme, a loop, a jingle, with ElevenLabs also with singing",
			description:
				"Makes music and puts it on the user's Sounds page. The settings say what makes it: Codex on the user's plan, instrumental and up to 180 seconds, or ElevenLabs with their credits, up to 5 minutes and also with singing. Load the skill “sounds” first.",
			input: {
				...aboutSound,
				description: line(4000).describe(
					"In English: genre, mood, instruments, tempo in BPM, key and era, and what it's for. No artists, songs or games.",
				),
				seconds: z.number().min(3).max(300).optional(),
				parts: z
					.array(
						z.object({
							name: line(60).describe("Such as Intro or Chorus."),
							seconds: z.number().min(3).max(120),
							styles: z
								.array(line(100))
								.min(1)
								.max(12)
								.describe("What this part sounds like."),
							without: z.array(line(100)).max(12).optional(),
							lyrics: z.string().max(3000).optional(),
						}),
					)
					.max(12)
					.optional()
					.describe("For music that changes. Their lengths add up to it."),
				singing: z.boolean().optional().describe("Only ElevenLabs."),
				loops: z.boolean().optional(),
				count: z.number().int().min(1).max(3).optional(),
				by,
			},
			run: async ({
				description,
				seconds,
				parts,
				singing = false,
				loops = false,
				count = 1,
				by: wanted = host.makers().music,
				...about
			}) => {
				const length =
					parts?.reduce((sum, part) => sum + part.seconds, 0) ?? seconds;
				if (wanted === "codex" && (length ?? 0) > 180) {
					throw new Error(
						"Codex makes at most 180 seconds. Make it shorter and let it loop.",
					);
				}
				return make(
					{
						by: wanted,
						kind: "music",
						text: loops
							? `${description}\nIt loops seamlessly: no intro, no ending, no fade.`
							: description,
						seconds: length,
						parts,
						hasVocals: singing,
						loops,
						count,
					},
					about,
				);
			},
		}),
		defineTool({
			name: "sound_review",
			rare: "has GPT-6.3 Astra listen to sounds and answer your question about them, also together with an animation",
			description:
				"You can't hear, but GPT-6.3 Astra can. It listens to Sounds or audio files and answers your question: which one fits best, what's wrong with it, whether it's in time with an animation. Ask something concrete and say what the sound is for. Takes half a minute to two.",
			input: {
				question: line(3000),
				sounds: z
					.array(
						z.object({
							sound: soundId,
							variant: line(61)
								.optional()
								.describe("Left out: all of its variants."),
						}),
					)
					.max(MOST_AT_ONCE)
					.optional(),
				files: z
					.array(line(1000))
					.max(MOST_AT_ONCE)
					.optional()
					.describe("Audio files on this PC."),
				...animated,
				model: animated.model.optional(),
				animation: animated.animation.optional(),
			},
			run: async ({
				question,
				sounds: wanted = [],
				files = [],
				model,
				variant,
				animation,
			}) => {
				const own = await Promise.all(
					wanted.map(async ({ sound: id, variant }) => {
						const sound = await sounds.get(project, id);
						const all = sound.variants.filter(
							(one) => !variant || one.id === variant,
						);
						if (all.length === 0) {
							throw new Error(
								`“${sound.title}” has no variant “${variant}”. It has: ${sound.variants.map((one) => one.id).join(", ") || "none"}.`,
							);
						}
						return all.map((one) => ({
							name: `${id}, variant ${one.id}`,
							path: sounds.file(project, id, one),
							facts: { ...one, endsLoud: false, clips: false },
						}));
					}),
				);
				const others = await Promise.all(
					files.map(async (file) => ({
						name: file,
						path: resolve(project.path, file),
						facts: (await room.fromFile(project, file)).facts,
					})),
				);
				const all = [...own.flat(), ...others];
				if (all.length === 0) throw new Error("Say which sounds.");
				if (all.length > MOST_AT_ONCE) {
					throw new Error(
						`These are ${all.length}, and Astra listens to at most ${MOST_AT_ONCE} at once.`,
					);
				}
				return room.review({
					folder: project.path,
					question,
					sounds: all,
					watched:
						model && animation
							? await watch({ model, variant, animation })
							: null,
					signal: new AbortController().signal,
				});
			},
		}),
		defineTool({
			name: "sound_sync",
			rare: "puts sounds on the frames of a 3D model's animation, by hand or by GPT-6.3 Astra",
			description:
				"Puts Sounds on an animation, so the user hears them with it on the 3D page, and the game plays them there. Say the frames in `places` when you know them. Without them, GPT-6.3 Astra looks at the animation, listens to the sounds and decides, in about a minute. Give the frame of the event itself: the app measured where the hit is inside of each recording, and starts it early enough. What these Sounds had on this animation before is replaced.",
			input: {
				...animated,
				places: z
					.array(
						z.object({
							sound: soundId,
							frame: z
								.number()
								.describe("Counted as in Blender, or from 0 for a script."),
							volume: z.number().min(0).max(2).optional(),
							rate: z.number().min(0.5).max(2).optional(),
						}),
					)
					.min(1)
					.max(80)
					.optional(),
				sounds: z
					.array(soundId)
					.max(MOST_AT_ONCE)
					.optional()
					.describe("For Astra, instead of `places`."),
				wish: z
					.string()
					.max(2000)
					.optional()
					.describe("What Astra should know, such as what each is for."),
				remove: z
					.array(soundId)
					.optional()
					.describe("Sounds to take off this animation."),
			},
			run: async ({
				model,
				variant,
				animation,
				places,
				sounds: ids = [],
				wish = "",
				remove = [],
			}) => {
				if (!places && ids.length === 0 && remove.length === 0) {
					throw new Error("Give `places`, or `sounds` for Astra to place.");
				}
				if (!models) throw new Error("3D models aren't available here.");
				const watched = await watch({ model, variant, animation });
				let report = "";
				let cues = places;
				if (!cues && ids.length > 0) {
					const done = await room.place({
						folder: project.path,
						wish,
						sounds: await heardIn(ids),
						watched,
						signal: new AbortController().signal,
					});
					cues = done.places;
					report = done.report;
				}
				if (cues) await place(watched, cues);
				if (remove.length > 0) {
					await models.models.change(project, model, (next) => {
						next.cues = next.cues.filter(
							(cue) => cue.clip !== watched.clip || !remove.includes(cue.sound),
						);
					});
				}
				const { cues: now } = await models.models.get(project, model);
				const mine = now
					.filter(({ clip }) => clip === watched.clip)
					.sort((a, b) => a.at - b.at);
				return [
					mine.length > 0
						? `On “${watched.clip}” now:\n${mine
								.map(
									({ sound, at, volume, rate }) =>
										`- frame ${watched.start + Math.round(at * watched.fps)}: \`${sound}\`${volume === 1 ? "" : `, volume ${volume}`}${rate === 1 ? "" : `, rate ${rate}`}`,
								)
								.join("\n")}`
						: `“${watched.clip}” has no sounds now.`,
					report && `Astra says: ${report}`,
				]
					.filter(Boolean)
					.join("\n\n");
			},
		}),
		defineTool({
			name: "sound_show",
			rare: "lets the user hear sounds in the conversation and choose the best variant",
			description:
				"Puts Sounds into the conversation, where the user plays each variant and chooses, or says what's wrong. It doesn't wait: end your turn afterwards, and their answer comes as a message. Put everything they should decide now into one call. Audio files you made or have from elsewhere work too: they become variants of a new Sound. Sounds of an animation are also heard with it on the 3D page.",
			input: {
				ask: line(300).describe(
					"What the user should listen for, in their language.",
				),
				sounds: z.array(soundId).max(12).optional(),
				files: z
					.array(
						z.object({
							path: line(1000),
							title: line(40).describe("What sets this variant apart."),
						}),
					)
					.max(6)
					.optional(),
				title: line(60).optional().describe("Of the new Sound, for `files`."),
				kind: z.enum(soundKinds).optional().describe("For `files`."),
			},
			run: async ({
				sounds: ids = [],
				files = [],
				title,
				kind = "effect" as SoundKind,
			}) => {
				const all = [...ids];
				if (files.length > 0) {
					if (!title) throw new Error("Give the new Sound a `title`.");
					const read = await Promise.all(
						files.map(async (file) => ({
							...file,
							...(await room.fromFile(project, file.path)),
						})),
					);
					const id = await sounds.start(project, {
						title,
						about: "",
						kind,
						threadId: host.threadId,
					});
					for (const one of read) {
						await keep(
							id,
							{ ...one, by: "file", prompt: "" },
							{ title: one.title, loops: kind === "ambience" },
						);
					}
					all.push(id);
				}
				if (all.length === 0) throw new Error("Say which Sounds to show.");
				await show(all);
				if (host.rootId !== host.threadId) await host.present(all, "Sounds");
				return `${host.isAlone() ? AWAY : END}\n\n${shownSounds([...new Set(all)])}`;
			},
		}),
		defineTool({
			name: "sound_list",
			rare: "shows the Sounds of this Project, what the user chose, and what's left on their ElevenLabs account",
			description:
				"Shows the Project's Sounds with their variants, measurements, what the user chose, which 3D models use them and which are in the game, and what makes new ones. Look here before you make one, so yours fits to what's there.",
			input: {},
			run: async () => {
				const [all, known] = await Promise.all([
					sounds.all(project),
					models?.models.all(project) ?? [],
				]);
				const { effect, music } = host.makers();
				const names = {
					codex: "Codex, on the user's plan",
					elevenlabs: "ElevenLabs, with the user's credits",
				};
				const left = creditsLeft(await room.refreshKey());
				return [
					all.length > 0
						? all
								.map(({ id, sound }) => {
									const used = known.flatMap(({ id: own, model }) =>
										model.cues.some((cue) => cue.sound === id) ? [own] : [],
									);
									return `${describeSound(id, sound)}${used.length > 0 ? `\n  Used by the models ${used.join(", ")}.` : ""}`;
								})
								.join("\n")
						: "There are no Sounds yet.",
					`Effects are made by ${names[effect]}. Music is made by ${names[music]}.${left === null ? "" : ` ${left.toLocaleString("en-US")} ElevenLabs credits are left.`}`,
				].join("\n\n");
			},
		}),
		defineTool({
			name: "sound_publish",
			rare: "puts the chosen sounds into the game: uploads them to Roblox, and gives them to the animations that use them",
			description:
				"Uploads Sounds to Roblox, only the variant the user chose of each, and gives back their ids. For Sounds on animations of 3D models that are in the game, it also writes the file that makes the model's player play them on their frames. Other sounds, such as clicks and music, you put into the game's code yourself, with the volume it says. What's uploaded stays on Roblox for good, and Roblox only takes so many each month, so never upload tries. It says no to a Sound the user hasn't chosen.",
			input: {
				sounds: z.array(soundId).min(1).max(40),
				group: z
					.number()
					.int()
					.optional()
					.describe("The id of the Roblox group that owns the game."),
			},
			run: async ({ sounds: ids, group }) => {
				const { upload } = host;
				if (!upload) throw new Error("Roblox isn't available here.");
				const wanted = await Promise.all(
					[...new Set(ids)].map(async (id) => {
						const sound = await sounds.get(project, id);
						const variant = sound.variants.find(
							(one) => one.id === sound.chosen,
						);
						if (!variant) {
							throw new Error(
								`The user hasn't chosen a variant of “${sound.title}” yet. Let them hear it with sound_show. Nothing was uploaded.`,
							);
						}
						return { id, sound, variant };
					}),
				);
				const lines: string[] = [];
				for (const { id, sound, variant } of wanted) {
					if (!variant.asset) {
						const file = sounds.file(project, id, variant);
						const data = new Uint8Array(await readFile(file));
						const fit = toFit(data);
						const asset = await (fit === data
							? upload(sound.title, file, group)
							: room.asFile(fit, "wav", (path) =>
									upload(sound.title, path, group),
								)
						).catch((error: Error) => error);
						if (asset instanceof Error) {
							lines.push(`- ${sound.title}: FAILED, ${asset.message}`);
							continue;
						}
						await sounds.change(project, id, (next) => {
							const own = next.variants.find((one) => one.id === variant.id);
							if (own) own.asset = asset;
						});
					}
					const now = await sounds.get(project, id);
					const own = now.variants.find((one) => one.id === variant.id);
					lines.push(
						`- ${sound.title}: rbxassetid://${own?.asset}, ${variant.seconds} s${variant.loops ? ", loops" : ""}, volume ${soundVolume(own ?? variant, sound.kind)} sounds as in the app`,
					);
				}
				const notes = models ? await playedBy(project, room, models, ids) : [];
				return [
					lines.join("\n"),
					...notes,
					"Roblox checks new sounds first, so they can stay silent for some minutes. Play them with AudioPlayer, AudioDeviceOutput or AudioEmitter and Wire, not with Sound.",
				].join("\n\n");
			},
		}),
	];
}

const soundVolume = (variant: SavedSoundVariant, kind: SoundKind) =>
	Math.round(soundGain(variant, kind) * 100) / 100;

/** Writes the sounds of every model in the game that uses one of these. */
export async function playedBy(
	project: Project,
	room: SoundRoom,
	models: ModelRoom,
	/** Left out, only the model named by `only` counts. */
	ids: string[] | null,
	only?: string,
): Promise<string[]> {
	const [all, known] = await Promise.all([
		room.sounds.all(project),
		models.models.all(project),
	]);
	const byId = new Map(all.map(({ id, sound }) => [id, sound]));
	const notes: string[] = [];
	for (const { id, model } of known) {
		if (only && id !== only) continue;
		if (ids && !model.cues.some(({ sound }) => ids.includes(sound))) continue;
		if (!model.scripts) {
			if (model.cues.length > 0) {
				notes.push(
					`The model \`${id}\` isn't in the game yet. Its sounds come along with model_publish.`,
				);
			}
			continue;
		}
		const { text, missing } = soundsFile(model.cues, byId);
		const name = toModuleName(model.title);
		const todo = await writeSounds(
			resolve(project.path, model.scripts),
			name,
			text,
		);
		if (text) {
			notes.push(
				`${model.scripts}/${name}Sounds.luau makes “${model.title}” play its sounds on their frames.`,
			);
		}
		if (missing.length > 0) {
			notes.push(
				`Not on Roblox yet, so silent in the game on “${model.title}”: ${missing.join(", ")}. sound_publish uploads them.`,
			);
		}
		if (todo) notes.push(todo);
	}
	return notes;
}
