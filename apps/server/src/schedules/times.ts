import type { ScheduleTime } from "@kubyx-studio/api/contract";

const MINUTE = 60_000;
/** A time of day that passed longer ago is left out, because a nightly job at noon helps nobody. */
export const LATE = 10 * MINUTE;

/** When it runs next, or null when it doesn't by itself. `due`: the time that's there now, so the rhythm stays when one starts late. */
export function nextRun(
	when: ScheduleTime,
	from: number,
	due?: number | null,
): number | null {
	if (when.type === "request") return null;
	if (when.type === "once") return when.at > from ? when.at : null;
	if (when.type === "every") {
		const step = when.minutes * MINUTE;
		if (!due) return from + step;
		return from < due ? due : from + step - ((from - due) % step);
	}
	const [hours = 0, minutes = 0] = when.time.split(":").map(Number);
	const days = new Set(when.days);
	for (let ahead = 0; ahead <= 8; ahead += 1) {
		const day = new Date(from);
		day.setDate(day.getDate() + ahead);
		// Both at once, so a day when the clocks change still has its time.
		day.setHours(hours, minutes, 0, 0);
		if (day.getTime() <= from) continue;
		if (days.size === 0 || days.has(day.getDay())) return day.getTime();
	}
	return null;
}

const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** For agents. */
export function describeTime(when: ScheduleTime) {
	switch (when.type) {
		case "every":
			return when.minutes % 60 === 0
				? `every ${when.minutes / 60} h`
				: `every ${when.minutes} min`;
		case "daily":
			return `at ${when.time}, ${when.days.length === 0 || when.days.length === 7 ? "every day" : when.days.map((day) => names[day]).join(", ")}`;
		case "once":
			return `once, ${new Date(when.at).toLocaleString("en-GB")}`;
		case "request":
			return "when a request comes in";
	}
}
