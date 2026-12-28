import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import {
	ANTIGRAVITY_IMAGES,
	type Attachment,
	CODEX_IMAGES,
	GOOGLE_IMAGES,
	type ImageModel,
	type ImageModels,
	isOnPlan,
	RECOMMENDED_IMAGES,
} from "@kubyx-studio/api/contract";
import { z } from "zod";
import { type AgentTool, defineTool, type ToolResult } from "../agents/agent";
import { withPictures } from "../agents/app-tools";
import { isInside, shortPath } from "../files";
import { ANTIGRAVITY_CAN } from "./antigravity";
import { type ImageBill, type Images, sumOf, toCosts } from "./images";
import { endingOf } from "./media";
import type { MadePicture } from "./openrouter";

export type ImageToolHost = {
	images: Images;
	projectId: string;
	folder: string;
	/** The Thread the user started. What's chosen there counts for its Delegates too. */
	threadId: string;
	/** Another agent gave it the work, so it never asks the user. */
	isDelegate: boolean;
	/** The user is away. */
	isAlone(): boolean;
	models(): Promise<ImageModels>;
	/** What the user set for all Threads, or an empty text. */
	standard(): string;
	setStandard(model: string): Promise<void>;
	/** Shows the user what can make them. Null when they didn't choose. */
	ask(wanted: {
		title: string;
		prompt: string;
		references: Attachment[];
		count: number;
		facts: string[];
	}): Promise<{ model: string; isStandard: boolean } | null>;
	/** A picture from this conversation or this PC, kept by the app. Null when it isn't one. */
	reference(
		name: string,
	): Promise<(Attachment & MadePicture & { path: string }) | null>;
	keep(pictures: MadePicture[]): Promise<{ id: string; path: string }[]>;
};

/** An agent's view of a picture has a limit, and a huge one would only cost room. */
const MAX_SHOWN = 4_500_000;

export const dollars = (usd: number) =>
	`$${usd >= 1 ? usd.toFixed(2) : usd.toFixed(4).replace(/0{1,2}$/, "")}`;

export function describePrice({
	price,
	average,
}: Pick<ImageModel, "price" | "average">) {
	const said = !price
		? "price unknown"
		: price.unit === "token"
			? `${dollars(price.usd * 1e6)} per million tokens`
			: `from ${dollars(price.usd)} per ${price.unit}`;
	return average === null
		? said
		: `${said}, ${dollars(average)} per picture so far`;
}

const line = ({ id, name, ...model }: ImageModel) =>
	`- ${id}: ${name}, ${describePrice(model)}. References: ${model.maxReferences || "none"}.${
		model.resolutions.length > 0
			? ` Resolutions: ${model.resolutions.join(", ")}.`
			: ""
	}${model.qualities.length > 0 ? ` Qualities: ${model.qualities.join(", ")}.` : ""}${model.canBeTransparent ? " Can be transparent." : ""}${id === RECOMMENDED_IMAGES ? " Recommended." : ""}`;

/** "icons/coin.png", then "icons/coin-2.png". Nothing is ever overwritten. */
export function freePath(path: string, taken = existsSync) {
	const ending = extname(path);
	const base = path.slice(0, path.length - ending.length);
	let free = path;
	for (let count = 2; taken(free); count++) free = `${base}-${count}${ending}`;
	return free;
}

async function save(
	folder: string,
	to: string,
	pictures: MadePicture[],
): Promise<string[]> {
	const wanted = resolve(folder, to);
	if (!isInside(folder, wanted)) {
		throw new Error("`save_to` has to be inside of the Project.");
	}
	const saved: string[] = [];
	for (const { mediaType, data } of pictures) {
		// What it really is counts, not what it was called.
		const base = wanted.replace(/\.(png|jpe?g|webp|gif)$/i, "");
		const path = freePath(`${base}.${endingOf(mediaType)}`);
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, Buffer.from(data, "base64"));
		saved.push(shortPath(folder, path));
	}
	return saved;
}

