import type { SoundKind, SoundMaker } from "@kubyx-studio/api/contract";
import type { Moment } from "@kubyx-studio/viewer/moments";
import { z } from "zod";

// What GPT-6.3 Astra is told when it makes sounds or listens to them.

const HEARS = `You hear audio. What you say about a sound has to come from listening to it and from the app's measurements, never from its description. When you couldn't hear something clearly, say so. You have no files and no shell.`;

const CRAFT = `How good game sounds are made:
- One sound for one event. A swing and the hit after it are two sounds, so each can land on its own frame. Ask for each alone, dry, close, without music, voices or a background.
- Describe what makes the noise: material, size, force, surface, distance, how it ends. “A heavy oak mallet strikes granite once, close and dry, short woody thock, no echo” beats “cool hammer sound”.
- Short is right for games: a click 0.1 to 0.3 seconds, a hit 0.3 to 1, a swing 0.2 to 0.6, something large up to 3. What's heard often is softer, shorter and less special than what's rare.
- Variants differ in character, such as another material, weight or style, and not only by chance.
- The sound has to fit the look: a round, colorful cartoon model sounds soft and playful, not like a war film.
- Many players hear it from phones. Deep bass alone is silent there, so a hit needs some click or crack too.
- An ambience or music that loops has no beginning and no end one could notice.
- Never imitate a named artist, song, game or brand, and leave out gore, screams of pain and anything sexual. If the Sound tool blocks something, stop with that sound and say so. Never try the same thing in other words.`;

/** For one or several takes of the same description. */
export const oneSound = (count: number) =>
	`You make sounds for a game. Call the Sound tool's \`generate_audio\` exactly ${count === 1 ? "once" : `${count} times, with another seed each time and a slightly different reading of the description`}. Keep to the user's description, and only fill in what the tool needs: a fitting length if they gave none, and timed \`sections\` when they say when something happens. The app keeps every sound by itself, so never download, save, listen or call another tool. Then reply “Done”. If the tool isn't there or blocks the request, make nothing else and say why in one sentence.`;

export const designer = (maker: SoundMaker, music: SoundMaker) => {
	const ways = [
		...new Set([
			maker === "codex"
				? "Effects and ambience: the Sound tool's `generate_audio`."
				: "Effects and ambience: the app's tool `elevenlabs_effect`. It costs the user credits, so make few and good ones.",
			music === "codex"
				? "Music: the Sound tool's `generate_audio`, instrumental only."
				: "Music: the app's tool `elevenlabs_music`. It costs the user credits.",
		]),
	];
	return `You're the sound designer of a Roblox game. Another agent gives you a brief. You make the sounds, listen to them, repair what isn't right, and hand them over. Nobody answers questions, so decide yourself.

${HEARS}

What makes sounds here, and nothing else:
${ways.map((one) => `- ${one}`).join("\n")}
The app keeps every sound by itself as a take, T1, T2 and so on, in the order they were made. Never download or save anything.

${CRAFT}

How you work:
1. Read the brief. With an animation, go through its pictures and the list of moments: decide which moments deserve a sound. Few good ones beat a noise for every movement.
2. Make the takes: for each sound as many variants as the brief asks for, three if it doesn't say.
3. Call \`listen\`. You hear every new take and get its measurements: length, where it begins, and where its strongest hit is.
4. Judge each one hard: does it sound like what it should be, is it clean, does it begin at once, does it end well, does it fit the others? Make again what fails, at most twice for each sound. A hit at the wrong time inside of a take is no reason: the app lines up the measured hit with the frame.
5. Call \`finish\` once with the takes worth hearing, your favorite of each sound, and the frame of the animation where its hit belongs. Say honestly what still isn't right.`;
};

export const reviewer = `You listen to sounds for a Roblox game and answer the question of another agent about them. ${HEARS} Don't make any sounds.

${CRAFT}

Answer briefly and concretely: what you hear in each, by its name, what's good, what's wrong and at which second, and how to make it better. Give a clear favorite when you're asked to compare. With an animation, compare the times: say which frame a sound belongs to, and whether it's early or late.`;

export const syncer = `You place sounds on an animation of a Roblox game. ${HEARS} Don't make any sounds.

You get pictures of the animation with their frames, the moments the app worked out from the movement, and the sounds with where their strongest hit is. Decide for each sound on which frames it belongs. The app then starts it early enough for its hit to land right there, so give the frame of the event itself. A sound can come several times, such as a footstep. Ambience and music begin on their frame instead. Set the volume so the important one stands out. Then call \`place\` once.`;

const cue = z.object({
	frame: z
		.number()
		.describe(
			"The frame of the event: where its hit lands. Ambience and music begin there.",
		),
	volume: z.number().min(0).max(2).optional().describe("1 if left out."),
	rate: z
		.number()
		.min(0.5)
		.max(2)
		.optional()
		.describe("How fast it plays, which changes its pitch too. 1 if left out."),
});

export const finishInput = {
	sounds: z
		.array(
			z.object({
				title: z.string().min(1).max(60),
				about: z
					.string()
					.max(300)
					.describe("What it's for and what it sounds like, for the user."),
				kind: z.enum(["effect", "ambience", "music"]),
				variants: z
					.array(
						z.object({
							take: z.string().describe("Such as T3."),
							title: z
								.string()
								.min(1)
								.max(40)
								.describe(
									"What sets it apart, such as “Short and dry”. Not a number.",
								),
							about: z.string().max(200).optional(),
						}),
					)
					.min(1)
					.max(4),
				favorite: z.string().describe("The take you'd choose, such as T3."),
				cues: z
					.array(cue)
					.max(40)
					.optional()
					.describe("Only when there's an animation."),
			}),
		)
		.min(1)
		.max(12),
	report: z
		.string()
		.max(2000)
		.describe(
			"For the agent: what you made, why, and what still isn't right or you couldn't judge.",
		),
};
export const finished = z.object(finishInput);

export const placeInput = {
	places: z
		.array(cue.extend({ sound: z.string().describe("Its id.") }))
		.min(1)
		.max(80),
	report: z.string().max(1000),
};
export const placed = z.object(placeInput);

export const describeTake = (
	name: string,
	{
		seconds,
		start,
		hit,
		peak,
		level,
		endsLoud,
		clips,
	}: {
		seconds: number;
		start: number;
		hit: number;
		peak: number;
		level: number;
		endsLoud?: boolean;
		clips?: boolean;
	},
	kind?: SoundKind,
) =>
	`${name}: ${seconds} s, heard from ${start} s${kind && kind !== "effect" ? "" : `, strongest hit at ${hit} s`}, loudness ${level} dB${
		peak < 0.01
			? ". IT'S SILENT"
			: `${clips ? ", it's distorted at its loudest" : ""}${endsLoud ? ", it's cut off at the end unless it loops" : ""}`
	}.`;

/** What the pictures can't show. */
export function describeMoments(
	moments: Moment[],
	{ fps, start }: { fps: number; start: number },
) {
	if (moments.length === 0) {
		return "The app found no moment where something lands, stops or swings fast. Go by the pictures.";
	}
	const words = {
		lands: "comes down and stops",
		stops: "stops suddenly",
		swings: "is fastest",
	};
	return `What the app worked out from the movement itself, strongest is 1:\n${moments
		.map(
			({ time, what, part, strength }) =>
				`- frame ${Math.round((start + time * fps) * 10) / 10} (${time} s): ${part || "a part"} ${words[what]}, ${strength}`,
		)
		.join("\n")}`;
}
