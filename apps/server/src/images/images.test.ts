import { expect, test } from "bun:test";
import { join } from "node:path";
import { toAppAction, withAppResult, withPictures } from "../agents/app-tools";
import {
	ANTIGRAVITY_CAN,
	describeProblem,
	fullAgainAt,
	pictureIn,
	Refused,
	resetText,
	toGoogleWindows,
	toOrder,
	untilAllowed,
} from "./antigravity";
import { fitTo, toCosts } from "./images";
import { mediaTypeOf } from "./media";
import { describeFailure, priceOf, toImageModel } from "./openrouter";
import { describePrice, freePath } from "./tools";

test("the price is the one of a picture of about 1K", () => {
	const image = (cost_usd: number, variant?: string) => ({
		billable: "output_image",
		unit: "image",
		cost_usd,
		variant,
	});
	expect(priceOf([image(0.13), image(0.17, "4k")])?.usd).toBe(0.13);
	expect(
		priceOf([image(0.008, "768"), image(0.009, "1k"), image(0.036, "4k")])?.usd,
	).toBe(0.009);
	expect(priceOf([image(0.04, "low_1k"), image(0.06, "low_2k")])?.usd).toBe(
		0.04,
	);
	expect(
		priceOf([
			{ billable: "input_text", unit: "token", cost_usd: 1 },
			{ billable: "output_image", unit: "token", cost_usd: 0.00003 },
		]),
	).toEqual({ usd: 0.00003, unit: "token" });
	expect(priceOf([])).toBeNull();
	expect(
		describePrice({ price: { usd: 0.00003, unit: "token" }, average: 0.0336 }),
	).toBe("$30.00 per million tokens, $0.0336 per picture so far");
});

const banana = toImageModel(
	{
		id: "google/gemini-nano-banana-3",
		name: "Google: Nano Banana 3",
		description: "It makes pictures. It does more.",
		created: 1796749366,
		supported_parameters: {
			resolution: { type: "enum", values: ["1K", "2K"] },
			aspect_ratio: { type: "enum", values: ["1:1", "16:9"] },
			background: { type: "enum", values: ["auto", "transparent"] },
			n: { type: "range", min: 1, max: 1 },
			input_references: { type: "range", min: 0, max: 14 },
		},
	},
	null,
);

test("a model says what it can do", () => {
	expect(banana).toMatchObject({
		name: "Nano Banana 3",
		maker: "Google",
		about: "It makes pictures.",
		maxReferences: 14,
		maxImages: 1,
		canBeTransparent: true,
	});
});

test("what a model doesn't know is left out, and the agent hears it", () => {
	const { how, notes } = fitTo(banana, {
		aspect: "16:9",
		resolution: "2k",
		quality: "low",
		transparent: true,
	});
	expect(how).toEqual({
		aspect: "16:9",
		resolution: "2K",
		quality: undefined,
		transparent: true,
	});
	expect(notes).toHaveLength(1);
	expect(notes[0]).toContain("quality");
});

test("Antigravity only gives a picture from its own conversation", () => {
	const id = "1336d9c2-7606-46be-ba10-d3f73798f5c5";
	const path = join("brain", id, "sword.jpg");
	const answer = { conversation_id: id, structured_output: { path } };
	expect(pictureIn(answer)).toBe(path);
	expect(() =>
		pictureIn({ ...answer, structured_output: { path: join("a", "b.jpg") } }),
	).toThrow("didn't make a picture");
	expect(() =>
		pictureIn({ ...answer, structured_output: { path: "", error: "429" } }),
	).toThrow("limit");
	expect(describeProblem("authentication required")).toContain("sign in");
});

test("says when pictures can be made again", () => {
	const now = new Date(2026, 11, 27, 21, 37).getTime();
	const at = fullAgainAt("Your quota will reset after 3h56m14s.: (429)", now);
	expect(resetText(at ?? 0, now)).toBe("01:33, in 3 h 56 min");
	expect(fullAgainAt("reset after 45m", now)).toBe(now + 45 * 60_000);
	expect(fullAgainAt("quota exceeded, reset after a while", now)).toBeNull();
});

test("a picture Google refuses is tried again, and other problems aren't", async () => {
	const { signal } = new AbortController();
	const refused = {
		conversation_id: "a",
		structured_output: {
			// It names a folder even when there's no picture.
			path: "C:/Temp/kubyx-picture-1",
			error:
				"RESOURCE_EXHAUSTED (code 429): Your quota will reset after 3h56m14s.",
		},
	};
	let tries = 0;
	const attempt = async () => {
		tries += 1;
		return tries < 3 ? pictureIn(refused) : "made";
	};
	expect(await untilAllowed(attempt, signal, { every: 1, atMost: 500 })).toBe(
		"made",
	);
	expect(tries).toBe(3);
	const always = () => Promise.resolve().then(() => pictureIn(refused));
	await expect(
		untilAllowed(always, signal, { every: 5, atMost: 20 }),
	).rejects.toThrow("in 3 h 56 min");
	let others = 0;
	const broken = async () => {
		others += 1;
		throw new Error("No.");
	};
	await expect(untilAllowed(broken, signal, { every: 1 })).rejects.toThrow(
		"No.",
	);
	expect(others).toBe(1);
	const stopped = AbortSignal.timeout(20);
	await expect(
		untilAllowed(async () => {
			throw new Refused(null);
		}, stopped),
	).rejects.toThrow();
});

