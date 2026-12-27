import type { ImageModel, OpenRouterKey } from "@kubyx-studio/api/contract";
import { mediaTypeOf } from "./media";

// https://openrouter.ai/docs/guides/overview/multimodal/image-generation

const API = "https://openrouter.ai/api/v1";
/** Large pictures of slow models take minutes. */
const LONGEST = 6 * 60_000;
const ANSWERS_WITHIN = 15_000;
/** Prices rarely change. */
const FRESH = 60 * 60_000;

type Parameter = {
	type: string;
	values?: string[];
	min?: number;
	max?: number;
};
type Listed = {
	id: string;
	name: string;
	description?: string;
	created: number;
	supported_parameters?: Record<string, Parameter>;
};
type Price = {
	billable: string;
	unit: string;
	cost_usd: number;
	variant?: string;
};

/** What one picture of about 1K costs. Some models have a price for each size. */
export function priceOf(pricing: Price[] = []): ImageModel["price"] {
	const all = pricing.filter(({ billable }) => billable === "output_image");
	const price =
		all.find(({ variant }) => !variant) ??
		all.find(({ variant }) => /(^|_)1k$/.test(variant ?? "")) ??
		all[0];
	return price &&
		(price.unit === "image" ||
			price.unit === "megapixel" ||
			price.unit === "token")
		? { usd: price.cost_usd, unit: price.unit }
		: null;
}

export function toImageModel(
	{ id, name, description = "", created, supported_parameters = {} }: Listed,
	price: ImageModel["price"],
): ImageModel {
	const {
		resolution,
		aspect_ratio: aspect,
		quality,
		background,
		n,
		input_references: references,
	} = supported_parameters;
	const [maker, own] = name.includes(": ")
		? name.split(/: (.*)/s)
		: [id.split("/")[0], name];
	return {
		id,
		name: own ?? name,
		maker: maker ?? "",
		about: description.split(/(?<=\.)\s/)[0]?.slice(0, 300) ?? "",
		madeAt: created * 1000,
		price,
		average: null,
		maxReferences: references?.max ?? 0,
		maxImages: Math.max(1, n?.max ?? 1),
		resolutions: resolution?.values ?? [],
		aspects: aspect?.values ?? [],
		qualities: quality?.values ?? [],
		canBeTransparent: background?.values?.includes("transparent") ?? false,
	};
}

type Failure = {
	error?: {
		message?: string;
		metadata?: { limit_source?: string };
	};
};

/** What went wrong, for the agent and the user. */
export function describeFailure(status: number, body: Failure) {
	const said = body.error?.message ?? "";
	const source = body.error?.metadata?.limit_source;
	if (status === 401) {
		return "OpenRouter doesn’t accept the key anymore. Put a new one into the settings, under Images.";
	}
	if (status === 402 && source === "openrouter_in_flight_budget") {
		return "Too many pictures are being made at once for what’s left on OpenRouter. Try again in a moment, with fewer.";
	}
	if (status === 402) {
		return `OpenRouter says there isn’t enough credit for this. The user can add some on openrouter.ai, or choose a cheaper model.${said ? ` (${said})` : ""}`;
	}
	if (status === 403 && source === "openrouter_key_limit") {
		return "The limit of the OpenRouter key is used up. The user can raise it on openrouter.ai.";
	}
	if (status === 429) return "OpenRouter is busy. Try again in a moment.";
	return `OpenRouter said no (${status})${said ? `: ${said}` : "."}`;
}

async function ask<Answer>(
	path: string,
	{ key, body, signal }: { key?: string; body?: unknown; signal: AbortSignal },
): Promise<Answer> {
	const response = await fetch(`${API}${path}`, {
		method: body ? "POST" : "GET",
		headers: {
			...(key && { Authorization: `Bearer ${key}` }),
			...(body !== undefined && { "Content-Type": "application/json" }),
		},
		...(body !== undefined && { body: JSON.stringify(body) }),
		signal,
	});
	const answer = await response.json().catch(() => ({}));
	if (!response.ok) {
		throw new Error(describeFailure(response.status, answer as Failure));
	}
	return answer as Answer;
}

let known: { at: number; models: Promise<ImageModel[]> } | undefined;

async function readModels() {
	const { data } = await ask<{ data: Listed[] }>("/images/models", {
		signal: AbortSignal.timeout(ANSWERS_WITHIN),
	});
	const models = await Promise.all(
		data
			// The app and Roblox can't show drawings made of lines.
			.filter(({ id }) => !id.endsWith("-vector"))
			.map(async (model) => {
				const found = await ask<{ endpoints?: { pricing?: Price[] }[] }>(
					`/images/models/${model.id}/endpoints`,
					{ signal: AbortSignal.timeout(ANSWERS_WITHIN) },
				).catch(() => null);
				return toImageModel(model, priceOf(found?.endpoints?.[0]?.pricing));
			}),
	);
	return models.sort((a, b) => b.madeAt - a.madeAt);
}

/** Every model that makes pictures, the newest first. Nobody needs a key to see them. */
export function openRouterModels() {
	if (!known || Date.now() - known.at > FRESH) {
		const models = readModels();
		known = { at: Date.now(), models };
		models.catch(() => {
			known = undefined;
		});
	}
	return known.models;
}

export async function checkOpenRouterKey(key: string): Promise<OpenRouterKey> {
	const { data } = await ask<{
		data: {
			label: string;
			limit: number | null;
			limit_remaining: number | null;
		};
	}>("/key", { key, signal: AbortSignal.timeout(ANSWERS_WITHIN) });
	return {
		label: data.label,
		limit: data.limit,
		remaining: data.limit_remaining,
		problem: null,
	};
}

export type MadePicture = { mediaType: string; data: string };

export async function openRouterPictures(
	key: string,
	{
		model,
		prompt,
		count,
		references,
		signal,
		...how
	}: {
		model: string;
		prompt: string;
		count: number;
		references: MadePicture[];
		aspect?: string;
		resolution?: string;
		quality?: string;
		transparent?: boolean;
		signal: AbortSignal;
	},
): Promise<{ pictures: MadePicture[]; cost: number | null }> {
	const { data, usage } = await ask<{
		data?: { b64_json?: string; media_type?: string }[];
		usage?: { cost?: number };
	}>("/images", {
		key,
		signal: AbortSignal.any([signal, AbortSignal.timeout(LONGEST)]),
		body: {
			model,
			prompt,
			response_format: "b64_json",
			...(count > 1 && { n: count }),
			...(how.aspect && { aspect_ratio: how.aspect }),
			...(how.resolution && { resolution: how.resolution }),
			...(how.quality && { quality: how.quality }),
			...(how.transparent && { background: "transparent" }),
			...(references.length > 0 && {
				input_references: references.map(({ mediaType, data }) => ({
					type: "image_url",
					image_url: { url: `data:${mediaType};base64,${data}` },
				})),
			}),
		},
	});
	const pictures = (data ?? []).flatMap(({ b64_json: data }) =>
		data ? [{ mediaType: mediaTypeOf(data), data }] : [],
	);
	return { pictures, cost: usage?.cost ?? null };
}
