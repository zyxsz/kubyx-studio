import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type {
	BankedResets,
	Usage,
	UsageWindow,
} from "@kubyx-studio/api/contract";
import { z } from "zod";
import { version as VERSION } from "../../../web/src-tauri/tauri.conf.json";

// How much of a plan is used. Both Providers have several limits at once, and sometimes give away resets to keep for later.

/** What a Provider just said. Whatever it left out stays as it was. */
export type UsageNews = {
	windows: UsageWindow[];
	/** These are all there are, so others are over. */
	isAll?: boolean;
	plan?: string | null;
	resets?: BankedResets | null;
};

const HOURS = 60;
const DAYS = 24 * HOURS;
const SESSION = 5 * HOURS;
const WEEK = 7 * DAYS;

/** Nearly used up, so it matters more than the others. */
const HIGH = 0.9;

/** The one that says the most in a single line: usually the shortest, unless another one stops the agents sooner. */
const mainOf = (windows: UsageWindow[]) => {
	const forAll = windows.filter(({ model }) => !model);
	const [first] = forAll.toSorted((a, b) => a.minutes - b.minutes);
	const [fullest] = forAll.toSorted((a, b) => b.used - a.used);
	return fullest && first && fullest.used >= HIGH && fullest.used > first.used
		? fullest
		: first;
};

export function mergeUsage(
	before: Usage | undefined,
	news: UsageNews,
	now = Date.now(),
): Usage | null {
	const kept = news.isAll
		? []
		: (before?.windows ?? []).filter(
				({ id }) => !news.windows.some((window) => window.id === id),
			);
	const windows = [...news.windows, ...kept].toSorted(
		(a, b) =>
			Number(Boolean(a.model)) - Number(Boolean(b.model)) ||
			a.minutes - b.minutes,
	);
	const main = mainOf(windows);
	if (!main) return null;
	return {
		used: main.used,
		resetsAt: main.resetsAt,
		windows,
		plan: news.plan === undefined ? (before?.plan ?? null) : news.plan,
		resets: news.resets === undefined ? (before?.resets ?? null) : news.resets,
		readAt: now,
	};
}

/** When a plan that's used up can be used again. */
export const freeAt = (windows: UsageWindow[]) => {
	const full = windows.filter(({ used, model }) => used >= 1 && !model);
	const times = (full.length > 0 ? full : windows.slice(0, 1)).flatMap(
		({ resetsAt }) => resetsAt ?? [],
	);
	return times.length > 0 ? Math.max(...times) : null;
};

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// Claude

type ClaudeLimit = {
	utilization: number | null;
	resets_at: string | null;
} | null;

export type ClaudeLimits = {
	five_hour?: ClaudeLimit;
	seven_day?: ClaudeLimit;
	model_scoped?: ({ display_name: string } & NonNullable<ClaudeLimit>)[];
};

export function claudeWindows(limits: ClaudeLimits): UsageWindow[] {
	const window = (
		id: string,
		limit: ClaudeLimit | undefined,
		minutes: number,
		model?: string,
	): UsageWindow[] =>
		!limit || limit.utilization === null
			? []
			: [
					{
						id,
						kind: minutes === SESSION ? "session" : "weekly",
						used: limit.utilization / 100,
						resetsAt: limit.resets_at ? Date.parse(limit.resets_at) : null,
						minutes,
						...(model && { model }),
					},
				];
	return [
		...window("session", limits.five_hour, SESSION),
		...window("weekly", limits.seven_day, WEEK),
		...(limits.model_scoped ?? []).flatMap((limit) =>
			window(`weekly-${limit.display_name}`, limit, WEEK, limit.display_name),
		),
	];
}

/** One limit, as Claude mentions it while it works. */
export const claudeWindow = (
	type: string | undefined,
	used: number | undefined,
	resetsAt: number | null,
): UsageWindow[] =>
	used === undefined || (type !== "five_hour" && type !== "seven_day")
		? []
		: [
				type === "five_hour"
					? { id: "session", kind: "session", used, resetsAt, minutes: SESSION }
					: { id: "weekly", kind: "weekly", used, resetsAt, minutes: WEEK },
			];

export const claudePlan = (plan: string | null) => plan && capital(plan);

const grant = z.object({
	resets_left: z.number().int().min(0),
	ends_at: z.string().nullish(),
	paused: z.boolean().optional(),
	usable_now: z.boolean().optional(),
	clears: z.array(z.unknown()).optional(),
	type: z.unknown().optional(),
	gives_back_weekly: z.boolean().optional(),
});
const banked = z.object({
	eligible: z.boolean(),
	grants: z.array(z.unknown()).optional(),
});

/** What a reset gives back. Claude names it, or lists the limits it clears. */
function clearsOf({
	gives_back_weekly,
	type,
	clears = [],
}: z.infer<typeof grant>): BankedResets["kinds"][number]["clears"] {
	if (gives_back_weekly) return "model";
	if (type === "session" || type === "weekly") return type;
	if (type === "full") return "all";
	const hasSession = clears.includes("five_hour");
	const hasOther = clears.some((limit) => limit !== "five_hour");
	return hasSession && !hasOther
		? "session"
		: hasOther && !hasSession
			? "weekly"
			: "all";
}

