import { copyFile, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import {
	type ImageModel,
	PICTURE_LIMIT,
	type UsageWindow,
} from "@kubyx-studio/api/contract";
import type { AgentProvider } from "../agents/agent";
import {
	forgetGemini,
	readChildren,
	readGeminiSteps,
} from "../agents/gemini-history";
import type { UsageNews } from "../agents/usage";
import { mediaTypeOf } from "./media";

// Google's own command line makes pictures on the user's Google plan. Its terms allow to call it as a tool,
// but not to take its token: https://antigravity.google/docs/cli/headless

type Answer = {
	conversation_id?: string;
	status?: string;
	response?: string;
	error?: string;
	structured_output?: { path?: string; error?: string };
	command?: { data?: { groups?: Group[] } };
};
type Group = {
	name?: string;
	buckets?: {
		id?: string;
		window?: string;
		remaining_fraction?: number;
		reset_time?: string;
	}[];
};
type Picture = NonNullable<AgentProvider["picture"]>;

/** What its picture tool takes. */
export const ANTIGRAVITY_CAN: Pick<
	ImageModel,
	"resolutions" | "aspects" | "qualities" | "canBeTransparent" | "maxReferences"
> = {
	aspects: ["1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9"],
	resolutions: [],
	qualities: [],
	canBeTransparent: false,
	maxReferences: 3,
};

/** It only passes the words on, so the smallest one is enough and takes the least from the limit. */
const DRIVER = "gemini-4-hydrogen-low";
const PICTURE_TIME = 5 * 60_000;
const CHECK_TIME = 30_000;
/** Asking takes seconds, so an answer counts for a while. */
const READY_FOR = 10 * 60_000;
const NOT_READY_FOR = 30_000;

const HOUR = 60;
const WEEK = 7 * 24 * HOUR;

/** Its limits, the way the app shows those of every plan. */
export function toGoogleWindows(groups: Group[] = []): UsageWindow[] {
	return groups.flatMap(({ name = "", buckets = [] }) =>
		buckets.flatMap(({ id, window = "", remaining_fraction, reset_time }) => {
			if (!id || remaining_fraction === undefined) return [];
			const isWeekly = /week/i.test(window);
			const at = reset_time ? Date.parse(reset_time) : Number.NaN;
			return {
				id,
				kind: isWeekly ? ("weekly" as const) : ("session" as const),
				used: Math.min(1, Math.max(0, 1 - remaining_fraction)),
				resetsAt: Number.isNaN(at) ? null : at,
				minutes: isWeekly ? WEEK : 5 * HOUR,
				// Pictures and Gemini share one limit. The models of other companies have their own.
				...(!/gemini/i.test(name) && { model: name.replace(/ models$/i, "") }),
			};
		}),
	);
}

const SCHEMA = JSON.stringify({
	type: "object",
	properties: {
		path: {
			type: "string",
			description:
				"Full path of the picture, as the image generator saved it. Empty when it failed.",
		},
		error: { type: "string", description: "The exact error, if it failed." },
	},
	required: ["path"],
});

export const toOrder = (prompt: string, references: string[]) =>
	[
		"Make exactly one picture with your image generator. Pass the description on word for word. Never write code, run commands, convert, copy, check or retry. If it fails, give the exact error.",
		references.length > 0 &&
			`Reference pictures in the current folder, in this order: ${references.join(", ")}. Pass all of them on.`,
		`Description:\n${prompt}`,
	]
		.filter(Boolean)
		.join("\n\n");

/** Where the picture is. Only one from this very conversation counts. */
export function pictureIn(answer: Answer) {
	const { conversation_id: id, structured_output: said } = answer;
	const path = said?.path;
	if (path && id && basename(dirname(path)) === id) return path;
	const problem = said?.error || answer.error || answer.response?.trim();
	throw isRefusal(problem)
		? new Refused(fullAgainAt(problem))
		: new Error(describeProblem(problem));
}

const isRefusal = (problem = "") =>
	/\b429\b|quota|exhausted|rate limit/i.test(problem);

/** "Your quota will reset after 3h56m14s" as a time. */
export function fullAgainAt(problem = "", now = Date.now()) {
	const [, d = 0, h = 0, m = 0, s = 0] =
		problem.match(
			/reset after (?=\d)(?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i,
		) ?? [];
	const seconds =
		((Number(d) * 24 + Number(h)) * 60 + Number(m)) * 60 + Number(s);
	return seconds > 0 ? now + seconds * 1000 : null;
}

/** "01:33, in 3 h 56 min" */
export function resetText(at: number, now = Date.now()) {
	const minutes = Math.max(1, Math.round((at - now) / 60_000));
	const [h, m] = [Math.floor(minutes / 60), minutes % 60];
	const clock = new Date(at).toLocaleTimeString("en-GB", {
		hour: "2-digit",
		minute: "2-digit",
	});
	return `${clock}, in ${[h && `${h} h`, m && `${m} min`].filter(Boolean).join(" ")}`;
}

/** Google makes no more pictures at this moment. */
export class Refused extends Error {
	constructor(readonly resetsAt: number | null) {
		super(
			`Google's picture limit is used up. ${resetsAt ? `It resets at ${resetText(resetsAt)}.` : "Google didn't say when it resets."} It's a limit of its own, so the usual Gemini limits can still look nearly unused. It was tried several times, so don't repeat it now: until the reset, only a few get through, by luck. Tell the user when it resets, and let them choose something else with image_choose, or go on with other work.`,
		);
	}
}

export function describeProblem(problem = "") {
	if (/authentication required|not (signed|logged) in/i.test(problem)) {
		return "Antigravity isn't signed in. The user can run “agy” in a terminal once and sign in.";
	}
	if (isRefusal(problem)) return new Refused(fullAgainAt(problem)).message;
	return problem
		? `Antigravity didn't make a picture: ${problem.slice(0, 500)}`
		: "Antigravity didn't make a picture.";
}

async function run(
	args: string[],
	{ cwd, time, signal }: { cwd?: string; time: number; signal?: AbortSignal },
): Promise<Answer> {
	const path = Bun.which("agy");
	if (!path) throw new Error("Antigravity's “agy” isn't installed on this PC.");
	signal?.throwIfAborted();
	const running = Bun.spawn([path, ...args], {
		cwd,
		stdin: "ignore",
		stdout: "pipe",
		stderr: "pipe",
		windowsHide: true,
	});
	let isLate = false;
	const stop = () => running.kill();
	const timer = setTimeout(() => {
		isLate = true;
		stop();
	}, time);
	signal?.addEventListener("abort", stop);
	try {
		const [output, complaint] = await Promise.all([
			new Response(running.stdout).text(),
			new Response(running.stderr).text(),
			running.exited,
		]);
		signal?.throwIfAborted();
		if (isLate) throw new Error("Antigravity took too long.");
		try {
			return JSON.parse(output) as Answer;
		} catch {
			throw new Error(describeProblem(complaint.trim() || output.trim()));
		}
	} finally {
		clearTimeout(timer);
		signal?.removeEventListener("abort", stop);
	}
}

/** Once pictures run short, Google still lets one through now and then. Asking for longer rarely helps, and holds the agent up. */
const REFUSED_FOR = 90_000;
const ASKS_EVERY = 15_000;

/** Tries again while Google refuses, until it lets one through or that took too long. */
export async function untilAllowed<Result>(
	attempt: () => Promise<Result>,
	signal: AbortSignal,
	{ every = ASKS_EVERY, atMost = REFUSED_FOR } = {},
): Promise<Result> {
	const until = Date.now() + atMost;
	for (;;) {
		try {
			return await attempt();
		} catch (error) {
			if (!(error instanceof Refused) || Date.now() + every > until)
				throw error;
		}
		await new Promise<void>((resolve) => {
			const timer = setTimeout(resolve, every);
			signal.addEventListener(
				"abort",
				() => {
					clearTimeout(timer);
					resolve();
				},
				{ once: true },
			);
		});
		signal.throwIfAborted();
	}
}

/** The time Google gave, out of what the conversation and its helpers wrote down. */
async function resetIn(conversation: string) {
	for (const { id } of readChildren(conversation)) {
		const steps = await readGeminiSteps(id).catch(() => []);
		const said = steps.findLast(({ content = "" }) => fullAgainAt(content));
		if (said) return fullAgainAt(said.content, Date.parse(said.created_at));
	}
	return null;
}

export class Antigravity {
	/** Several at once would only take the next free one away from each other. */
	#line: Promise<unknown> = Promise.resolve();
	#known: { at: number; isReady: boolean } | undefined;
	#asking: Promise<boolean> | undefined;
	/** What its limits were when it was asked the last time. */
	windows: UsageWindow[] = [];

	/** When the limit for pictures resets. Google only says so when it refuses one. */
	picturesAt: number | null = null;
	/** Google refused a picture, so the limits look different. */
	refused: () => void = () => {};

	/** How much of the plan is used, or null when nobody can say. Gemini's agents and pictures share it. */
	async limits(): Promise<UsageNews | null> {
		await this.refresh();
		const { windows, picturesAt } = this;
		if (windows.length === 0) return null;
		return {
			// Before those of other companies, which hardly anyone uses.
			windows: [
				...(picturesAt && picturesAt > Date.now()
					? [
							{
								id: PICTURE_LIMIT,
								kind: "session" as const,
								model: "Pictures",
								used: 1,
								resetsAt: picturesAt,
								minutes: 5 * HOUR,
							},
						]
					: []),
				...windows,
			],
			isAll: true,
		};
	}

	/** Asks again, unless that was a moment ago. */
	async refresh(after = 60_000) {
		if (!Bun.which("agy")) return;
		if (this.#known && Date.now() - this.#known.at < after) return;
		this.#asking ??= this.#ask();
		await this.#asking;
	}

	/** It's installed and signed in. The first answer takes a few seconds, later ones come from before. */
	async isReady() {
		if (!Bun.which("agy")) return false;
		const known = this.#known;
		const isOld =
			!known ||
			Date.now() - known.at > (known.isReady ? READY_FOR : NOT_READY_FOR);
		if (isOld) this.#asking ??= this.#ask();
		return known?.isReady || (this.#asking ?? false);
	}

	async #ask() {
		const said = await run(["usage", "--json"], { time: CHECK_TIME }).catch(
			() => null,
		);
		const isReady = said?.status === "SUCCESS";
		const windows = toGoogleWindows(said?.command?.data?.groups);
		// Without a connection it says nothing, and the last answer is still the best one.
		if (isReady) {
			this.windows = windows;
		}
		this.#known = { at: Date.now(), isReady };
		this.#asking = undefined;
		return isReady;
	}

	picture(wanted: Omit<Parameters<Picture>[0], "folder">): ReturnType<Picture> {
		const made = this.#line.then(() => {
			wanted.signal.throwIfAborted();
			return untilAllowed(() => this.#make(wanted), wanted.signal);
		});
		this.#line = made.catch(() => {});
		return made;
	}

	async #make({
		prompt,
		references,
		signal,
	}: Omit<Parameters<Picture>[0], "folder">): ReturnType<Picture> {
		let conversation = "";
		// Its own folder, so it sees the references and nothing of the Project.
		const folder = await mkdtemp(join(tmpdir(), "kubyx-picture-"));
		try {
			const names = await Promise.all(
				references.map(async (path, index) => {
					const name = `reference-${index + 1}${extname(path)}`;
					await copyFile(path, join(folder, name));
					return name;
				}),
			);
			const answer = await run(
				[
					"-p",
					toOrder(prompt, names),
					"--model",
					DRIVER,
					"--output-format",
					"json",
					"--json-schema",
					SCHEMA,
				],
				{ cwd: folder, time: PICTURE_TIME, signal },
			);
			conversation = answer.conversation_id ?? "";
			const path = pictureIn(answer);
			const data = (await readFile(path)).toString("base64");
			void this.refresh(0);
			return { mediaType: mediaTypeOf(data), data };
		} catch (error) {
			if (!(error instanceof Refused)) throw error;
			// The small model often leaves the time out. The one that makes the pictures was told it.
			const at = error.resetsAt ?? (await resetIn(conversation));
			if (at) this.picturesAt = at;
			else if ((this.picturesAt ?? 0) <= Date.now()) this.picturesAt = null;
			this.refused();
			throw new Refused(this.picturesAt);
		} finally {
			// The app keeps the picture from here on, and the user's own list stays theirs.
			void forgetGemini([conversation]).catch(() => {});
			await rm(folder, { recursive: true, force: true }).catch(() => {});
		}
	}
}
