import { GOOGLE_IMAGES, type ImageModel } from "@kubyx-studio/api/contract";
import { mediaTypeOf } from "./media";
import type { MadePicture } from "./openrouter";

// Nano Banana 3 straight from Google, with the user's own key from AI Studio:
// https://ai.google.dev/gemini-api/docs/image-generation

const API = "https://generativelanguage.googleapis.com/v1beta";
const MODEL = "gemini-nano-banana-3";
/** The shape of the answers. Google changes it with this date. */
const REVISION = "2026-05-20";
/** 8K takes minutes. */
const LONGEST = 6 * 60_000;
const ANSWERS_WITHIN = 15_000;

/** In dollars for a million tokens: https://ai.google.dev/gemini-api/docs/pricing */
const PRICES = { input: 1.5, text: 7.5, image: 30 };

/** What one picture costs by its size, before Google says the tokens. */
const SIZES: Record<string, number> = {
	"1K": 0.0336,
	"2K": 0.0504,
	"4K": 0.113,
	"8K": 0.3402,
};
export const guessCost = (resolution = "1K") =>
	SIZES[resolution.toUpperCase()] ?? SIZES["8K"] ?? 0;

export const googleModel: ImageModel = {
	id: GOOGLE_IMAGES,
	name: "Nano Banana 3",
	maker: "Google",
	about: "Straight from Google, with a key from AI Studio.",
	madeAt: 0,
	price: { usd: 0.0336, unit: "image" },
	average: null,
	maxReferences: 14,
	maxImages: 1,
	resolutions: ["1K", "2K", "4K", "8K"],
	aspects: [
		"1:1",
		"2:3",
		"3:2",
		"3:4",
		"4:3",
		"4:5",
		"5:4",
		"9:16",
		"16:9",
		"21:9",
		"1:4",
		"4:1",
		"1:8",
		"8:1",
	],
	qualities: [],
	canBeTransparent: true,
};

type Failure = {
	error?: {
		message?: string;
		status?: string;
		details?: { reason?: string }[];
	};
};

/** The key itself is the problem, so every other picture would fail too. */
export class KeyProblem extends Error {}

/** What went wrong, for the agent and the user. */
export function describeGoogleFailure(status: number, body: unknown): Error {
	// Some of its addresses put the error into a list.
	const { error } = ((Array.isArray(body) ? body[0] : body) ?? {}) as Failure;
	const said = error?.message ?? "";
	const isWrong =
		error?.details?.some(({ reason }) => reason === "API_KEY_INVALID") ||
		/API key (not valid|expired)/i.test(said);
	if (isWrong || status === 401) {
		return new KeyProblem(
			"Google doesn’t accept the key. Make a new one in AI Studio, and put it into the settings, under Images. One that was just made can take a minute.",
		);
	}
	if (status === 403) {
		return new KeyProblem(
			`Google doesn’t let this key make pictures.${said ? ` It says: ${said}` : ""}`,
		);
	}
	if (status === 402 || /credits? (are|is) depleted/i.test(said)) {
		return new Error(
			"The credit on Google AI Studio is used up. The key itself is fine: the user can add credit on aistudio.google.com/billing, or choose something else with image_choose.",
		);
	}
	if (/free.?tier|limit: 0\b|billing|prepay|credit/i.test(said)) {
		return new Error(
			`Nano Banana 3 isn’t free on Google’s API. The project of the key needs billing or credit, which the user can set up in AI Studio. Google says: ${said.slice(0, 400)}`,
		);
	}
	if (status === 429) {
		return new Error(
			`The key makes too many pictures at once, or reached its limit. Try again in a minute, with fewer.${said ? ` Google says: ${said.slice(0, 300)}` : ""}`,
		);
	}
	if (status === 503) {
		return new Error("Google is busy. Try again in a moment.");
	}
	return new Error(
		`Google said no (${status})${said ? `: ${said.slice(0, 500)}` : "."}`,
	);
}

async function ask<Answer>(
	path: string,
	{ key, body, signal }: { key: string; body?: unknown; signal: AbortSignal },
): Promise<Answer> {
	const response = await fetch(`${API}${path}`, {
		method: body ? "POST" : "GET",
		headers: {
			"x-goog-api-key": key,
			"Api-Revision": REVISION,
			...(body !== undefined && { "Content-Type": "application/json" }),
		},
		...(body !== undefined && { body: JSON.stringify(body) }),
		redirect: "error",
		signal,
	});
	const answer: unknown = await response.json().catch(() => ({}));
	if (!response.ok) throw describeGoogleFailure(response.status, answer);
	return answer as Answer;
}

/** Costs nothing: it only looks the model up. Whether there's billing shows with the first picture. */
export async function checkGoogleKey(key: string) {
	await ask(`/models/${MODEL}`, {
		key,
		signal: AbortSignal.timeout(ANSWERS_WITHIN),
	});
}

export type GoogleAnswer = {
	steps?: {
		type?: string;
		content?: { type?: string; data?: string; text?: string }[];
	}[];
	usage?: {
		total_input_tokens?: number;
		total_output_tokens?: number;
		total_thought_tokens?: number;
		output_tokens_by_modality?: { modality?: string; tokens?: number }[];
	};
};

/** Google only says the tokens, so this is what they cost by its price list. */
export function costOf({ usage }: GoogleAnswer): number | null {
	if (!usage) return null;
	const images = (usage.output_tokens_by_modality ?? [])
		.filter(({ modality }) => modality === "image")
		.reduce((sum, { tokens = 0 }) => sum + tokens, 0);
	if (images === 0) return null;
	const words =
		Math.max(0, (usage.total_output_tokens ?? images) - images) +
		(usage.total_thought_tokens ?? 0);
	return (
		((usage.total_input_tokens ?? 0) * PRICES.input +
			words * PRICES.text +
			images * PRICES.image) /
		1e6
	);
}

/** The finished picture, which comes last. */
export function pictureOf({ steps = [] }: GoogleAnswer): MadePicture {
	const content = steps
		.filter(({ type }) => type === "model_output")
		.flatMap(({ content = [] }) => content);
	const data = content.findLast(
		({ type, data }) => type === "image" && data,
	)?.data;
	if (data) return { mediaType: mediaTypeOf(data), data };
	const said = content
		.flatMap(({ text }) => text ?? [])
		.join(" ")
		.trim();
	throw new Error(
		`Google made no picture. Try other words.${said ? ` It says: ${said.slice(0, 400)}` : ""}`,
	);
}

export async function googlePicture(
	key: string,
	{
		prompt,
		references,
		aspect,
		resolution,
		transparent,
		signal,
	}: {
		prompt: string;
		references: MadePicture[];
		aspect?: string;
		resolution?: string;
		transparent?: boolean;
		signal: AbortSignal;
	},
): Promise<{ pictures: MadePicture[]; cost: number }> {
	const answer = await ask<GoogleAnswer>("/interactions", {
		key,
		signal: AbortSignal.any([signal, AbortSignal.timeout(LONGEST)]),
		body: {
			model: MODEL,
			input: [
				{ type: "text", text: prompt },
				...references.map(({ mediaType, data }) => ({
					type: "image",
					mime_type: mediaType,
					data,
				})),
			],
			response_format: {
				type: "image",
				image_size: resolution ?? "1K",
				...(aspect && { aspect_ratio: aspect }),
				...(transparent && {
					background: "transparent",
					mime_type: "image/png",
				}),
			},
			// The app keeps the picture. Google doesn't have to.
			store: false,
		},
	});
	return {
		pictures: [pictureOf(answer)],
		cost: costOf(answer) ?? guessCost(resolution),
	};
}
