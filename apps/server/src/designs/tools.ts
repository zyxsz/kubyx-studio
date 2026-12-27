import {
	commentStatuses,
	type DesignComment,
	type DesignDevice,
	type DesignKit,
	designDevices,
	type Project,
} from "@kubyx-studio/api/contract";
import { z } from "zod";
import { type AgentTool, defineTool } from "../agents/agent";
import { DESIGNS, type FoundDesign, KIT, PIECES } from "./designs";
import guide from "./guide.md" with { type: "text" };
import { measurePictures } from "./measure";
import type { DesignRoom } from "./room";
import type { Look, Wanted } from "./stills";

const devices = Object.keys(designDevices) as [DesignDevice, ...DesignDevice[]];
const design = z
	.string()
	.trim()
	.min(1)
	.max(61)
	.describe("The name of its folder, such as “pet-shop”.");

const NO_KIT = `This Project has no design kit yet. Before you design something new, ask the user with your question tool whether to make one from the game's own interface, to import one, or to go on without it.`;

const count = (many: number, one: string) =>
	`${many} ${one}${many === 1 ? "" : "s"}`;

function describeDesign({
	id,
	title,
	about,
	variants,
	chosen,
	openComments,
}: FoundDesign) {
	return [
		`- **${id}**: ${title}.${about ? ` ${about}` : ""}${openComments > 0 ? ` (${count(openComments, "open comment")})` : ""}`,
		...variants.map(
			(variant) =>
				`  - variant \`${variant.id}\`: ${variant.title}.${variant.about ? ` ${variant.about}` : ""}${variant.id === chosen ? " **The user chose this one.**" : ""}`,
		),
	].join("\n");
}

