import type { Schedule, ScheduleTime } from "@kubyx-studio/api/contract";
import { locale } from "@kubyx-studio/ui/lib/language";

const DAY = 86_400_000;
/** A Sunday, so the days of a week can be named. */
const SUNDAY = new Date(2026, 0, 4);

export const dayName = (day: number, style: "short" | "long" = "short") => {
	const date = new Date(SUNDAY);
	date.setDate(date.getDate() + day);
	return date
		.toLocaleDateString(locale(), { weekday: style })
		.replace(/\.$/, "");
};

/** When it comes: "18:00" today, "Tue 18:00" this week, or "12 Mar, 18:00". */
export function formatNext(at: number, now = Date.now()) {
	const date = new Date(at);
	const time = date.toLocaleTimeString(locale(), {
		hour: "2-digit",
		minute: "2-digit",
		hour12: false,
	});
	if (date.toDateString() === new Date(now).toDateString()) return time;
	return at - now < 6 * DAY
		? `${dayName(date.getDay())} ${time}`
		: `${date.toLocaleDateString(locale(), { day: "numeric", month: "short" })}, ${time}`;
}

const isWorkdays = (days: number[]) =>
	days.length === 5 && !days.includes(0) && !days.includes(6);

export function describeWhen(when: ScheduleTime) {
	if (when.type === "every") {
		const { minutes } = when;
		if (minutes % 1440 === 0) {
			const days = minutes / 1440;
			return days === 1 ? "Once a day" : `Every ${days} days`;
		}
		if (minutes % 60 === 0) {
			const hours = minutes / 60;
			return hours === 1 ? "Every hour" : `Every ${hours} hours`;
		}
		return minutes === 1 ? "Every minute" : `Every ${minutes} minutes`;
	}
	if (when.type === "daily") {
		const { days, time } = when;
		if (days.length === 0 || days.length === 7) return `Every day at ${time}`;
		if (isWorkdays(days)) return `Weekdays at ${time}`;
		const names = days
			.toSorted()
			.map((day) => dayName(day))
			.join(", ");
		return `${names} at ${time}`;
	}
	if (when.type === "once") return `Once, ${formatNext(when.at)}`;
	return "When a request comes in";
}

/** How the last one went, when that's worth a line. */
export function troubleOf({ last, lastError, skipped, lastAt }: Schedule) {
	if (skipped && skipped.at > (lastAt ?? 0)) {
		return {
			isBad: skipped.why === "check" && Boolean(skipped.detail),
			text: {
				late: "Left out the last time, because the app was closed",
				check: "Left out the last time, because the check said no",
				busy: "Left out the last time, because the run before wasn’t over",
			}[skipped.why],
			detail: skipped.detail,
		};
	}
	if (last !== "failed") return null;
	return {
		isBad: true,
		text: "The last run failed",
		detail: lastError ?? undefined,
	};
}