export function imageTools(host: ImageToolHost): AgentTool[] {
	const { images, threadId, projectId } = host;
	const isUsable = (
		{ hasCodex, hasAntigravity, hasGoogleKey, hasKey, models }: ImageModels,
		id: string,
	) =>
		id === CODEX_IMAGES
			? hasCodex
			: id === ANTIGRAVITY_IMAGES
				? hasAntigravity
				: id === GOOGLE_IMAGES
					? hasGoogleKey
					: hasKey && models.some((model) => model.id === id);
	/** What the user chose for this Thread, or for all of them. */
	const chosen = () =>
		images.chosen(threadId) ?? (host.standard() || undefined);

	const ask = async (wanted: Parameters<ImageToolHost["ask"]>[0]) => {
		if (host.isDelegate) {
			throw new Error(
				"Nobody chose yet what makes the pictures of this Thread. You can't ask the user: end your turn and tell the agent you work for to call image_choose, then go on.",
			);
		}
		if (host.isAlone()) {
			// It's part of their plan. Money is only spent on what they chose themselves.
			if ((await host.models()).hasCodex) return CODEX_IMAGES;
			throw new Error(
				"The user is away and never chose what makes pictures. Go on without them, and say so at the end.",
			);
		}
		const answer = await host.ask(wanted);
		if (!answer) {
			throw new Error(
				"The user didn't choose what makes the pictures. If they sent a message, follow it. Otherwise go on without pictures.",
			);
		}
		await images.choose(threadId, answer.model);
		if (answer.isStandard) await host.setStandard(answer.model);
		return answer.model;
	};

	return [
		defineTool({
			name: "image_generate",
			rare: "makes pictures from a description and reference pictures: icons, thumbnails, textures, decals, concept art, also changes to a picture",
			description: `Makes pictures, or changes one you give as a reference. The user chooses once in each Thread what makes them: Codex or Antigravity on their plan, or Nano Banana 3 from Google or a model on OpenRouter, which cost money for each picture. The app asks them by itself with the first call, so never ask in a message.

Load the skill “images” with kubyx_skill before the first one. It says how to write the prompt and how to keep it cheap.

You see the pictures, and so does the user, right in the conversation. Give back what it cost only when they ask.`,
			input: {
				title: z
					.string()
					.trim()
					.min(1)
					.max(80)
					.describe(
						"What's on it, in a few words, in the language of the app.",
					),
				prompt: z.string().trim().min(1).max(20_000),
				references: z
					.array(z.string().max(1000))
					.max(16)
					.optional()
					.describe(
						"Pictures it goes by, or the one to change: paths of files, the ids this tool gave back, or the names of pictures the user sent here, such as “Image 1”. Say in the prompt what each one is for, in this order.",
					),
				aspect: z
					.string()
					.regex(/^\d+:\d+$/)
					.optional()
					.describe("Such as 1:1, 16:9 or 9:16."),
				resolution: z
					.string()
					.max(10)
					.optional()
					.describe(
						"Such as 512, 1K, 2K or 4K. Larger costs more. 1K is enough for almost everything in Roblox.",
					),
				quality: z
					.enum(["low", "medium", "high"])
					.optional()
					.describe("Low for drafts. Only some models have it."),
				transparent: z
					.boolean()
					.optional()
					.describe("Without a background. Only some models can."),
				count: z
					.number()
					.int()
					.min(1)
					.max(4)
					.optional()
					.describe("Several of the same prompt. Each one costs."),
				save_to: z
					.string()
					.max(500)
					.optional()
					.describe(
						"Where it goes in the Project, such as assets/icons/coin.png. Never overwrites. Left out, the app keeps it and gives you its path, which is right for drafts.",
					),
			},
			run: async ({
				title,
				prompt,
				references: names = [],
				save_to: to,
				count = 1,
				...how
			}): Promise<ToolResult> => {
				if (to && !isInside(host.folder, resolve(host.folder, to))) {
					throw new Error("`save_to` has to be inside of the Project.");
				}
				const references = await Promise.all(
					names.map(async (name) => {
						const found = await host.reference(name);
						if (!found) {
							throw new Error(
								`“${name}” isn't a picture. References are PNG, JPEG, WebP or GIF files, ids of pictures, or names of pictures in this Thread.`,
							);
						}
						return found;
					}),
				);
				const facts = [
					how.aspect,
					how.resolution,
					how.quality,
					how.transparent && "transparent",
				].filter((one) => typeof one === "string");
				const known = chosen();
				const model =
					known && isUsable(await host.models(), known)
						? known
						: await ask({
								title,
								prompt,
								count,
								facts,
								references: references.map(({ id, name }) => ({ id, name })),
							});
				const { pictures, cost, notes } = await images.make(
					{
						...how,
						model,
						prompt,
						count,
						references,
						folder: host.folder,
						signal: new AbortController().signal,
					},
					{ projectId, threadId, title },
				);
				const kept = await host.keep(pictures);
				const files = to
					? await save(host.folder, to, pictures)
					: kept.map(({ path }) => path);
				const shown = pictures.filter(({ data }) => data.length <= MAX_SHOWN);
				const text = JSON.stringify({
					model,
					...(model === CODEX_IMAGES
						? { on_the_codex_plan: true }
						: model === ANTIGRAVITY_IMAGES
							? { on_the_google_plan: true }
							: { cost_usd: cost }),
					files,
					ids: kept.map(({ id }) => id),
					...(references.length > 0 && {
						reference_ids: references.map(({ id }) => id),
					}),
					...(shown.length < pictures.length && {
						too_large_to_show: "Look at the files instead.",
					}),
					...(notes.length > 0 && { notes }),
				});
				return {
					text: withPictures(
						text,
						kept.map(({ id }) => id),
					),
					pictures: shown,
				};
			},
		}),
		defineTool({
			name: "image_models",
			rare: "what can make pictures, with prices and what each can do",
			description:
				"Lists what can make pictures: Codex and Antigravity on the user's plans, Nano Banana 3 with a key from Google AI Studio, and the models on OpenRouter with their prices, how many references they take, and their resolutions. Says what's chosen in this Thread.",
			input: {
				search: z
					.string()
					.max(100)
					.optional()
					.describe("Only models with this in their name, such as “flux”."),
			},
			run: async ({ search = "" }) => {
				const all = await host.models();
				const found = all.models.filter(({ id, name }) =>
					`${id} ${name}`.toLowerCase().includes(search.toLowerCase()),
				);
				return [
					`Chosen in this Thread: ${chosen() ?? "nothing yet. The app asks the user with the first image_generate"}.`,
					all.hasCodex
						? `- ${CODEX_IMAGES}: Codex, on the user's plan, without extra cost. It counts towards their Codex limit.`
						: "Codex isn't signed in.",
					all.hasAntigravity
						? `- ${ANTIGRAVITY_IMAGES}: Google's Antigravity with Nano Banana, on the user's Google plan, without extra cost. It counts towards their limit there. References: ${ANTIGRAVITY_CAN.maxReferences}. Aspects: ${ANTIGRAVITY_CAN.aspects.join(", ")}. About 1K, always a JPEG, never transparent.`
						: "Antigravity's “agy” isn't installed or signed in.",
					all.hasGoogleKey
						? `${line(all.google)} Aspects: ${all.google.aspects.join(", ")}. Straight from Google, paid with the user's own key.${images.googleKey?.isUsedUp ? " Its spending limit is reached, so it can't be used until the user resets it in the settings." : ""}`
						: "There's no key from Google AI Studio in the settings.",
					all.hasKey
						? ""
						: "There's no OpenRouter key in the settings, so these can't be used yet:",
					...found.map(line),
				]
					.filter(Boolean)
					.join("\n");
			},
		}),
		defineTool({
			name: "image_choose",
			rare: "changes what makes the pictures of this Thread, or lets the user choose again",
			description:
				"What makes the pictures of this Thread from now on, also those of your Delegates. With `model` only when the user named one. Without it, they choose from a list with prices. Call it before you hand picture work to a Delegate, because those can't ask.",
			input: {
				model: z
					.string()
					.max(200)
					.optional()
					.describe(
						"`codex`, `antigravity`, `google-ai-studio`, or an id from image_models.",
					),
				why: z
					.string()
					.trim()
					.max(120)
					.optional()
					.describe("What the pictures are for, in a few words."),
			},
			run: async ({ model, why }) => {
				if (host.isDelegate) {
					throw new Error(
						"Only the agent you work for can change this. Tell it in your last message.",
					);
				}
				if (!model) {
					const next = await ask({
						title: why ?? "",
						prompt: "",
						references: [],
						count: 1,
						facts: [],
					});
					return `Chosen: ${next}`;
				}
				const all = await host.models();
				if (!isUsable(all, model)) {
					throw new Error(
						model === GOOGLE_IMAGES
							? "There's no key from Google AI Studio yet. The user puts it into the settings, under Images."
							: !isOnPlan(model) && !all.hasKey
								? "There's no OpenRouter key yet. The user puts it into the settings, under Images."
								: `“${model}” can't be used. Look at image_models.`,
					);
				}
				await images.choose(threadId, model);
				return `Chosen: ${model}`;
			},
		}),
		defineTool({
			name: "image_costs",
			rare: "what pictures cost so far",
			description:
				"What the pictures cost, as OpenRouter billed them and by Google's price list: in this Thread, in this Project, today, this month and in all, by model, and what's left on the user's key.",
			input: {},
			run: async () => {
				const key = await images.refreshKey();
				const google = images.googleKey;
				const { today, month, all, models } = toCosts(images.bills());
				const part = (fits: (bill: ImageBill) => boolean) => {
					const bills = images.bills(fits);
					return `${dollars(sumOf(bills))} for ${bills.reduce((sum, { pictures }) => sum + pictures, 0)} pictures`;
				};
				const own = images.bills((bill) => bill.threadId === threadId);
				return [
					`This Thread: ${part((bill) => bill.threadId === threadId)}`,
					...own
						.slice(-20)
						.map(
							({ title, model, cost, pictures }) =>
								`  - ${title}: ${model}, ${pictures}, ${cost === null ? "cost unknown" : dollars(cost)}`,
						),
					`This Project: ${part((bill) => bill.projectId === projectId)}`,
					`Everything: ${dollars(today)} today, ${dollars(month)} this month, ${dollars(all)} in all`,
					...models.map(
						({ model, pictures, cost }) =>
							`  - ${model}: ${pictures} pictures, ${isOnPlan(model) ? "on the plan" : dollars(cost)}`,
					),
					key
						? `Left on the OpenRouter key: ${key.remaining === null ? "no limit set" : dollars(key.remaining)}${key.problem ? ` (${key.problem})` : ""}`
						: "No OpenRouter key.",
					google
						? `Google's key: ${dollars(google.spent)} of its spending limit of ${dollars(google.limit)} used. It stops at 90 %, and only the user can reset it.`
						: "No key from Google AI Studio.",
				].join("\n");
			},
		}),
	];
}

/** Where a picture is that a path or a name stands for. */
export const pathIn = (folder: string, name: string) =>
	resolve(folder, name.startsWith("~") ? join(folder, name.slice(1)) : name);
