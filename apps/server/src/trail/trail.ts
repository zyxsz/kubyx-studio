import { type Trail, trailStates } from "@kubyx-studio/api/contract";
import { z } from "zod";
import { defineTool } from "../agents/agent";

// A Trail is where an agent is in what it does right now: a few steps, in order, which the user sees beside the
// conversation. The agent keeps it true, and the app reminds it when it forgets.

export const TRAIL = "trail_update";
/** More steps don't fit beside a conversation, and nobody reads them. */
const MOST = 8;
/** How many things an agent does before it's reminded. */
export const STALE_AFTER = 14;
/** How many it does without a Trail until it hears that there could be one. */
export const MISSED_AFTER = 18;

const words = (most: number) => z.string().trim().max(most);
export const trailInput = {
	title: words(80).min(1).describe("What all of it is for, in a few words."),
	steps: z
		.array(
			z.object({
				title: words(60)
					.min(1)
					.describe("What will be there afterwards, in two to six words."),
				state: z.enum(trailStates),
				note: words(90)
					.optional()
					.describe(
						"What it waits for, or what came out. Only when that's worth knowing.",
					),
			}),
		)
		.min(1)
		.max(MOST)
		.describe("All of them, in order, also those that didn't change."),
};
export type TrailInput = z.infer<z.ZodObject<typeof trailInput>>;

const isActive = (state: string) => state !== "todo" && state !== "done";
const plain = (title: string) =>
	title.toLowerCase().replace(/\s+/g, " ").trim();

/** The Trail with what the agent says now. A step keeps its times, also when it moved or got another name in its place. */
export function follow(
	before: Trail | null,
	{ title, steps }: TrailInput,
	now: number,
): Trail {
	const old = before?.steps ?? [];
	const left = new Set(old);
	const named = steps.map((step) => {
		const known = old.find(
			(one) => left.has(one) && plain(one.title) === plain(step.title),
		);
		if (known) left.delete(known);
		return known;
	});
	return {
		title,
		changedAt: now,
		steps: steps.map(({ title, state, note = "" }, index) => {
			const same = old[index];
			// It was renamed when nothing else took its place.
			const known =
				named[index] ??
				(old.length === steps.length && same && left.has(same)
					? same
					: undefined);
			const startedAt =
				state === "todo"
					? null
					: (known?.startedAt ?? (isActive(state) ? now : null));
			return {
				title,
				state,
				note,
				startedAt,
				endedAt: state === "done" ? (known?.endedAt ?? now) : null,
			};
		}),
	};
}

export const isOver = (trail: Trail) =>
	trail.steps.every(({ state }) => state === "done");

/** What the agent hears back, and later when the Trail seems to be forgotten. */
export function describe({ steps }: Trail) {
	const at = steps.findIndex(({ state }) => isActive(state));
	const step = steps[at];
	if (step) {
		return `The user sees step ${at + 1} of ${steps.length} as ${step.state}: “${step.title}”.`;
	}
	return steps.every(({ state }) => state === "done")
		? "The user sees that everything is done."
		: "No step has begun yet. Set the first one to planning or working as you begin it.";
}

export const remind = (trail: Trail) =>
	`(From the app: ${describe(trail)} If that's no longer true, call ${TRAIL} now. If it is, go on, and don't mention this.)`;

export const missed = `(From the app: the user can't see where you are, because there's no trail yet. If this is larger work and several parts of it are left, lay it out with ${TRAIL} now, with what's already done. If not, go on, and don't mention this.)`;

export const trailTool = (host: { update: (input: TrailInput) => Trail }) =>
	defineTool({
		name: TRAIL,
		description:
			"Shows the user the steps of what you're doing, beside the conversation, and which one you're at. Only for medium and large work with several real parts. Call it first of all then, and again whenever a step begins, waits or ends. Always send all steps, in the language of the app.",
		input: trailInput,
		run: async (input) => describe(host.update(input)),
	});
