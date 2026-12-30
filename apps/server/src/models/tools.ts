import { readFile, rm } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import {
	type ModelComment,
	type ModelGroup,
	type ModelReview,
	type ModelWay,
	modelKinds,
	modelWays,
	type Project,
} from "@kubyx-studio/api/contract";
import type { Plan } from "@kubyx-studio/viewer/plan";
import type { LookShot } from "@kubyx-studio/viewer/shot";
import { z } from "zod";
import { type AgentTool, defineTool, type ToolResult } from "../agents/agent";
import { aboutBlender } from "./blender";
import { nameOf } from "./groups";
import type { SavedModel, SavedVariant } from "./models";
import { MODELS } from "./models";
import {
	checkMotion,
	firstClip,
	motionFiles,
	PLAYER,
	toModuleName,
	withOwnNames,
	writeMotion,
} from "./motion";
import { type ModelRoom, toPaces } from "./room";
import { wayNames, wayOf, wayOfFile } from "./way";

const count = (many: number, one: string) =>
	`${many.toLocaleString("en-US")} ${one}${many === 1 ? "" : "s"}`;

const model = z
	.string()
	.trim()
	.min(1)
	.max(61)
	.describe("Its id, which model_start and model_list say.");
const line = (most: number) => z.string().trim().min(1).max(most);
/** x, y, z. */
const spot = z.tuple([z.number(), z.number(), z.number()]);

const source = {
	file: line(1000).describe(
		"From the Project's folder or with its full path. Blender: the saved .blend. Native code: the script (.ts, .mjs, .js) that makes the model. A finished .glb or .fbx works too.",
	),
	part: line(200)
		.optional()
		.describe(
			"For a script that exports several models: the name of the export. Left out: its `export default`.",
		),
	collection: line(200)
		.optional()
		.describe(
			"The collection in Blender that holds only this. Left out: everything a render would show.",
		),
	scene: line(200).optional(),
	effects: z
		.array(line(200))
		.max(20)
		.optional()
		.describe(
			"Collections with the effects of attacks. The user can hide them. Collections and objects with FX in their name are found without this.",
		),
};

const paces = z
	.array(
		z.object({
			title: line(40).describe(
				"One to three words, such as “Roaming” or “Chasing, level 20”. Its speed is shown beside it, so leave that out.",
			),
			speed: z
				.number()
				.min(0)
				.max(300)
				.describe("How fast the character moves then, in studs a second."),
			rate: z
				.number()
				.min(0.05)
				.max(20)
				.optional()
				.describe(
					"How fast the animation plays then, where 1 is normal. Left out: as fast as the feet need to stay in place. Take what the game really does, if it does something else.",
				),
			size: line(40)
				.optional()
				.describe(
					"Only for this one of its `sizes`, when the game moves or animates it differently then. Left out: for every size, each with a rate that fits its legs.",
				),
		}),
	)
	.max(24)
	.describe(
		"The speeds this animation is really used at in the game, from its scripts. The user switches between them, with the floor moving that fast, and judges each one.",
	);

const sizes = z
	.array(
		z.object({
			title: line(40).describe("Such as “Normal” or “Huge”."),
			scale: z
				.number()
				.min(0.05)
				.max(100)
				.describe("Times the size it was made in."),
		}),
	)
	.max(10)
	.describe(
		"How large the game shows it, from its scripts, with the usual one first. A larger one takes longer steps, so it needs a slower animation at the same speed. The user switches between the sizes and judges the paces of each. Replaces the ones from before, so say the paces of every walk and run again with it.",
	);

/** Where something is, along the axes of what the model was made with. The app itself has Y up and the front along +Z. */
function describePoint(
	point: [number, number, number],
	way: ModelWay | null,
	source: string,
) {
	if (way === "code") {
		const [x, y, z] = point.map((one) => (Math.abs(one) < 0.005 ? 0 : one)) as [
			number,
			number,
			number,
		];
		return `at ${[-x, y, -z].map((one) => one.toFixed(2)).join(", ")} in the script (X, Y up, Z with the front along -Z)`;
	}
	return /\.glb$/i.test(source)
		? `at ${toBlender(point)} in Blender, or ${point.map((one) => one.toFixed(2)).join(", ")} in the .glb`
		: `at ${toBlender(point)} in Blender`;
}

/** Blender's own axes. */
const toBlender = ([x, y, z]: [number, number, number]) =>
	[x, -z, y].map((one) => one.toFixed(2)).join(", ");

/** A point as the comments and the model's maker count it, in the app's own axes. */
export const toStage = (
	[x, y, z]: [number, number, number],
	way: ModelWay | null,
): [number, number, number] => (way === "code" ? [-x, y, -z] : [x, z, -y]);

/** "from the front left, a little above". */
export function describeCamera({ position, target }: ModelComment["camera"]) {
	const [x, y, z] = position.map(
		(one, index) => one - (target[index] ?? 0),
	) as [number, number, number];
	const flat = Math.hypot(x, z);
	const height = (Math.atan2(y, flat) * 180) / Math.PI;
	if (height > 70) return "from above";
	if (height < -50) return "from below";
	const angle = (Math.atan2(x, z) * 180) / Math.PI;
	const sides = [
		"the front",
		"the front, on its left",
		"its left",
		"behind, on its left",
		"behind",
		"behind, on its right",
		"its right",
		"the front, on its right",
	];
	const side = sides[Math.round(((angle + 360) % 360) / 45) % 8];
	return `from ${side}${height > 25 ? ", from above" : height < -10 ? ", from below" : ""}`;
}

/** Exact enough to put a camera of one's own in the same place. */
function describeLens(
	{ position, target, fov, aspect }: ModelComment["camera"],
	way: ModelWay | null,
	source: string,
) {
	return `camera ${describePoint(position, way, source)}, looking at the point ${describePoint(
		target,
		way,
		source,
	)
		.replace(/^at /, "")
		.replace(
			/ \(X, Y up.*$/,
			"",
		)}${fov ? `, perspective with a vertical field of view of ${Math.round(fov * 10) / 10}°` : ""}${aspect ? `, view ${aspect.toFixed(2)}:1` : ""}`;
}

