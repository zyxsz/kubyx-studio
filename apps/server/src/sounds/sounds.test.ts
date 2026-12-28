import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Project, SoundCue } from "@kubyx-studio/api/contract";
import { soundBegins, soundHeard, soundLead } from "@kubyx-studio/api/contract";
import type { SoundTalk } from "../agents/agent";
import { toAppAction, withAppResult } from "../agents/app-tools";
import type { ModelRoom } from "../models/room";
import type { Store } from "../store";
import { toWav } from "./measure";
import { SoundRoom } from "./room";
import { type SoundHost, soundTools } from "./tools";

/** A hit at this second. */
const hit = (at: number, seconds = 1) =>
	toWav(
		[
			Float32Array.from({ length: seconds * 8000 }, (_, index) => {
				const time = index / 8000;
				return time < at
					? 0
					: Math.sin(time * 2400) * 0.7 * Math.exp(-(time - at) * 14);
			}),
		],
		8000,
	);

let folder: string;
let project: Project;
let room: SoundRoom;
/** What the model that hears does with what it's given. */
let astra: (talk: SoundTalk) => Promise<string>;
let cues: SoundCue[];
let ended: Promise<string>;
let shown: string[][];
let uploads: string[];

beforeEach(async () => {
	folder = mkdtempSync(join(tmpdir(), "kubyx-sounds-"));
	project = { id: "p", name: "Game", path: join(folder, "game"), openedAt: 1 };
	await mkdir(project.path);
	cues = [];
	shown = [];
	uploads = [];
	room = await SoundRoom.open(
		{
			changed: () => {},
			projects: () => [project],
			dataFolder: folder,
			address: "http://127.0.0.1:1",
		},
		{ value: async () => undefined } as unknown as Store,
		{ talkAboutSounds: (talk) => astra(talk) },
	);
});
afterEach(async () => {
	await room.close();
	await rm(folder, { recursive: true, force: true }).catch(() => {});
});

const clip = {
	name: "Panda_Attack",
	title: "Attack",
	about: "",
	loops: false,
	fps: 30,
	start: 1,
	seconds: 2,
};
const known = () => ({
	title: "Panda",
	about: "",
	kind: "entity",
	chosen: null,
	variants: [{ id: "a", clips: [clip] }],
	scripts: "src/shared",
	cues,
});
const models = {
	models: {
		get: async () => known(),
		all: async () => [{ id: "panda", model: known() }],
		change: async (
			_: Project,
			__: string,
			change: (model: { cues: SoundCue[] }) => void,
		) => {
			const next = { cues };
			change(next);
			cues = next.cues;
		},
	},
	moments: async () => [
		{ time: 0.8, what: "lands", part: "Hammer", strength: 1 },
	],
	look: async (_: Project, __: string, shots: unknown[]) =>
		shots.map(() => ({ mediaType: "image/webp", data: "" })),
} as unknown as ModelRoom;

async function use(name: string, input: Record<string, unknown>) {
	const host: SoundHost = {
		room,
		models,
		project,
		threadId: "t",
		rootId: "t",
		makers: () => ({ effect: "codex", music: "codex" }),
		ask: async () => {},
		isAlone: () => false,
		present: async (ids) => void shown.push(ids),
		later: (_, run) => {
			ended = run(new AbortController().signal, () => {});
		},
		upload: async (name) => {
			uploads.push(name);
			return String(1000 + uploads.length);
		},
	};
	const tool = soundTools(host).find((one) => one.name === name);
	if (!tool) throw new Error(name);
	const result = await tool.run(input);
	return typeof result === "string" ? result : result.text;
}

test("a generated sound is measured, kept, chosen and only then uploaded", async () => {
	astra = async ({ onSound, parts, instructions }) => {
		expect(instructions).toContain("2 times");
		expect(JSON.stringify(parts)).toContain("oak on granite");
		await onSound?.(hit(0.3), "{}");
		await onSound?.(hit(0.1), "{}");
		return "Done";
	};
	const said = await use("sound_generate", {
		title: "Hammer hit",
		description: "oak on granite",
		count: 2,
		names: ["Heavy", "Dry"],
	});
	expect(said).toContain("strongest hit at 0.3");
	expect(said).toEndWith("[Sounds: hammer-hit]");
	const { variants } = await room.sounds.get(project, "hammer-hit");
	expect(variants.map(({ id, file }) => [id, file])).toEqual([
		["heavy", "heavy.wav"],
		["dry", "dry.wav"],
	]);
	expect(
		existsSync(join(project.path, ".kubyx-studio/sounds/hammer-hit/dry.wav")),
	).toBe(true);
	// More of the same Sound, with a name that's taken.
	astra = async ({ onSound }) => {
		await onSound?.(hit(0.2), "{}");
		return "";
	};
	await use("sound_generate", {
		title: "Hammer hit",
		description: "softer",
		add_to: "hammer-hit",
		names: ["Dry"],
	});
	expect(
		(await room.sounds.get(project, "hammer-hit")).variants.at(-1)?.id,
	).toBe("dry-2");

	expect(
		await use("sound_show", { ask: "Which?", sounds: ["hammer-hit"] }),
	).toContain("End your turn now");
	const [summary] = (await room.all(project)).sounds;
	expect(summary?.ask).toMatchObject({ threadId: "t" });
	expect(use("sound_publish", { sounds: ["hammer-hit"] })).rejects.toThrow(
		"hasn't chosen",
	);
	await room.sounds.change(project, "hammer-hit", (sound) => {
		sound.chosen = "dry";
	});
	expect(await use("sound_publish", { sounds: ["hammer-hit"] })).toContain(
		"rbxassetid://1001",
	);
	// It's there already, so it doesn't count again.
	await use("sound_publish", { sounds: ["hammer-hit"] });
	expect(uploads).toEqual(["Hammer hit"]);
});