export function describeDesignComment(
	{
		id,
		text,
		variant,
		device,
		x,
		y,
		page,
		situation,
		element,
		state,
		status,
		note,
	}: DesignComment,
	index: number,
) {
	const set = Object.entries(state)
		.map(([key, value]) => `${key} = ${value}`)
		.join(", ");
	return [
		`${index + 1}. ${text}`,
		element
			? `   On ${element.name}${element.text ? ` “${element.text}”` : ""} (${element.class})${element.file ? `, ${element.file}${element.line ? `:${element.line}` : ""}` : ""}${element.inside.length > 0 ? `, inside ${element.inside.join(" in ")}` : ""}${element.box ? `, ${element.box.w} × ${element.box.h} at ${element.box.x}, ${element.box.y}` : ""}`
			: "   On the whole Design",
		`   At ${Math.round(x)}, ${Math.round(y)} on ${designDevices[device].name}${page ? `, on the page “${page.name}” (\`${page.id}\`)` : ""}${situation ? `, in the situation “${situation}”` : ""}${variant ? `, in the variant \`${variant}\`` : ""}${set ? `, with ${set}` : ""}`,
		`   id: ${id}, status: ${status}${note ? `. ${note}` : ""}`,
	].join("\n");
}

function describeKit(kit: DesignKit) {
	const lines = [
		`# The design kit “${kit.name}” (${KIT}/kit.md)`,
		kit.problem && `**It can't be read, so repair it first:** ${kit.problem}`,
		kit.colors.length > 0 &&
			`Colors:\n${kit.colors.map(({ name, value, use }) => `- ${name}: ${value}${use ? `, for ${use}` : ""}`).join("\n")}`,
		kit.fonts.length > 0 &&
			`Fonts:\n${kit.fonts.map(({ family, weight, use }) => `- ${family} ${weight}${use ? `, for ${use}` : ""}`).join("\n")}`,
		kit.pieces.length > 0 &&
			`Pieces, which you use instead of making your own:\n${kit.pieces.map(({ name, path, use }) => `- ${name}: \`${path}\`${use ? `, for ${use}` : ""}`).join("\n")}`,
		kit.rules && `Rules:\n\n${kit.rules}`,
		kit.screens.length > 0 &&
			`The pictures are Designs the user decided on: ${kit.screens.map(({ title }) => title).join(", ")}. Yours has to stand next to them as an equal, and not be a copy of one.`,
	];
	return lines.filter(Boolean).join("\n\n");
}

/** The same thing many times in a row is one line. */
function inShort(events: string[]) {
	const lines: { event: string; times: number }[] = [];
	for (const event of events) {
		const last = lines.at(-1);
		if (last?.event === event) last.times++;
		else lines.push({ event, times: 1 });
	}
	return lines
		.map(
			({ event, times }) =>
				`\n  ${event.slice(0, 200)}${times > 1 ? ` (${times} times)` : ""}`,
		)
		.join("");
}

/** With the page it belongs to. */
const named = ({
	id,
	name,
	page,
}: {
	id?: string;
	name?: string;
	page?: string | string[];
}) =>
	`${id ?? name}${page === undefined ? "" : ` (on ${[page].flat().join(", ")})`}`;

function describeLook(design: string, look: Look) {
	const { info, shots, problems, notes, guessed, lost } = look;
	const stepping = [...new Set(shots.flatMap((shot) => shot.stepping))].slice(
		0,
		12,
	);
	const missing = [...new Set(shots.flatMap((shot) => shot.missing))];
	const broken = [
		...new Set([...problems, ...shots.flatMap((shot) => shot.problems)]),
	];
	const empty = shots.filter(({ isEmpty }) => isEmpty).length;
	const offered =
		info &&
		[
			info.pages.length > 0 &&
				`Pages: ${info.pages.map(({ id, name }) => `${name} (${id})`).join(", ")}`,
			info.presets.length > 0 &&
				`Situations: ${info.presets.map(named).join(", ")}`,
			info.controls.length > 0 &&
				`Controls: ${info.controls.map(named).join(", ")}`,
			info.actions.length > 0 &&
				`Actions: ${info.actions.map(named).join(", ")}`,
			info.parts.length > 0 &&
				`Parts: ${info.parts.map(({ name }) => name).join(", ")}`,
		]
			.filter(Boolean)
			.join("\n");
	return [
		broken.length > 0
			? `**It has errors:**\n${broken.map((problem) => problem.slice(0, 1800)).join("\n\n")}`
			: empty === shots.length
				? `**“${design}” shows nothing at all**, though nothing reported an error. \`render\` gave back nothing that's visible.`
				: `“${design}” runs without errors.`,
		missing.length > 0 && `It doesn't have ${missing.join(", ")}.`,
		offered,
		shots
			.map(({ wanted, events, isEmpty }, index) => {
				const about = [
					designDevices[wanted.device ?? "pc"].name,
					wanted.window && `${wanted.window.width} × ${wanted.window.height}`,
					wanted.variant && `variant ${wanted.variant}`,
					wanted.page,
					wanted.situation,
					wanted.part && `only ${wanted.part}`,
					wanted.actions?.join(", "),
					wanted.click?.length && `after a click on ${wanted.click.join(", ")}`,
				].filter(Boolean);
				return `Picture ${index + 1}: ${about.join(", ")}${isEmpty ? ". **Nothing is on screen**" : ""}${inShort(events)}`;
			})
			.join("\n"),
		stepping.length > 0 &&
			`**This motion will step in the game**, because Roblox draws it on whole pixels:\n${stepping.map((one) => `- ${one}`).join("\n")}\nThe guide says how to make it glide.`,
		notes.length > 0 &&
			`Not real here, which only matters if it's missing on screen:\n${notes
				.slice(0, 25)
				.map((note) => `- ${note.split("\n")[0]}`)
				.join("\n")}`,
		lost.length > 0 &&
			`**These pictures didn't load,** and show as pink stripes or not at all: ${lost.slice(0, 20).join(", ")}. An uploaded one may belong to someone else. A file needs its path from the Project's folder, and has to be PNG, JPEG or WebP.`,
		guessed.length > 0 &&
			`Nobody knows the real size of these pictures, so they may be cut wrong: ${guessed.slice(0, 20).join(", ")}. Measure them once with design_pictures.`,
	]
		.filter(Boolean)
		.join("\n\n");
}