export function describeComment(
	comment: ModelComment,
	index: number,
	{ variants, sizes }: Pick<SavedModel, "variants" | "sizes">,
) {
	const variant = variants.find(({ id }) => id === comment.variant);
	const size = sizes.find(({ title }) => title === comment.size);
	return [
		`${index + 1}. ${comment.text || "(Only the picture.)"}`,
		`   ${[
			comment.part ? `On ${comment.part}` : "On the whole model",
			comment.bone && `near the bone ${comment.bone}`,
			comment.point &&
				describePoint(
					comment.point,
					wayOfFile(variant?.source ?? ""),
					variant?.source ?? "",
				),
			comment.clip &&
				`in ${comment.clip}${comment.frame === null ? "" : `, frame ${Math.round(comment.frame)}`}`,
			comment.pace &&
				`with the floor at ${comment.pace.speed} studs a second and the animation at ${comment.pace.rate}×${comment.pace.title ? ` (“${comment.pace.title}”)` : ", which the user set"}`,
			size && `in the size “${size.title}” (${size.scale}×)`,
			variants.length > 1 && `variant \`${variant?.id ?? comment.variant}\``,
			`seen ${describeCamera(comment.camera)}`,
		]
			.filter(Boolean)
			.join(", ")}`,
		!comment.isDone &&
			`   ${describeLens(comment.camera, wayOfFile(variant?.source ?? ""), variant?.source ?? "")}`,
		comment.isDone
			? `   Done.${comment.note ? ` ${comment.note}` : ""}`
			: `   id: ${comment.id}. model_look with \`comment\` shows it from the same view.`,
	]
		.filter(Boolean)
		.join("\n");
}

function describeVariant(
	{ id, title, about, clips, facts, problems, source }: SavedVariant,
	chosen: string | null,
) {
	const { triangles, parts, materials, bones, effects, size } = facts;
	return [
		`- variant \`${id}\`: ${title}.${about ? ` ${about}` : ""}${id === chosen ? " **The user chose this one.**" : ""}`,
		`  ${[
			size &&
				`${size.map((one) => one.toFixed(1)).join(" × ")} studs (wide, deep, high)`,
			count(triangles, "triangle"),
			count(parts, "part"),
			count(materials, "material"),
			bones > 0 && count(bones, "bone"),
			effects > 0 && `${count(effects, "piece")} of effects`,
			source && `made from ${source}`,
		]
			.filter(Boolean)
			.join(", ")}`,
		...clips.map(
			({ name, seconds, fps, start, loops, speed, paces, approved, stamp }) =>
				`  - animation \`${name}\`: frames ${Math.round(start)}–${Math.round(start + seconds * fps)} at ${Math.round(fps)} fps${loops ? ", loops" : ""}${speed ? `, at ${speed} studs a second` : ""}${paces.length > 0 ? `, paces: ${paces.map((pace) => `${pace.size ? `${pace.size}, ` : ""}${pace.title} (${pace.speed} studs a second, plays at ${pace.rate}×)`).join(", ")}` : ""}${approved === stamp ? ", approved" : approved ? ", changed since it was approved" : ""}`,
		),
		...problems.map((problem) => `  - to repair: ${problem}`),
	].join("\n");
}

/** Every model, below the group it's in. */
function describeAll(
	all: { id: string; model: SavedModel }[],
	groups: ModelGroup[],
) {
	const known = new Set(groups.map(({ id }) => id));
	const inside = (group: string | null) =>
		all
			.filter(
				({ model }) =>
					(model.group && known.has(model.group) ? model.group : null) ===
					group,
			)
			.map(({ id, model }) => describeModel(id, model));
	const named = groups
		.map((group) => ({ group, name: nameOf(groups, group.id) }))
		.sort((a, b) => a.name.localeCompare(b.name));
	return [
		...inside(null),
		...named.map(({ group, name }) => {
			const models = inside(group.id);
			return [
				`# Group “${name}”${group.about ? `: ${group.about}` : ""}`,
				...(models.length > 0 ? models : ["(No models of its own.)"]),
			].join("\n\n");
		}),
	].join("\n\n");
}

function describeModel(id: string, model: SavedModel) {
	const open = model.comments.filter(({ isDone }) => !isDone).length;
	return [
		`## ${model.title} (\`${id}\`, ${model.kind})${model.status === "ready" ? "" : `, ${model.status}`}`,
		model.about,
		model.sizes.length > 0 &&
			`Sizes: ${model.sizes.map(({ title, scale }) => `${title} (${scale}×)`).join(", ")}`,
		...model.variants.map((variant) => describeVariant(variant, model.chosen)),
		open > 0 &&
			`${count(open, "open comment")}. Read them with model_comments.`,
		model.review && "The user hasn't answered your last review yet.",
	]
		.filter(Boolean)
		.join("\n");
}

const RULES: Record<ModelWay, string> = {
	blender: `How the app reads your Blender file:
- 1 unit is 1 stud. Z is up, and the model looks along -Y. Its feet or its base stand on Z = 0, in the middle.
- Put each variant into a collection of its own, or into its own file. Lights, cameras and helpers stay outside.
- Every animation is an Action on the armature. Its name is what the user and you call it. With several, lay them on NLA tracks: only what's on a track counts, so old tries stay out.
- Effects go into a collection with FX in its name. They play at their place on the timeline, under the strip of their attack.
- Materials are Principled BSDF with plain values or pictures. What Blender makes up, such as noise, is only baked roughly here.`,
	code: `How the app reads your script:
- A .ts, .mjs or .js file in the Project, such as ${MODELS}/<id>/source/model.ts, that gives the model back with \`export default\`. It runs with Bun in a process of its own, for up to three minutes. \`kubyx\` (the app's library) and everything of \`three\` can be imported without installing anything.
- 1 unit is 1 stud. Y is up, and the model looks along -Z, as in Roblox. Its feet or its base stand on Y = 0, in the middle.
- Several variants are several exports of one file (\`part\`), or several files.
- Movement is written with \`model.animate\`. Every animation the script makes is shown.
- A material is the name of a Roblox material, and colors lie on the shape. Shaders, textures and what only a browser can draw don't come along.
- The skill “3d” has the library with examples. Load it before you write the first one.`,
};

