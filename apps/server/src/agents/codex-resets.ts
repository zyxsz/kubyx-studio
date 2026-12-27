import type { CodexNews } from "@kubyx-studio/api/contract";
import { z } from "zod";

// OpenAI sometimes gives everyone fresh limits, and only says so on X. codex-resets.com keeps track of that. It's free to use
// and asks for a link wherever its data is shown: https://codex-resets.com/api/docs

const STATUS = "https://codex-resets.com/api/v1/status";

const time = z.string().transform((text, context) => {
	const at = Date.parse(text);
	if (Number.isNaN(at)) context.addIssue("Not a time.");
	return at;
});
const kind = z.enum(["regular", "banked"]);
/** Only where the app itself would send somebody. */
const source = z
	.object({ url: z.string().optional() })
	.transform(({ url }) => (url?.startsWith("https://x.com/") ? url : null));
const answer = z.object({
	data: z.object({
		latest_reset: z
			.object({ reset_type: kind, announced_at: time, source })
			.nullable(),
		scheduled_reset: z
			.object({ reset_type: kind, scheduled_for: time.nullable(), source })
			.nullable(),
		active_watch: z
			.object({
				level: z.enum(["elevated", "strong"]),
				reset_chance_percent: z.number().nullable(),
				expires_at: time,
				source,
			})
			.nullable(),
		stats: z.object({ avg_interval_days: z.number().nullable() }),
	}),
});

/** The words of the posts stay out: agents read this too, and anybody could write something into them. */
export function toCodexNews(said: unknown, now = Date.now()): CodexNews {
	const { latest_reset, scheduled_reset, active_watch, stats } =
		answer.parse(said).data;
	return {
		next: scheduled_reset && {
			kind: scheduled_reset.reset_type,
			at: scheduled_reset.scheduled_for,
			url: scheduled_reset.source,
		},
		watch:
			active_watch && active_watch.expires_at > now
				? {
						isStrong: active_watch.level === "strong",
						chance: active_watch.reset_chance_percent,
						url: active_watch.source,
					}
				: null,
		last: latest_reset && {
			kind: latest_reset.reset_type,
			at: latest_reset.announced_at,
			url: latest_reset.source,
		},
		averageDays: stats.avg_interval_days,
		readAt: now,
	};
}

export async function readCodexNews(): Promise<CodexNews> {
	const response = await fetch(STATUS, { signal: AbortSignal.timeout(10_000) });
	if (!response.ok) throw new Error(`It answered ${response.status}.`);
	return toCodexNews(await response.json());
}
