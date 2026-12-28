import { expect, test } from "bun:test";
import {
	costOf,
	describeGoogleFailure,
	guessCost,
	KeyProblem,
	pictureOf,
} from "./google-studio";
import { overLimit } from "./images";

const PNG = "iVBORw0KGgo=";

test("takes the finished picture, and says why there's none", () => {
	const image = (data: string) => ({ type: "image", data });
	expect(
		pictureOf({
			steps: [
				{ type: "thought", content: [image("draft")] },
				{ type: "model_output", content: [image("first"), image(PNG)] },
			],
		}),
	).toEqual({ mediaType: "image/png", data: PNG });
	expect(() =>
		pictureOf({
			steps: [
				{ type: "model_output", content: [{ type: "text", text: "I can't." }] },
			],
		}),
	).toThrow("I can't.");
});

test("counts what a picture costs by Google's price list", () => {
	const usage = {
		total_input_tokens: 1000,
		total_output_tokens: 1120,
		total_thought_tokens: 400,
		output_tokens_by_modality: [{ modality: "image", tokens: 1120 }],
	};
	expect(costOf({ usage })).toBeCloseTo(0.0336 + 0.0015 + 0.003, 6);
	expect(costOf({})).toBeNull();
	expect(guessCost("4k")).toBe(0.113);
	expect(guessCost()).toBe(0.0336);
});

test("tells a wrong key from a missing bill", () => {
	const wrong = describeGoogleFailure(400, [
		{ error: { message: "API key not valid.", details: [] } },
	]);
	expect(wrong).toBeInstanceOf(KeyProblem);
	// What Google really said to a key without credit.
	const empty = describeGoogleFailure(402, {
		error: {
			message: "Your prepayment credits are depleted. Please go to AI Studio",
			code: "payment_required",
		},
	});
	expect(empty).not.toBeInstanceOf(KeyProblem);
	expect(empty.message).toContain("add credit");
	const free = describeGoogleFailure(429, {
		error: { message: "Quota exceeded for free_tier_requests, limit: 0" },
	});
	expect(free).not.toBeInstanceOf(KeyProblem);
	expect(free.message).toContain("needs billing");
	expect(describeGoogleFailure(429, {}).message).toContain("Try again");
});

test("stops at 90 % of the spending limit, and never goes over it", () => {
	expect(overLimit(8.99, 0.03, 10)).toBeNull();
	expect(overLimit(9, 0.03, 10)).toContain("$9.00 of $10.00");
	// Four at 8K would, although there's still room for a small one.
	expect(overLimit(8.9, 4 * 0.3402, 10)).toContain("go over");
	expect(overLimit(8.9, 0.0336, 10)).toBeNull();
	expect(overLimit(0, 1.2, 1)).toContain("$1.00 left");
});