test("nothing is kept when no sound was made, and the reason is passed on", async () => {
	astra = async () => "The Sound tool blocked it.";
	expect(
		use("sound_generate", { title: "X", description: "x" }),
	).rejects.toThrow("The Sound tool blocked it.");
	expect(await room.sounds.all(project)).toEqual([]);
});

test("Astra makes, hears, repairs and places the sounds of an animation", async () => {
	astra = async ({ tools, onSound, parts }) => {
		const run = async (name: string, input: Record<string, unknown> = {}) => {
			const tool = tools.find((one) => one.name === name);
			if (!tool) throw new Error(name);
			return tool.run(input);
		};
		const text = parts
			.map((part) => (part.type === "text" ? part.text : ""))
			.join("\n");
		// Frame 1 is the first one, so 0.8 seconds are frame 25.
		expect(text).toContain("frame 25 (0.8 s): Hammer comes down and stops");
		expect(parts.filter(({ type }) => type === "picture")).toHaveLength(2);
		expect(run("listen")).rejects.toThrow("nothing new");
		await onSound?.(hit(0.3), '{"caption":{"description":"bamboo on earth"}}');
		await onSound?.(hit(0.12), "{}");
		const heard = await run("listen");
		expect(heard.text).toContain("T1: 1 s");
		expect(heard.text).toContain("bamboo on earth");
		expect(heard.sounds).toHaveLength(2);
		const sound = {
			title: "Hammer hit",
			about: "The main one",
			kind: "effect",
			variants: [
				{ take: "T1", title: "Hollow" },
				{ take: "T2", title: "Soft" },
			],
			cues: [{ frame: 25 }],
		};
		const finish = (favorite: string) =>
			run("finish", { sounds: [{ ...sound, favorite }], report: "Good." });
		expect(finish("T3")).rejects.toThrow("no take “T3”");
		await finish("T2");
		return "Done";
	};
	expect(
		await use("sound_create", {
			title: "Sounds of the attack",
			brief: "A panda with a hammer",
			model: "panda",
			animation: "attack",
		}),
	).toContain("Astra is at it");
	const said = await ended;
	expect(said).toContain("Astra says: Good.");
	expect(shown).toEqual([["hammer-hit"]]);
	expect(cues).toEqual([
		{
			id: expect.any(String),
			sound: "hammer-hit",
			clip: "Panda_Attack",
			at: 0.8,
			volume: 1,
			rate: 1,
		},
	]);
	// Whichever variant plays, its hit lands on that frame.
	const sound = await room.sounds.get(project, "hammer-hit");
	expect(soundHeard(sound)?.id).toBe("soft");
	for (const variant of sound.variants) {
		const begins = soundBegins(0.8, soundLead({ rate: 1 }, variant, "effect"));
		expect(begins + variant.hit).toBeCloseTo(0.8, 3);
	}

	// In the game, once the user chose.
	await room.sounds.change(project, "hammer-hit", (one) => {
		one.chosen = "hollow";
	});
	await mkdir(join(project.path, "src/shared"), { recursive: true });
	const published = await use("sound_publish", { sounds: ["hammer-hit"] });
	expect(published).toContain("PandaMotionSounds.luau");
	const file = readFileSync(
		join(project.path, "src/shared/PandaMotionSounds.luau"),
		"utf8",
	);
	expect(file).toContain('["Panda_Attack"]');
	expect(file).toMatch(/at = 0\.8, lead = 0\.3\d*, id = "rbxassetid:\/\/1001"/);
	// A player that somebody changed isn't overwritten.
	const player = join(project.path, "src/shared/ModelPlayer.luau");
	writeFileSync(player, "-- mine");
	expect(await use("sound_publish", { sounds: ["hammer-hit"] })).toContain(
		"was changed for this game",
	);
	expect(readFileSync(player, "utf8")).toBe("-- mine");
});

test("sounds go on the frames the agent says, and moving one replaces it", async () => {
	astra = async ({ onSound }) => {
		await onSound?.(hit(0.1), "{}");
		return "";
	};
	await use("sound_generate", { title: "Step", description: "step" });
	const place = (frames: number[]) =>
		use("sound_sync", {
			model: "panda",
			animation: "Panda_Attack",
			places: frames.map((frame) => ({ sound: "step", frame, volume: 0.5 })),
		});
	await place([10, 40]);
	expect(await place([12])).toContain("- frame 12: `step`, volume 0.5");
	expect(cues).toHaveLength(1);
	expect(place([99])).rejects.toThrow("It goes from 1 to 61");
	const none = await use("sound_sync", {
		model: "panda",
		animation: "Panda_Attack",
		remove: ["step"],
	});
	expect(none).toContain("has no sounds now");
});

test("a file from elsewhere can be shown, and steps know their Sounds", async () => {
	writeFileSync(join(project.path, "coin.wav"), hit(0.05));
	const said = await use("sound_show", {
		ask: "Which?",
		title: "Coin",
		files: [{ path: "coin.wav", title: "Bright" }],
	});
	const action = toAppAction("sound_show", { title: "Coin" });
	expect(action && withAppResult(action, said)).toMatchObject({
		type: "sound",
		tool: "show",
		about: "Coin",
		soundIds: ["coin"],
	});
	expect(
		use("sound_show", {
			ask: "?",
			title: "X",
			files: [{ path: "nothing.txt", title: "a" }],
		}),
	).rejects.toThrow("isn't a WAV");
});