/** Which Blender an agent works with. */
async function whereBlenderIs() {
	const { path, version, isTooOld } = await aboutBlender();
	if (!path) {
		return "**Blender wasn't found on this PC.** Tell the user: they can install it for free from blender.org, or have this model made with native code. Don't change that by yourself.";
	}
	return `Blender ${version ?? ""} is ${path}.${isTooOld ? " **It's too old: 4.2 or newer is needed.** Tell the user." : ""} Use your Blender tools if you have some, with an instance of your own. The user may be working in theirs. Without such tools, write Python scripts and run them with blender_run.`;
}

/** What an agent does when nobody chose yet. */
async function askForWay() {
	const { path, version, isTooOld } = await aboutBlender();
	const blender = !path
		? "It isn't installed on this PC, so it would have to be installed from blender.org first. Say so in the option."
		: isTooOld
			? `This PC has ${version}, and 4.2 or newer is needed. Say so in the option.`
			: `It's installed (${version ?? "version unknown"}).`;
	return `Nothing was started. Nobody chose yet how 3D models are made in this Project, and only the user can.

Ask them now with your question tool, in their language, with these two options and what speaks for and against each:

- **Blender**: an agent models in Blender, as an artist would. Best for animals, faces, cloth, smooth shapes, textures and skin that bends, and the user can open the file. It's slower and needs more of the PC. ${blender}
- **Native code**: an agent writes a script with three.js that draws the model. Nothing to install, ready in seconds, quick to change. Best for blocky and low-poly styles, props, buildings and whole maps. Weak at soft, natural shapes and detailed textures.

Say which one you'd take for this game and for what they just asked. Then call model_way with their answer, and model_start again. If they can't answer now, decide yourself by the game's style, and tell them.`;
}

const madeWith = (model: SavedModel) =>
	model.way ??
	wayOfFile(
		model.variants.find(({ id }) => id === model.chosen)?.source ??
			model.variants[0]?.source ??
			"",
	);

export type ModelHost = {
	threadId: string;
	/** Changes how the Project makes its models. Throws when it isn't possible on this PC. */
	useWay(way: ModelWay): Promise<void>;
	/** Asks the user, uploads the meshes of a model and puts it together in Studio. Without Roblox there's none. */
	publish?(input: {
		id: string;
		title: string;
		plan: Plan;
		/** The name of the Luau file with its movements. */
		motion: string | null;
		/** The file with its meshes. */
		file: string;
		place?: string;
		at?: number[];
		group?: number;
	}): Promise<{ path: string; place: string; asset: string }>;
	/** Lets the game play the sounds of its animations. Says what the agent should know. */
	sounds?(modelId: string): Promise<string[]>;
	/** Tells the user to look at it. Gives back what the agent should do meanwhile. */
	review(
		modelId: string,
		title: string,
		review: Omit<ModelReview, "id" | "at">,
	): Promise<string>;
};

/** How agents make 3D models that the user sees in the app. The models themselves they build in Blender or as a script. */
const MOST_VARIANTS = 12;
const MOST_SHOTS = 8;

const shorten = (text: string, most: number) =>
	text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text;

/** Actions are often called “Pet_Walk” in the file and “Walk” in the head. Either finds it, as long as only one fits. */
export function findClip<Clip extends { name: string }>(
	clips: Clip[],
	wanted: string | undefined,
): Clip | undefined {
	if (!wanted) return undefined;
	const exact = clips.find(({ name }) => name === wanted);
	if (exact) return exact;
	const end = (name: string) => (name.split("_").at(-1) ?? "").toLowerCase();
	const same = clips.filter(
		({ name }) =>
			name.toLowerCase() === end(wanted) ||
			end(name) === wanted.toLowerCase() ||
			name.toLowerCase() === wanted.toLowerCase(),
	);
	return same.length === 1 ? same[0] : undefined;
}

