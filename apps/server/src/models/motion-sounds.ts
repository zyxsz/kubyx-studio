import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	type SoundCue,
	soundGain,
	soundHeard,
	soundLead,
} from "@kubyx-studio/api/contract";
import { quote } from "../roblox/luau";
import { replaceFile } from "../shared/replace";
import type { SavedSound } from "../sounds/sounds";
import { HEADER, PLAYER } from "./motion";
import player from "./player.luau" with { type: "text" };

// The Sounds of a model's movements, in a file beside them. So a sound can change without taking the model apart again.

/** The player as the app wrote it before it knew sounds. Nobody touched such a file, so the new one takes its place. */
const OLDER = new Set(["4455e40ad9fbaccf904580bdf0ce662a46cb8005"]);

const hash = (text: string) =>
	createHash("sha1").update(text.replaceAll("\r\n", "\n")).digest("hex");

const round = (value: number) => Math.round(value * 1000) / 1000;

export function soundsFile(cues: SoundCue[], sounds: Map<string, SavedSound>) {
	const missing = new Set<string>();
	const clips = Map.groupBy(
		cues.flatMap((cue) => {
			const sound = sounds.get(cue.sound);
			const variant = sound && soundHeard(sound);
			if (!sound || !variant) return [];
			if (!variant.asset) {
				missing.add(cue.sound);
				return [];
			}
			return [{ cue, sound, variant, asset: variant.asset }];
		}),
		({ cue }) => cue.clip,
	);
	const lines = [...clips].flatMap(([clip, all]) => [
		`\t[${quote(clip)}] = {`,
		...all
			.sort((a, b) => a.cue.at - b.cue.at)
			.map(
				({ cue, sound, variant, asset }) =>
					`\t\t{ at = ${round(cue.at)}, lead = ${round(soundLead(cue, variant, sound.kind))}, id = ${quote(`rbxassetid://${asset}`)}, volume = ${round(cue.volume * soundGain(variant, sound.kind))}, rate = ${round(cue.rate)}, loops = ${variant.loops} }, -- ${sound.title.replace(/[\r\n]/g, " ")}`,
			),
		"\t},",
	]);
	return {
		text:
			lines.length > 0
				? ["--!strict", HEADER, "return {", ...lines, "}", ""].join("\n")
				: null,
		missing: [...missing],
	};
}

/** Puts them beside the movements. Says what the agent has to do itself, or null. */
export async function writeSounds(
	folder: string,
	motion: string,
	text: string | null,
): Promise<string | null> {
	const path = join(folder, `${motion}Sounds.luau`);
	const before = await readFile(path, "utf8").catch(() => null);
	if (before !== null && !before.includes(HEADER)) {
		throw new Error(
			`${path} is there already, and the app didn't write it. Give it another name.`,
		);
	}
	if (text === null) {
		await rm(path, { force: true });
		return null;
	}
	const write = async (to: string, what: string) => {
		await writeFile(`${to}.tmp`, what);
		await replaceFile(`${to}.tmp`, to);
	};
	await write(path, text);
	const own = join(folder, `${PLAYER}.luau`);
	const now = existsSync(own) ? await readFile(own, "utf8") : null;
	if (now === null || OLDER.has(hash(now))) {
		await write(own, player.replaceAll("\r\n", "\n"));
		return null;
	}
	return now.includes("Sounds")
		? null
		: `${PLAYER}.luau in that folder was changed for this game and doesn't know sounds yet. Add it: ${motion}Sounds.luau says for each movement when which sound plays. \`at\` is when its hit lands, and it starts \`lead\` seconds earlier.`;
}
