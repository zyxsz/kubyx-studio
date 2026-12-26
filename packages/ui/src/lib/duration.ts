/** Seconds with their two largest units: "12s", "4m 12s", "1h 3m". */
export function formatExactDuration(seconds: number) {
	const value = Math.max(0, Math.floor(seconds));
	if (value < 60) return `${value}s`;
	const [big, small, unit] =
		value < 3600
			? [Math.floor(value / 60), value % 60, ["m", "s"]]
			: [Math.floor(value / 3600), Math.floor((value % 3600) / 60), ["h", "m"]];
	return small === 0
		? `${big}${unit[0]}`
		: `${big}${unit[0]} ${small}${unit[1]}`;
}

/** Seconds as the shortest useful label: "12s", "4m", "1h", "9d". */
export function formatDuration(seconds: number) {
	const value = Math.max(0, Math.floor(seconds));
	if (value < 60) return `${value}s`;
	if (value < 3600) return `${Math.floor(value / 60)}m`;
	if (value < 86_400) return `${Math.floor(value / 3600)}h`;
	return `${Math.floor(value / 86_400)}d`;
}

/** Time that's left: "12m", "2h 4m" or "5d 3h". In short, only the first part. */
export function formatLeft(seconds: number, isShort = false) {
	const minutes = Math.max(1, Math.round(seconds / 60));
	if (minutes < 60) return `${minutes}m`;
	const hours = Math.floor(minutes / 60);
	const [first, second] =
		hours < 24
			? [`${hours}h`, minutes % 60 ? `${minutes % 60}m` : ""]
			: [`${Math.floor(hours / 24)}d`, hours % 24 ? `${hours % 24}h` : ""];
	return isShort || !second ? first : `${first} ${second}`;
}
