import { locale, t } from "@kubyx-studio/ui/lib/language";

/** When something was said: "17:53", "yesterday at 17:53", or "12 Dec at 17:53". */
export function formatWhen(at: number, now = Date.now()) {
	const date = new Date(at);
	const time = date.toLocaleTimeString(locale(), {
		hour: "2-digit",
		minute: "2-digit",
		hour12: false,
	});
	const dayOf = (value: number) => new Date(value).toDateString();
	if (dayOf(at) === dayOf(now)) return time;
	const yesterday = new Date(now);
	yesterday.setDate(yesterday.getDate() - 1);
	const day =
		dayOf(at) === yesterday.toDateString()
			? t("yesterday")
			: date.toLocaleDateString(locale(), { day: "numeric", month: "short" });
	return `${day} at ${time}`;
}

/** When a limit resets: "18:00" today, or "Mon" on another day. */
export function formatReset(at: number, now = Date.now()) {
	const date = new Date(at);
	const isSoon = at - now < 20 * 3_600_000;
	return isSoon
		? date.toLocaleTimeString(locale(), {
				hour: "2-digit",
				minute: "2-digit",
				hour12: false,
			})
		: date.toLocaleDateString(locale(), { weekday: "short" });
}
