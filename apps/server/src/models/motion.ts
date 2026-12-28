import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Plan } from "@kubyx-studio/viewer/plan";
import { quote } from "../roblox/luau";
import { replaceFile } from "../shared/replace";
import player from "./player.luau" with { type: "text" };

// The movements of a published model, as Luau in the Project. Roblox only plays an animation asset after somebody published
// it by hand. These are numbers that a small script reads, so they work right away.

export const PLAYER = "ModelPlayer";
/** Studio takes scripts up to 200,000 characters. */
const MOST = 150_000;
export const HEADER =
	"-- Kubyx Studio writes this file each time the model goes into the game, so changes in here get lost.";

/** “Hero, the Brave” as “HeroTheBrave”. */
export const toModuleName = (title: string) => {
	const words =
		title
			.normalize("NFKD")
			.replace(/[\u0300-\u036f]/g, "")
			.match(/[A-Za-z0-9]+/g) ?? [];
	const name = words
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join("");
	return `${/^[A-Z]/.test(name) ? name : `Model${name}`}Motion`;
};

/** Every joint needs a name of its own, because movements find it by that. */
export function withOwnNames(plan: Plan): Plan {
	const taken = new Set(["Root"]);
	const joints = plan.joints.map((joint) => {
		let { name } = joint;
		for (let count = 2; taken.has(name); count++) {
			name = `${joint.name} ${count}`;
		}
		taken.add(name);
		return { ...joint, name };
	});
	return { ...plan, joints };
}

/** What a model plays when nobody says anything: its idle, or anything that goes on. */
export const firstClip = ({ clips }: Pick<Plan, "clips">) =>
	(
		clips.find(({ name, loops }) => loops && /idle/i.test(name)) ??
		clips.find(({ loops }) => loops)
	)?.name ?? null;

const STILL = "0 0 0 0 0 0 10000";

function clipText(
	{ loops, frames }: Plan["clips"][number],
	joints: Plan["joints"],
	speed: number | null,
): string {
	const tracks = joints.flatMap(({ name }, joint) => {
		const list = frames.map(({ poses }) => {
			const [, x = 0, y = 0, z = 0, a = 0, b = 0, c = 0, d = 1] =
				poses.find(([one]) => one === joint) ?? [];
			return [
				...[x, y, z].map((one) => Math.round(one * 1000)),
				...[a, b, c, d].map((one) => Math.round(one * 10_000)),
			]
				.map((one) => one || 0)
				.join(" ");
		});
		// A joint that never moves stays at rest by itself.
		return list.every((one) => one === STILL)
			? []
			: `\t\t[${quote(name)}] = "${list.join(" ")}",`;
	});
	return [
		"{",
		`\tseconds = ${frames.at(-1)?.time ?? 1},`,
		`\tloops = ${loops},`,
		...(speed ? [`\tspeed = ${speed},`] : []),
		"\ttracks = {",
		...tracks,
		"\t},",
		"}",
	].join("\n");
}

/** The files with a model's movements, by their path in the folder. A long one gets a file for each movement. */
export function motionFiles(
	name: string,
	plan: Plan,
	speeds: Record<string, number | null>,
): Record<string, string> {
	const texts = plan.clips.map((clip) => {
		let own = clip;
		let text = clipText(own, plan.joints, speeds[clip.name] ?? null);
		// Every second frame is still smooth, because the player goes from one to the next.
		while (text.length > MOST && own.frames.length > 8) {
			const last = own.frames.length - 1;
			const half = Math.ceil(last / 2);
			own = {
				...own,
				frames: Array.from(
					{ length: half + 1 },
					(_, index) => own.frames[Math.round((index / half) * last)] as never,
				),
			};
			text = clipText(own, plan.joints, speeds[clip.name] ?? null);
		}
		return { name: clip.name, text };
	});
	const whole = [
		"--!strict",
		HEADER,
		"return {",
		"\tclips = {",
		...texts.map(
			({ name, text }) =>
				`\t\t[${quote(name)}] = ${text.replaceAll("\n", "\n\t\t")},`,
		),
		"\t},",
		"}",
		"",
	].join("\n");
	if (whole.length <= MOST) return { [`${name}.luau`]: whole };
	return {
		[`${name}/init.luau`]: [
			"--!strict",
			HEADER,
			"return {",
			"\tclips = {",
			...texts.map(
				({ name }, index) =>
					`\t\t[${quote(name)}] = require(script.Clip${index + 1}),`,
			),
			"\t},",
			"}",
			"",
		].join("\n"),
		...Object.fromEntries(
			texts.map(({ text }, index) => [
				`${name}/Clip${index + 1}.luau`,
				`--!strict\n${HEADER}\nreturn ${text}\n`,
			]),
		),
	};
}

/** Puts them into the Project. Refuses to write over something it didn't write itself. */
export async function writeMotion(
	folder: string,
	name: string,
	files: Record<string, string>,
) {
	await checkMotion(folder, name);
	await mkdir(folder, { recursive: true });
	await rm(join(folder, `${name}.luau`), { force: true });
	await rm(join(folder, name), { recursive: true, force: true });
	const write = async (path: string, text: string) => {
		const target = join(folder, path);
		await mkdir(join(target, ".."), { recursive: true });
		await writeFile(`${target}.tmp`, text);
		await replaceFile(`${target}.tmp`, target);
	};
	for (const [path, text] of Object.entries(files)) await write(path, text);
	const isNew = !existsSync(join(folder, `${PLAYER}.luau`));
	if (isNew) await write(`${PLAYER}.luau`, player.replaceAll("\r\n", "\n"));
	return { isNew };
}

export async function checkMotion(folder: string, name: string) {
	for (const path of [`${name}.luau`, `${name}/init.luau`]) {
		const text = await readFile(join(folder, path), "utf8").catch(() => null);
		if (text !== null && !text.includes(HEADER)) {
			throw new Error(
				`${join(folder, path)} is there already, and the app didn't write it. Choose another folder in \`scripts\`.`,
			);
		}
	}
	if (
		existsSync(join(folder, name)) &&
		!existsSync(join(folder, name, "init.luau"))
	) {
		throw new Error(
			`There's a folder ${join(folder, name)} that the app didn't make. Choose another one in \`scripts\`.`,
		);
	}
}