/** How agents work on Designs. The files themselves they write with their own tools. */
export function designTools(
	room: DesignRoom,
	project: Project,
	/** Runs Luau in the game's Studio that only looks. */
	read: (code: string, seconds: number) => Promise<string>,
	/** The Thread the user knows the agent by. */
	threadId?: string,
): AgentTool[] {
	const { designs, sources, stills } = room;
	return [
		defineTool({
			name: "design_list",
			rare: "shows the game interfaces designed in this app, their variants and open comments, and whether there's a design kit",
			description:
				"Shows the Designs of this Project, their variants and open comments, and whether it has a design kit. Start here for anything about how the game's interface looks.",
			input: {},
			run: async () => {
				const [all, hasKit] = [
					await designs.list(project),
					designs.hasKit(project),
				];
				const own = all.filter(({ id }) => id !== PIECES);
				return [
					hasKit
						? "This Project has a design kit. Read it with design_kit before you design."
						: NO_KIT,
					own.length > 0
						? own.map(describeDesign).join("\n")
						: "There are no Designs yet.",
					`They're folders in ${DESIGNS}. design_guide says how to write one.`,
				].join("\n\n");
			},
		}),
		defineTool({
			name: "design_guide",
			rare: "says how to write the files of a Design or a design kit",
			description:
				"Says how the files of a Design and of the design kit are written, and what works in them. Read it once before you write or change any.",
			input: {},
			run: async () => guide.trim(),
		}),
		defineTool({
			name: "design_kit",
			rare: "reads the rules, colors, fonts and pieces every interface of this game shares",
			description:
				"Reads the Project's design kit: its rules, colors, fonts and ready pieces, with pictures of the Designs the user decided on. Read it before you design or build any interface for this game, and follow it.",
			input: {},
			run: async () => {
				const kit = await designs.kit(project);
				if (!kit) return NO_KIT;
				const pictures = await Promise.all(
					kit.screens.slice(0, 6).map(({ id }) => designs.screen(project, id)),
				);
				return {
					text: describeKit(kit),
					pictures: pictures
						.filter((picture) => picture !== null)
						.map((picture) => ({
							mediaType: "image/jpeg",
							data: picture.toString("base64"),
						})),
				};
			},
		}),
		defineTool({
			name: "design_look",
			rare: "runs a Design and takes pictures of it in several situations and screen sizes",
			description:
				"Runs a Design outside Roblox and takes pictures of it, and tells you its errors, what it offers to set, and what was clicked or sent. It takes a few seconds. Put every situation, device and variant you want to see into one call. The user sees the pictures too.",
			input: {
				design,
				shots: z
					.array(
						z.object({
							variant: z.string().max(61).optional(),
							device: z.enum(devices).optional().describe("PC if left out."),
							window: z
								.object({
									width: z.number().int().min(320).max(5120),
									height: z.number().int().min(240).max(2880),
								})
								.optional()
								.describe(
									"The exact size of the game's window in pixels, such as 2560 × 1080. The device then only says whether it's touch.",
								),
							page: z
								.string()
								.max(200)
								.optional()
								.describe("One of its pages. The first if left out."),
							situation: z.string().max(200).optional().describe("Its name."),
							set: z
								.record(
									z.string(),
									z.union([z.string(), z.number(), z.boolean()]),
								)
								.optional()
								.describe("Controls by their id, on top of the situation."),
							actions: z.array(z.string().max(200)).max(6).optional(),
							click: z
								.array(z.string().max(200))
								.max(6)
								.optional()
								.describe("Texts on screen to click on, in order."),
							part: z
								.string()
								.max(200)
								.optional()
								.describe("Only this part, up close."),
							wait: z
								.number()
								.min(0)
								.max(10)
								.optional()
								.describe(
									"Seconds before the picture. 1.2 if left out, which is after most entrances.",
								),
						}),
					)
					.min(1)
					.max(8)
					.optional()
					.describe("One picture of the chosen variant on a PC if left out."),
			},
			run: async (input) => {
				const found = await designs.find(project, input.design);
				const shots: Wanted[] = input.shots ?? [{}];
				for (const { variant } of shots) {
					if (variant && !found.variants.some(({ id }) => id === variant)) {
						throw new Error(
							`“${found.id}” has no variant “${variant}”. It has: ${found.variants.map(({ id }) => id).join(", ") || "none"}.`,
						);
					}
				}
				const look = await stills.look(project, found.id, shots);
				return {
					text: describeLook(found.id, look),
					pictures: look.pictures,
					isFailure: look.info === null,
				};
			},
		}),
		defineTool({
			name: "design_pictures",
			rare: "measures the game's uploaded pictures, so Designs cut them right",
			description:
				"Finds out the real size of every picture the game uses, and keeps it in the Project. Roblox only gives out smaller copies, so without it, sprite sheets and stretched borders are cut wrong in Designs. It asks Studio only for pictures nobody measured yet, about 15 a second, and says so right away when all of them are known.",
			input: {},
			run: async () => {
				const { all, elsewhere, missing } = await sources.unmeasured(project);
				await sources.keepSizes(project, elsewhere);
				if (missing.length === 0) {
					return `All ${count(all.length, "picture")} of the game are measured already. The sizes are in ${KIT}/pictures.json.`;
				}
				const { measured, failed } = await measurePictures(
					missing,
					read,
					(sizes) => sources.keepSizes(project, sizes),
				);
				const left = missing.length - measured - failed;
				return [
					`Measured ${count(measured, "picture")}. The sizes are in ${KIT}/pictures.json, for everyone who gets this Project.`,
					all.length > missing.length &&
						`${all.length - missing.length} were known already.`,
					failed > 0 &&
						`${failed} ids can't be loaded. Most of them are sounds, models or animations, and the rest are pictures that belong to someone else. Nobody asks for them again.`,
					left > 0 && `${left} are left. Run this again for those.`,
				]
					.filter(Boolean)
					.join(" ");
			},
		}),
		defineTool({
			name: "design_comments",
			rare: "reads what the user wrote on a Design, and says how far you are with it",
			description:
				"Reads the comments the user put on a Design, each with the element, the file and line that makes it, its page, and what the Design was set to. The user sees the status of each one, so keep it true: working right before you begin with it, waiting when you can't go on without the user, done when it's done, and todo for one you leave. Without `set`, it only reads.",
			input: {
				design,
				set: z
					.array(
						z.object({
							id: z.string(),
							status: z.enum(commentStatuses),
							note: z
								.string()
								.trim()
								.max(500)
								.optional()
								.describe(
									"One sentence for the user: what you changed when it's done, or what you need from them when it's waiting.",
								),
						}),
					)
					.max(50)
					.optional(),
			},
			run: async ({ design: id, set = [] }) => {
				for (const { id: commentId, status, note } of set) {
					if (!note && (status === "done" || status === "waiting")) {
						throw new Error(
							`The comment ${commentId} needs a note for “${status}”: ${status === "done" ? "what you changed" : "what you need from the user"}. Nothing after it was set.`,
						);
					}
					await designs.changeComment(project, {
						design: id,
						commentId,
						status,
						note: note ?? "",
						threadId: status === "todo" ? undefined : threadId,
					});
				}
				const all = await designs.comments(project, id);
				const open = all.filter(({ status }) => status !== "done");
				if (open.length === 0) {
					return `“${id}” has no open comments. ${all.length} done so far.`;
				}
				return `${set.length > 0 ? `Changed ${count(set.length, "comment")}.\n\n` : ""}Open comments on “${id}”:\n\n${open.map(describeDesignComment).join("\n\n")}`;
			},
		}),
	];
}
