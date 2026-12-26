// What Studio's output says, short enough to read.

const MAX = 3500;

const isError = (line: string) =>
	// A picture or sound that Roblox didn't send says nothing about the scripts.
	!line.startsWith("ContentId:") &&
	/attempt to|error|exception|invalid argument|is not a valid member|infinite yield|kick message|^stack begin|:\d+: /i.test(
		line,
	);

/** What a line says, whatever numbers or hashes are in it. */
const shapeOf = (line: string) =>
	line.replace(/[\da-f]{16,}|-?\d+(\.\d+)?/g, "#");
/** From here on, lines that only differ in their numbers are one. */
const MANY = 4;

/** The same line many times over becomes one, with a count. So do long runs of measurements, where the newest one counts. */
export function foldLines(lines: string[]) {
	const alike = new Map<string, string[]>();
	for (const line of lines) {
		const shape = shapeOf(line);
		alike.set(shape, [...(alike.get(shape) ?? []), line]);
	}
	return [...alike.values()].flatMap((group) => {
		const counts = new Map<string, number>();
		for (const line of group) counts.set(line, (counts.get(line) ?? 0) + 1);
		if (counts.size >= MANY) {
			return [`${group.at(-1)} (the last of ${group.length} like it)`];
		}
		return [...counts].map(([line, count]) =>
			count > 1 ? `${line} (${count}×)` : line,
		);
	});
}

/** What was said since the last look. Studio forgets old lines, so the end of the old text is looked for. */
export function newOutput(all: string, before: string) {
	if (!before.trim()) return all;
	if (all.startsWith(before)) return all.slice(before.length);
	const end = before.trimEnd().slice(-400);
	const at = all.lastIndexOf(end);
	return at < 0 ? all : all.slice(at + end.length);
}

/**
 * Errors first, then everything else, without repeats. `known` collects the warnings of a place, so those that come with every
 * Play are only told once.
 */
export function tidyOutput(text: string, known?: Set<string>, max = MAX) {
	const lines = text
		.split("\n")
		.map((line) => line.trimEnd())
		.filter((line) => line && !/^Stack (Begin|End)$/.test(line));
	if (lines.length === 0) return "";
	const fresh = lines.filter((line) => !known?.has(shapeOf(line)));
	const old =
		new Set(lines.map(shapeOf)).size - new Set(fresh.map(shapeOf)).size;
	const errors = foldLines(fresh.filter(isError));
	const rest = foldLines(fresh.filter((line) => !isError(line)));
	// A real error is worth reading each time.
	for (const line of lines) {
		if (known && !/attempt to|kick message|:\d+: /i.test(line)) {
			known.add(shapeOf(line));
		}
	}
	const parts = [
		errors.length > 0 ? `Errors:\n${errors.join("\n").slice(0, max / 2)}` : "",
		// The newest lines say the most.
		rest.length > 0 ? `Output:\n${rest.join("\n").slice(-max / 2)}` : "",
		old > 0 &&
			`(And ${old} ${old === 1 ? "line" : "lines"} that came with an earlier playtest too.)`,
	];
	return parts.filter(Boolean).join("\n\n");
}

export const cut = (text: string, max: number) =>
	text.length <= max
		? text
		: `${text.slice(0, max * 0.7)}\n… ${text.length - max} characters left out …\n${text.slice(-max * 0.3)}`;