export function modelTools(
	room: ModelRoom,
	project: Project,
	host: ModelHost,
): AgentTool[] {
	const { models } = room;
	return [
		defineTool({
			name: "model_list",
			rare: "shows the 3D models of this Project, their variants, animations, approvals and open comments",
			description:
				"Shows the 3D models on the app's 3D page: variants, sizes, animations, what the user approved, and open comments. Look here before you make one, so yours fits to what's there.",
			input: {},
			run: async () => {
				const [all, groups] = await Promise.all([
					models.all(project),
					room.groups.all(project),
				]);
				const way = wayOf(project);
				const made = way
					? `New models are made with ${wayNames[way]}.\n\n`
					: "";
				return all.length > 0
					? `${made}${describeAll(all, groups)}\n\nThey're folders in ${MODELS}. Only change them with the model_ tools.`
					: `${made}There are no 3D models yet. model_start makes the first one.`;
			},
		}),
		defineTool({
			name: "model_way",
			rare: "changes whether 3D models are made in Blender or with native code, for the Project or for one model",
			description:
				"Saves how 3D models are made: in Blender, or with native code (a script with three.js and the app's library). Only when the user decided it, such as “Let's start to use Blender”. It counts for every new model in this Project and for every agent, and the app keeps the memory about it. Models that are there stay as they are. With `model`, only that one is made differently.",
			input: {
				way: z.enum(modelWays),
				model: model
					.optional()
					.describe("Only when the user wants it for this one model."),
			},
			run: async ({ way, model: id }) => {
				if (id) {
					const { title } = await models.change(project, id, (model) => {
						model.way = way;
					});
					return `“${title}” is made with ${wayNames[way]} from now on. The Project's choice stays.\n\n${RULES[way]}`;
				}
				await host.useWay(way);
				return `New 3D models in this Project are made with ${wayNames[way]} from now on. It's saved for every agent. Load the skill “3d” again, because it's different now.\n\n${RULES[way]}`;
			},
		}),
		defineTool({
			name: "model_start",
			rare: "puts a new 3D model on the user's 3D page before you build it, so they can watch it come together",
			description:
				"Puts a 3D model on the user's 3D page, where they see that it's being made. Call it first, before you build anything: for a new model, and with `model` for another round of one that's there. Tells you whether to build it in Blender or as a script, and what the app expects from it.",
			input: {
				model: model
					.optional()
					.describe("Only to work on one that's already there."),
				title: line(80).describe("What the user calls it, such as “Corgi”."),
				about: z
					.string()
					.trim()
					.max(400)
					.optional()
					.describe("The idea of it, in one or two sentences for the user."),
				kind: z
					.enum(modelKinds)
					.describe(
						"map: a place that the user walks through with a player. object: a thing. entity: something alive, such as a player, an NPC or a pet, usually with bones.",
					),
				group: line(300)
					.optional()
					.describe(
						"The group it belongs to, such as “Pets” or “Pets / Rare”. Use the ones model_list shows. What’s missing is made.",
					),
				way: z
					.enum(modelWays)
					.optional()
					.describe(
						"Only when the user wants this one made differently from the others.",
					),
			},
			run: async ({ model: known, title, about = "", kind, group, way }) => {
				const before = known ? await models.get(project, known) : undefined;
				const chosen = way ?? (before && madeWith(before)) ?? wayOf(project);
				if (!chosen) return askForWay();
				const id = await models.start(project, {
					id: known,
					group: group && (await room.groups.at(project, group)),
					title,
					about,
					kind,
					way,
					threadId: host.threadId,
				});
				return [
					`The user sees “${title}” on their 3D page now. Its id is \`${id}\`.`,
					"Until you say something, they see an empty page at 0 %. Say each stage with model_progress, also when it happens outside of the app, such as making the concept or the mesh in Tripo, and show a rough version early. When it's ready, model_show puts it there.",
					`It's made with ${wayNames[chosen]}.`,
					RULES[chosen],
					chosen === "blender" && (await whereBlenderIs()),
				]
					.filter(Boolean)
					.join("\n\n");
			},
		}),
		defineTool({
			name: "model_progress",
			rare: "tells the user what you're doing on a 3D model, and shows them a rough version",
			description:
				"Says on the 3D page what you work on right now. Call it when you begin a new part, not after every action. With `preview`, the user sees the shape you have so far come together out of small cubes: do that once the rough shape stands, and after big changes. The file has to be saved, and a script has to run already. It doesn't hold you up.",
			input: {
				model,
				step: z
					.string()
					.trim()
					.min(1)
					.describe(
						"What you do now, in the user's words, such as “Shaping the head”. Up to 90 letters are shown.",
					),
				share: z
					.number()
					.min(0)
					.max(1)
					.describe("How much of the whole work is done, honestly."),
				preview: z.object(source).omit({ effects: true }).optional(),
			},
			run: async ({ model: id, step, share, preview }) => {
				await models.change(project, id, (model) => {
					model.steps = [
						...model.steps,
						{ at: Date.now(), text: shorten(step, 90) },
					].slice(-30);
					model.share = share;
					model.threadId = host.threadId;
					if (model.status === "ready") model.status = "working";
				});
				if (!preview) return "Shown.";
				void room
					.draft(project, id, preview)
					.catch((error) => console.warn(`A rough version of ${id}: ${error}`));
				return "Shown. The rough version follows in a few seconds.";
			},
		}),
		defineTool({
			name: "model_show",
			rare: "shows a finished 3D model with its variants and animations in the app, from a Blender file or a script",
			description: `Shows the model on the 3D page, with every variant and animation. It opens the saved file in a Blender of its own, which takes from a few seconds to a few minutes, or runs your script, which takes seconds. The user sees a progress bar. Put all variants into one call, up to ${MOST_VARIANTS}, and the rest into another one: each call adds to what's there, and variants you don't name stay as they are. Gives back sizes, triangles, frames, and what Roblox can't use.`,
			input: {
				model,
				variants: z
					.array(
						z.object({
							id: z
								.string()
								.regex(/^[a-z0-9][a-z0-9-]{0,40}$/)
								.optional()
								.describe("Keep it the same to replace a variant."),
							title: line(60).describe("A name that says what's different."),
							about: z
								.string()
								.trim()
								.max(300)
								.optional()
								.describe("The idea behind it, in one sentence."),
							...source,
						}),
					)
					.min(1)
					.describe(`At most ${MOST_VARIANTS}.`),
				animations: z
					.array(
						z.object({
							name: line(200).describe(
								"The Action's name in Blender, or its name in the script.",
							),
							title: line(40).optional(),
							about: z.string().trim().max(200).optional(),
							loops: z.boolean().optional(),
							fps: z
								.number()
								.min(1)
								.max(240)
								.optional()
								.describe(
									"Only for a finished .glb whose frames come out numbered wrong. Usually the app reads it from `extras.fps` of the animation, or from keys that lie evenly.",
								),
							speed: z
								.number()
								.min(0)
								.max(300)
								.optional()
								.describe(
									"For a walk or a run: how fast the character moves while it plays at normal speed, in studs a second. A property “speed” on the Action does the same. The floor moves that fast under it, so the user sees feet that slide.",
								),
							paces: paces.optional(),
						}),
					)
					.max(60)
					.optional()
					.describe(
						"From Blender, only these are taken, and left out, every one on the armature's NLA tracks. A script shows all it makes.",
					),
				remove: z.array(model).max(20).optional().describe("Variants to drop."),
				first: z
					.array(model)
					.max(60)
					.optional()
					.describe(
						"Variants that come before all others, in this order. The first one is what the user sees first. Left out: the order stays, and new ones come last.",
					),
			},
			run: async ({ model: id, variants, animations, remove, first }) => {
				if (variants.length > MOST_VARIANTS) {
					throw new Error(
						`These are ${variants.length} variants, and one call takes ${MOST_VARIANTS}. Show the first ${MOST_VARIANTS} now and the rest in another call: they're added.`,
					);
				}
				const { made, failed, before, after } = await room.show(
					project,
					id,
					variants,
					animations,
					remove,
					first,
				);
				const changed = made.flatMap(({ variant }) => {
					const old = before.variants.find(({ id }) => id === variant.id);
					return variant.clips
						.filter(
							({ name, stamp }) =>
								old &&
								old.clips.find((clip) => clip.name === name)?.stamp !== stamp,
						)
						.map(({ name }) => name);
				});
				const text = [
					failed.length > 0 && `**These didn't work:**\n${failed.join("\n\n")}`,
					made.length > 0 &&
						`The user sees it now:\n${made.map(({ variant }) => describeVariant(variant, after.chosen)).join("\n")}`,
					changed.length > 0 &&
						`Animations that are new or different from before: ${[...new Set(changed)].join(", ")}`,
					...new Set(made.flatMap(({ notes }) => notes)),
					made.length > 0 &&
						"Look at it yourself with model_look before you ask for a review.",
				]
					.filter(Boolean)
					.join("\n\n");
				return { text, pictures: [], isFailure: made.length === 0 };
			},
		}),
		defineTool({
			name: "model_paces",
			rare: "says at which speeds the game uses a walk or a run, so the user can judge each pace",
			description:
				"Says at which speeds the game uses an animation, without showing the model again. The user switches between the paces on the 3D page, where the floor moves that fast, and marks each as good or not. A review then lists them below their animation. Use it for every walk and run whose speed changes in the game, and with `sizes` for a pet or a character that the game shows larger or smaller.",
			input: {
				model,
				variant: model
					.optional()
					.describe(
						"Only for this variant, when they move differently. Left out: for every variant with that animation.",
					),
				sizes: sizes.optional(),
				animations: z
					.array(
						z.object({
							name: line(200),
							speed: z
								.number()
								.min(0)
								.max(300)
								.optional()
								.describe(
									"How fast the character moves while it plays at normal speed.",
								),
							paces,
						}),
					)
					.min(1)
					.max(40),
			},
			run: async ({ model: id, variant, sizes, animations }) => {
				const missing: string[] = [];
				const after = await models.change(project, id, (model) => {
					const { variants } = model;
					if (variant && !variants.some((one) => one.id === variant)) {
						throw new Error(
							`It has no variant “${variant}”. It has: ${variants.map(({ id }) => id).join(", ")}.`,
						);
					}
					if (sizes) {
						model.sizes = sizes;
						const known = new Set(sizes.map(({ title }) => title));
						for (const clip of variants.flatMap(({ clips }) => clips)) {
							clip.paces = clip.paces.filter(
								({ size }) => !size || known.has(size),
							);
						}
					}
					for (const { name, speed, paces } of animations) {
						const found = variants
							.filter((one) => !variant || one.id === variant)
							.flatMap(({ clips }) =>
								clips.filter((clip) => clip.name === name),
							);
						if (found.length === 0) missing.push(name);
						for (const clip of found) {
							clip.speed = speed ?? clip.speed;
							clip.paces = toPaces(paces, clip.speed, model.sizes);
						}
					}
				});
				const guessed = after.variants.some(({ clips }) =>
					clips.some(
						({ name, speed }) =>
							!speed && animations.some((one) => one.name === name),
					),
				);
				return [
					missing.length > 0 && `It has no animation ${missing.join(", ")}.`,
					guessed &&
						"Some have no speed of their own, so without a rate they play normally. Say `speed` to have the feet fit.",
					after.variants
						.map((variant) => describeVariant(variant, after.chosen))
						.join("\n"),
				]
					.filter(Boolean)
					.join("\n\n");
			},
		}),
		defineTool({
			name: "model_look",
			rare: "takes pictures of a 3D model as the user sees it in the app, also of several frames of an animation side by side",
			description:
				"Takes pictures of a shown model in the app's own viewer, so you see exactly what the user sees, with the colors that made it out of the file. With several `frames`, they come side by side in one picture, which shows a movement well: the camera then stays far enough away for all of them, with their effects. The floor is at zero, so what hovers above it in the file hovers here too. Put everything you want to see into one call. Called from a script, the answer is one long text with each picture as a data: URL in it: take those out and hand each to your way of showing images, and never print the whole answer.",
			input: {
				model,
				variant: model.optional().describe("The first one if left out."),
				shots: z
					.array(
						z.object({
							view: z
								.enum(["corner", "front", "side", "back", "top"])
								.optional(),
							comment: z
								.string()
								.max(100)
								.optional()
								.describe(
									"The id of a comment: the same camera, animation and frame as when the user wrote it, to compare before and after. Instead of `view`.",
								),
							camera: z
								.object({
									position: spot.describe("Where its eye is."),
									target: spot.describe("The point it looks at."),
									fov: z
										.number()
										.min(5)
										.max(120)
										.optional()
										.describe(
											"From top to bottom, in degrees. 70 if left out, as a player sees in Roblox.",
										),
									aspect: z
										.number()
										.min(0.5)
										.max(4)
										.optional()
										.describe("Width by height."),
								})
								.optional()
								.describe(
									"A camera of your own, such as at the eyes of a player on a map (about 4.5 studs above the ground). Counted as in the comments: Blender's axes with Z up, or for a script its own axes with Y up. Instead of `view`.",
								),
							animation: line(200).optional(),
							frames: z
								.array(z.number())
								.min(1)
								.max(8)
								.optional()
								.describe(
									"Counted as in Blender. In a script, frame 0 is the start.",
								),
							look: z
								.enum(["real", "plain", "lines"])
								.optional()
								.describe(
									"plain: only the shape, in one grey. lines: how the mesh is built.",
								),
							light: z
								.enum(["blender", "game"])
								.optional()
								.describe(
									"blender: a soft studio. game: the sun and sky of the game, with its own Lighting if the Project's files have it. Left out: game for maps, blender for the rest.",
								),
							bones: z.boolean().optional(),
							effects: z.boolean().optional(),
							player: z
								.boolean()
								.optional()
								.describe("With a player beside it, for the scale."),
						}),
					)
					.min(1)
					.optional()
					.describe(`At most ${MOST_SHOTS}.`),
			},
			run: async ({
				model: id,
				variant,
				shots = [{}],
			}): Promise<ToolResult> => {
				if (shots.length > MOST_SHOTS) {
					throw new Error(
						`These are ${shots.length} pictures, and one call takes ${MOST_SHOTS}. Several frames of one animation fit in one picture, with \`frames\`. Take the rest in another call.`,
					);
				}
				const known = await models.get(project, id);
				const found = variant
					? known.variants.find((one) => one.id === variant)
					: known.variants[0];
				if (!found) {
					throw new Error(
						known.variants.length === 0
							? "Nothing was shown yet. Show it with model_show first."
							: `It has no variant “${variant}”. It has: ${known.variants.map(({ id }) => id).join(", ")}.`,
					);
				}
				const wanted = shots.map(
					({
						comment: commentId,
						animation: named,
						frames: asked = [],
						view: side,
						camera,
						...rest
					}): Omit<LookShot, "url"> => {
						const comment =
							commentId === undefined
								? undefined
								: known.comments.find(({ id }) => id === commentId);
						if (commentId !== undefined && !comment) {
							throw new Error(
								`It has no comment “${commentId}”. Look at model_comments.`,
							);
						}
						const way = wayOfFile(found.source);
						const own = camera && {
							position: toStage(camera.position, way),
							target: toStage(camera.target, way),
							fov: camera.fov ?? 70,
							aspect: camera.aspect,
						};
						const view = comment?.camera ?? own ?? side;
						const aspect = (comment?.camera ?? own)?.aspect;
						// The animation may have been renamed since then.
						const then = findClip(found.clips, comment?.clip ?? undefined);
						const animation = named ?? then?.name;
						const frames =
							asked.length === 0 && !named && comment?.frame != null && then
								? [Math.round(comment.frame)]
								: asked;
						const clip = findClip(found.clips, animation);
						if (animation && !clip) {
							throw new Error(
								`It has no animation “${animation}”. It has: ${found.clips.map(({ name }) => name).join(", ") || "none"}.`,
							);
						}
						return {
							kind: known.kind,
							view,
							...rest,
							...(clip && {
								clip: clip.name,
								frames: (frames.length ? frames : [clip.start]).map(
									(frame) => ({
										name: String(frame),
										time: Math.max(0, (frame - clip.start) / clip.fps),
									}),
								),
							}),
							width: 960,
							height: aspect
								? Math.round(960 / Math.min(4, Math.max(0.6, aspect)))
								: 660,
						};
					},
				);
				const pictures = await room.look(project, id, wanted, found.id);
				return {
					text: `“${known.title}”, variant \`${found.id}\`:\n${wanted
						.map(
							({ view = "corner", clip, frames }, index) =>
								`Picture ${index + 1}: ${typeof view === "string" ? view : shots[index]?.comment ? "the view of the comment" : "your camera"}${clip ? `, ${clip}, ${frames && frames.length > 1 ? "frames" : "frame"} ${frames?.map(({ name }) => name).join(", ")}` : ""}`,
						)
						.join("\n")}`,
					pictures,
				};
			},
		}),
		defineTool({
			name: "model_review",
			rare: "asks the user to look at a 3D model or its animations and to say what they think, with comments on parts and frames",
			description:
				"Asks the user to look at the model in the app, and to approve it or comment on parts and frames. They get a notification. It doesn't wait: end your turn afterwards, and their answer comes as a message with their comments and pictures. Put every animation that needs a look into one review, because they lie on one timeline and the user goes through them at once. Never send pictures or videos instead.",
			input: {
				model,
				ask: line(500).describe(
					"What they should look at and what you're unsure about, in one or two sentences.",
				),
				variant: model
					.optional()
					.describe("Only if it's about one of several."),
				animations: z
					.array(line(200))
					.max(60)
					.optional()
					.describe(
						"The ones to go through. The timeline is locked to them at first, and the user can unlock it. Left out: it's about the model itself.",
					),
				focus: z
					.object({
						animation: line(200),
						from: z.number(),
						to: z.number(),
					})
					.optional()
					.describe("Frames of one animation that repeat at first."),
			},
			run: async ({ model: id, ask, variant, animations = [], focus }) => {
				const known = await models.get(project, id);
				if (known.variants.length === 0) {
					throw new Error("Nothing was shown yet. Use model_show first.");
				}
				if (variant && !known.variants.some((one) => one.id === variant)) {
					throw new Error(`It has no variant “${variant}”.`);
				}
				const clips = new Set(
					known.variants
						.filter((one) => !variant || one.id === variant)
						.flatMap(({ clips }) => clips.map(({ name }) => name)),
				);
				const missing = [
					...animations,
					...(focus ? [focus.animation] : []),
				].filter((name) => !clips.has(name));
				if (missing.length > 0) {
					throw new Error(
						`It has no animation ${missing.join(", ")}. It has: ${[...clips].join(", ") || "none"}.`,
					);
				}
				return host.review(id, known.title, {
					threadId: host.threadId,
					ask,
					variant: variant ?? null,
					clips:
						focus && !animations.includes(focus.animation)
							? [...animations, focus.animation]
							: animations,
					focus: focus
						? { clip: focus.animation, from: focus.from, to: focus.to }
						: null,
				});
			},
		}),
		defineTool({
			name: "model_comments",
			rare: "reads what the user wrote on a 3D model, and marks it done",
			description:
				"Reads the user's comments on a model, each with the part, the nearest bone, the place in Blender or in the script, the animation and frame, and its picture. When you did what one asks and the new version is shown, mark it done with a short note. Leave one open that you didn't do.",
			input: {
				model,
				done: z
					.array(
						z.object({
							id: z.string(),
							note: line(400).describe(
								"What you changed, in one sentence for the user.",
							),
						}),
					)
					.max(60)
					.optional(),
			},
			run: async ({ model: id, done = [] }) => {
				for (const { id: commentId, note } of done) {
					await models.changeComment(project, {
						model: id,
						commentId,
						isDone: true,
						note,
					});
				}
				const known = await models.get(project, id);
				const open = known.comments.filter(({ isDone }) => !isDone);
				if (open.length === 0) {
					return `“${known.title}” has no open comments. ${known.comments.length} done so far.`;
				}
				const pictures = await readPictures(room, project, id, open);
				return {
					text: `${done.length > 0 ? `Marked ${count(done.length, "comment")} as done.\n\n` : ""}Open comments on “${known.title}”:\n\n${open
						.map((comment, index) => describeComment(comment, index, known))
						.join("\n\n")}${pictures.about}`,
					pictures: pictures.found,
				};
			},
		}),
		defineTool({
			name: "model_publish",
			rare: "puts a finished 3D model into the game: uploads its meshes and puts it together in Studio",
			description:
				"Puts a shown model into the game. It uploads every different mesh once, and puts the model together in Studio with its colors, materials, copies, lights, solids and names. Animations of stiff parts come along as Luau files in the Project (`scripts`), with a small player, so they play without anybody publishing an animation. When the game has a player of its own for models, use that way instead. Models with bones that bend their skin don't work here. What's uploaded stays on Roblox for good. So only use it for the version the user chose, never for a try. When the same model is in the place already, the new one takes its place. Save the place afterwards.",
			input: {
				model,
				variant: model
					.optional()
					.describe("The one the user chose, if left out."),
				place: line(300)
					.optional()
					.describe(
						"As in the studio_ tools. Left out: the one you used last.",
					),
				at: z
					.tuple([z.number(), z.number(), z.number()])
					.optional()
					.describe(
						"Where its zero point goes, in studs. Left out: where the one before was, or the middle of the world.",
					),
				group: z
					.number()
					.int()
					.optional()
					.describe("The id of the Roblox group that owns the game."),
				scripts: line(1000)
					.optional()
					.describe(
						"For a model with animations: a folder of the Project that Rojo puts into ReplicatedStorage. Its movements and ModelPlayer.luau go there. Look in the .project.json. Left out: the folder used before.",
					),
			},
			run: async ({ model: id, variant, place, at, group, scripts }) => {
				if (!host.publish) throw new Error("Roblox isn't available here.");
				const known = await models.get(project, id);
				const wanted = variant ?? known.chosen ?? undefined;
				const found = wanted
					? known.variants.find((one) => one.id === wanted)
					: known.variants.length === 1
						? known.variants[0]
						: undefined;
				if (!found) {
					throw new Error(
						known.variants.length === 0
							? "Nothing was shown yet. Show it with model_show first."
							: `Say which variant. It has: ${known.variants.map(({ id }) => id).join(", ")}. The user hasn't chosen one${wanted ? `, and there's no “${wanted}”` : ""}.`,
					);
				}
				const all = await models.all(project);
				const before =
					scripts ??
					known.scripts ??
					all.find(({ model }) => model.scripts)?.model.scripts;
				if (found.clips.length > 0 && !before) {
					throw new Error(
						"It has animations. Say in `scripts` which folder of the Project takes them: one that Rojo puts into ReplicatedStorage, as the .project.json says. If the game already plays models with a script of its own, use that way instead. Nothing was uploaded.",
					);
				}
				const packed = await room.pack(project, id, found);
				const file = packed.path;
				const plan = withOwnNames(packed.plan);
				try {
					const isMoving = plan.clips.length > 0 && plan.joints.length > 0;
					const motion = isMoving ? toModuleName(known.title) : null;
					const folder = resolve(project.path, before ?? ".");
					if (motion) {
						const inside = relative(project.path, folder);
						if (inside.startsWith("..") || isAbsolute(inside)) {
							throw new Error("`scripts` has to be a folder in the Project.");
						}
						const other = all.find(
							(one) =>
								one.id !== id &&
								one.model.scripts &&
								toModuleName(one.model.title) === motion,
						);
						if (other) {
							throw new Error(
								`“${other.model.title}” already uses the name ${motion}. Give one of them another title with model_start.`,
							);
						}
						// Before anything goes to Roblox.
						await checkMotion(folder, motion);
					}
					const done = await host.publish({
						id,
						title: known.title,
						plan,
						motion,
						file,
						place,
						at,
						group,
					});
					let moving: string | false = false;
					if (motion) {
						const { isNew } = await writeMotion(
							folder,
							motion,
							motionFiles(
								motion,
								plan,
								Object.fromEntries(
									found.clips.map(({ name, speed }) => [name, speed]),
								),
							),
						);
						const path = relative(project.path, folder).replaceAll("\\", "/");
						await models.change(project, id, (model) => {
							model.scripts = path;
						});
						moving = [
							`Its movements are in ${path}/${motion}: ${plan.clips.map(({ name }) => name).join(", ")}. Nothing has to be published.`,
							isNew
								? `${path}/${PLAYER}.luau is new and plays them. Call its \`start()\` once in the game's client code, or no model moves.`
								: `${path}/${PLAYER}.luau plays them. Make sure the game's client code calls its \`start()\` once.`,
							`${firstClip(plan) ? `It plays ${firstClip(plan)} by itself. ` : ""}Any script changes that with the attribute “Playing” of the model, and its pace with “PlayingSpeed”. The top of ${PLAYER}.luau says more.`,
							"Check that Rojo syncs the folder, and see it move once in a playtest.",
							...((await host.sounds?.(id)) ?? []),
						].join(" ");
					}
					return [
						`“${known.title}” is in ${done.place} as ${done.path}: ${count(plan.parts.length, "part")} from ${count(plan.meshes.length, "mesh").replace(/meshs$/, "meshes")}. The meshes are asset ${done.asset}.`,
						moving,
						...plan.problems,
						"Look at it with studio_picture, and save the place with studio_save.",
					]
						.filter(Boolean)
						.join("\n\n");
				} finally {
					await rm(file, { force: true }).catch(() => {});
				}
			},
		}),
		defineTool({
			name: "model_groups",
			rare: "sorts 3D models into groups with a name, a description and a picture",
			description:
				"Sorts the models on the 3D page. Groups can lie in each other, and are named by their path, such as “Pets / Rare”. Naming one that isn’t there makes it, with everything on the way. The user sees each with its name, its description and a picture. Without a picture of its own, it shows the models in it, which is usually best.",
			input: {
				groups: z
					.array(
						z.object({
							path: line(300),
							title: line(80).optional().describe("A new name for it."),
							about: z
								.string()
								.trim()
								.max(600)
								.optional()
								.describe("What belongs in it, in a sentence or two."),
							picture: line(1000)
								.optional()
								.describe("A .webp file to show for it."),
						}),
					)
					.max(60)
					.optional(),
				move: z
					.array(
						z.object({
							models: z.array(model).max(200),
							to: z
								.string()
								.trim()
								.max(300)
								.describe("A path. Empty takes them out of every group."),
						}),
					)
					.max(60)
					.optional(),
			},
			run: async ({ groups = [], move = [] }) => {
				for (const { path, title, about, picture } of groups) {
					const group = await room.groups.at(project, path);
					if (!group) throw new Error("A group needs a name.");
					const file = picture && room.file(project, picture);
					if (file && !/\.webp$/i.test(file)) {
						throw new Error("The picture has to be a .webp file.");
					}
					await room.groups.save(project, {
						group,
						title,
						about,
						picture: file
							? (await readFile(file)).toString("base64")
							: undefined,
					});
				}
				for (const { models, to } of move) {
					await room.move(project, {
						models,
						groups: [],
						to: await room.groups.at(project, to),
					});
				}
				const all = await room.groups.all(project);
				const list = await models.all(project);
				return all.length > 0
					? all
							.map(({ id, about }) => {
								const inside = list.filter(({ model }) => model.group === id);
								return `- ${nameOf(all, id)}${about ? `: ${about}` : ""} (${inside.map(({ id }) => `\`${id}\``).join(", ") || "nothing of its own"})`;
							})
							.sort()
							.join("\n")
					: "There are no groups.";
			},
		}),
		defineTool({
			name: "blender_run",
			rare: "runs a Python script in a hidden Blender and shows the user a progress bar, for long bakes and exports into the game",
			description:
				"Runs a Python script in a Blender without a window, and shows the user on the 3D page that it runs, how far it is, and what it takes from the PC. For anything longer than half a minute, such as bakes and exports into the game. Print a line “KUBYX_PROGRESS 0.4 Baking the fur” from the script (with flush=True) whenever a part is done: from 0 to 1, then what it does in the user's words. Waits until it's over, and gives back the end of what it printed.",
			input: {
				title: line(80).describe(
					"What it's for, such as “Exporting the corgi into the game”.",
				),
				script: line(1000).describe(
					"The .py file, from the Project's folder or with its full path.",
				),
				blend: line(1000).optional().describe("The file to open first."),
				args: z
					.array(z.string().max(2000))
					.max(40)
					.optional()
					.describe("What the script finds in sys.argv after “--”."),
				model: model.optional().describe("If it's for one on the 3D page."),
			},
			run: async ({ title, script, blend, args, model: id }) => {
				const { code, output, seconds, said } = await room.run(project, {
					title,
					script,
					blend,
					args,
					modelId: id ?? null,
					threadId: host.threadId,
				});
				return {
					text: `${code === 0 ? "Done" : `**Failed with ${code}**`} after ${seconds} seconds.${!said && seconds > 40 ? " The script never said how far it was, so the user only saw that Blender was busy. Print KUBYX_PROGRESS lines next time." : ""}\n\n${output}`,
					pictures: [],
					isFailure: code !== 0,
				};
			},
		}),
	];
}

/** The pictures of comments, for an agent. Not more than it can take in at once. */
export async function readPictures(
	room: ModelRoom,
	project: Project,
	id: string,
	comments: ModelComment[],
) {
	const withPicture = comments
		.map((comment, index) => ({ comment, number: index + 1 }))
		.filter(({ comment }) => comment.picture)
		.slice(0, 12);
	const found: { mediaType: string; data: string }[] = [];
	const numbers: number[] = [];
	for (const { comment, number } of withPicture) {
		const file = Bun.file(room.models.picture(project, id, comment.id));
		if (!(await file.exists())) continue;
		found.push({
			mediaType: "image/webp",
			data: Buffer.from(await file.arrayBuffer()).toString("base64"),
		});
		numbers.push(number);
	}
	return {
		found,
		about:
			numbers.length > 0
				? `\n\nThe pictures belong to comment ${numbers.join(", ")}, in this order. A ring shows where the user clicked.`
				: "",
	};
}