test("Antigravity hears the references in order, and what it can't do is said", () => {
	expect(toOrder("A coin", ["reference-1.png", "reference-2.jpg"])).toContain(
		"reference-1.png, reference-2.jpg",
	);
	expect(toOrder("A coin", [])).not.toContain("Reference");
	const { how, notes } = fitTo(ANTIGRAVITY_CAN, {
		aspect: "16:9",
		resolution: "4K",
		transparent: true,
	});
	expect(how.aspect).toBe("16:9");
	expect(notes).toHaveLength(2);
});

test("costs are added up by day, month and model", () => {
	const now = new Date(2026, 11, 27, 15);
	const bill = (at: Date, model: string, cost: number | null) => ({
		at: at.getTime(),
		projectId: "p",
		threadId: "t",
		title: "Coin",
		model,
		pictures: 2,
		cost,
	});
	const costs = toCosts(
		[
			bill(new Date(2026, 10, 30), "a", 1),
			bill(new Date(2026, 11, 2), "b", 0.5),
			bill(new Date(2026, 11, 27, 9), "a", 0.25),
			bill(new Date(2026, 11, 27, 9), "codex", 0),
			bill(new Date(2026, 11, 27, 9), "b", null),
		],
		now,
	);
	expect(costs).toMatchObject({ today: 0.25, month: 0.75, all: 1.75 });
	expect(costs.pictures).toBe(10);
	expect(costs.models.map(({ model }) => model)).toEqual(["a", "b", "codex"]);
});

test("problems say what to do", () => {
	expect(describeFailure(401, {})).toContain("settings");
	expect(
		describeFailure(403, {
			error: { metadata: { limit_source: "openrouter_key_limit" } },
		}),
	).toContain("limit of the OpenRouter key");
	expect(describeFailure(500, { error: { message: "Oops" } })).toBe(
		"OpenRouter said no (500): Oops",
	);
});

test("files are never overwritten, and pictures are known by their content", () => {
	const there = new Set([join("a", "coin.png"), join("a", "coin-2.png")]);
	expect(
		freePath(join("a", "coin.png"), (path) => there.has(String(path))),
	).toBe(join("a", "coin-3.png"));
	expect(mediaTypeOf("/9j/4AAQ")).toBe("image/jpeg");
	expect(mediaTypeOf("iVBORw0KGgo")).toBe("image/png");
});

test("its step shows the pictures, the model and the cost", () => {
	const action = toAppAction("image_generate", {
		title: "Coin icon",
		prompt: "A coin",
		aspect: "1:1",
		count: 2,
	});
	expect(action).toEqual({
		type: "picture",
		tool: "generate",
		about: "Coin icon",
		prompt: "A coin",
		facts: ["1:1", "2×"],
	});
	const output = withPictures(
		JSON.stringify({
			model: "google/gemini-nano-banana-3",
			cost_usd: 0.07,
			files: ["assets/coin.png"],
			ids: ["one", "two"],
			reference_ids: ["three"],
		}),
		["one", "two"],
	);
	expect(action && withAppResult(action, output)).toMatchObject({
		model: "google/gemini-nano-banana-3",
		cost: 0.07,
		files: ["assets/coin.png"],
		images: [
			{ id: "one", name: "Coin icon 1" },
			{ id: "two", name: "Coin icon 2" },
		],
		references: [{ id: "three", name: "Reference" }],
	});
});

test("Google's limits look like those of every plan", () => {
	const [weekly, other] = toGoogleWindows([
		{
			name: "Gemini Models",
			buckets: [
				{
					id: "gemini-weekly",
					window: "weekly",
					remaining_fraction: 0.9,
					reset_time: "2027-01-03T22:12:46Z",
				},
			],
		},
		{
			name: "Claude Models",
			buckets: [{ id: "claude-5h", window: "5h", remaining_fraction: 0 }],
		},
	]);
	expect(weekly).toMatchObject({ kind: "weekly", minutes: 10_080 });
	expect(weekly?.used).toBeCloseTo(0.1);
	expect(weekly?.model).toBeUndefined();
	expect(other).toMatchObject({
		kind: "session",
		used: 1,
		model: "Claude",
		resetsAt: null,
	});
});