/** Several of the same kind are one line, with the date the first of them ends. */
function bank(
	all: {
		clears: BankedResets["kinds"][number]["clears"];
		count: number;
		expiresAt: number | null;
	}[],
): BankedResets {
	const kinds = new Map<string, BankedResets["kinds"][number]>();
	for (const one of all) {
		if (one.count === 0) continue;
		const known = kinds.get(one.clears);
		const times = [known?.expiresAt, one.expiresAt].filter(
			(time) => typeof time === "number",
		);
		kinds.set(one.clears, {
			clears: one.clears,
			count: (known?.count ?? 0) + one.count,
			expiresAt: times.length > 0 ? Math.min(...times) : null,
		});
	}
	return {
		count: [...kinds.values()].reduce((sum, { count }) => sum + count, 0),
		kinds: [...kinds.values()],
	};
}

export function claudeResets(block: unknown, now = Date.now()) {
	const found = banked.safeParse(block);
	if (!found.success || !found.data.eligible) return bank([]);
	return bank(
		(found.data.grants ?? []).flatMap((raw) => {
			const one = grant.safeParse(raw);
			if (!one.success || one.data.paused || !one.data.usable_now) return [];
			const { ends_at, resets_left } = one.data;
			const expiresAt = ends_at ? Date.parse(ends_at) : null;
			if (expiresAt !== null && !(expiresAt > now)) return [];
			return { clears: clearsOf(one.data), count: resets_left, expiresAt };
		}),
	);
}

/**
 * Claude Code knows about banked resets, but doesn't hand them on. So this asks Anthropic itself, with the login Claude
 * Code keeps on this PC. It goes nowhere else, and isn't kept. `undefined` when nobody can say.
 */
export async function readClaudeResets(
	env: NodeJS.ProcessEnv = process.env,
): Promise<BankedResets | undefined> {
	try {
		if (env.ANTHROPIC_API_KEY) return;
		const folder = env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude");
		const { claudeAiOauth: login } = JSON.parse(
			await readFile(join(folder, ".credentials.json"), "utf8"),
		) as { claudeAiOauth?: { accessToken?: string; expiresAt?: number } };
		// Only Claude Code renews it.
		if (
			!login?.accessToken ||
			(login.expiresAt ?? Number.POSITIVE_INFINITY) < Date.now()
		)
			return;
		const answer = await fetch(
			"https://api.anthropic.com/api/oauth/usage?cedar_ember=1&skip_spend=1",
			{
				headers: {
					authorization: `Bearer ${login.accessToken}`,
					"anthropic-beta": "oauth-2025-04-20",
					"user-agent": `kubyx-studio/${VERSION}`,
				},
				redirect: "error",
				signal: AbortSignal.timeout(10_000),
			},
		);
		if (!answer.ok) return;
		const { cedar_ember } = (await answer.json()) as { cedar_ember?: unknown };
		return claudeResets(cedar_ember);
	} catch {
		return undefined;
	}
}

// Codex

type CodexWindow = {
	usedPercent: number;
	resetsAt?: number | null;
	windowDurationMins?: number | null;
} | null;

export type CodexLimits = {
	limitId?: string | null;
	planType?: string | null;
	primary?: CodexWindow;
	secondary?: CodexWindow;
};

export type CodexResets = {
	availableCount: number;
	credits?: { status: string; expiresAt?: number | null }[] | null;
} | null;

/** What OpenAI sells them as. */
const codexPlans: Record<string, string> = {
	free: "Free",
	go: "Go",
	plus: "Plus",
	prolite: "Pro 100",
	pro: "Pro 200",
	promax: "Pro 500",
	team: "Business",
	business: "Business",
	enterprise: "Enterprise",
	edu: "Edu",
};

/** Empty for the limits that some models have of their own. */
export function codexUsage(
	{ limitId, planType, primary, secondary }: CodexLimits,
	resets?: CodexResets,
): UsageNews {
	if (limitId && limitId !== "codex") return { windows: [] };
	const isMonthly = planType === "free" || planType === "go";
	const window = (
		id: string,
		limit: CodexWindow | undefined,
		usual: number,
	): UsageWindow[] => {
		if (!limit) return [];
		const minutes = limit.windowDurationMins ?? usual;
		return [
			{
				id,
				kind:
					minutes >= 28 * DAYS
						? "monthly"
						: minutes >= WEEK
							? "weekly"
							: "session",
				used: limit.usedPercent / 100,
				resetsAt: limit.resetsAt ? limit.resetsAt * 1000 : null,
				minutes,
			},
		];
	};
	return {
		windows: [
			...window("primary", primary, isMonthly ? 30 * DAYS : SESSION),
			...window("secondary", secondary, WEEK),
		],
		...(planType && { plan: codexPlans[planType] ?? null }),
		...(resets && { resets: codexResets(resets) }),
	};
}

function codexResets({
	availableCount,
	credits,
}: NonNullable<CodexResets>): BankedResets {
	const times = (credits ?? []).flatMap(({ status, expiresAt }) =>
		status === "available" && expiresAt ? expiresAt * 1000 : [],
	);
	return bank([
		{
			clears: "all",
			count: Math.max(0, availableCount),
			expiresAt: times.length > 0 ? Math.min(...times) : null,
		},
	]);
}
