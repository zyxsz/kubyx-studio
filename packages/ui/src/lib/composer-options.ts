import type { IconShape } from "@kubyx-studio/ui/components/icon";
import type { Tag } from "@kubyx-studio/ui/components/image-chip";
import type { ReactNode } from "react";

/**
 * One row in the menu that opens with /, $ or ! in the message box. Without `options`, `onSelect` or `isMessage`, it's a
 * skill, and choosing it tags it in the text.
 */
export type ComposerOption = {
	id: string;
	/** What you type to find it, such as "model" or "craft". */
	label: string;
	/** Explains it. */
	detail?: string;
	icon?: IconShape;
	/** A picture instead of an icon. */
	media?: ReactNode;
	/** Where it comes from, on the right. */
	source?: { icon: IconShape; label: string };
	/** It's what's used now. */
	isCurrent?: boolean;
	disabled?: boolean;
	/** Choosing it shows these instead: "/model " lists the models. */
	options?: ComposerOption[];
	/** Choosing it tags this in the text: a Design or a 3D model. */
	tag?: Tag;
	/** The app does it right away. */
	onSelect?: () => void;
	/** It's sent as a message: "/goal …". Choosing it only writes it. */
	isMessage?: boolean;
	/** What to write after it. */
	hint?: string;
};

/** What's being typed: the text from `/`, `$` or `!` up to the cursor. */
export type ComposerTrigger = {
	kind: "/" | "$" | "!";
	query: string;
	/** How many characters it takes, with the sign itself. */
	length: number;
};

/** `/` works at the start of a line, and `$` and `!` at the start of any word. Names behind `!` can have spaces. */
export function readTrigger(before: string): ComposerTrigger | null {
	const command = before.match(/^\/(\S*(?: .*)?)$/);
	if (command) {
		return { kind: "/", query: command[1] ?? "", length: before.length };
	}
	const thing = before.match(/(?:^|\s)!((?:[^\s!][^!]{0,60})?)$/);
	if (thing) {
		const query = thing[1] ?? "";
		return { kind: "!", query, length: query.length + 1 };
	}
	const skill = before.match(/(?:^|\s)\$([\w:.-]*)$/);
	if (!skill) return null;
	const query = skill[1] ?? "";
	return { kind: "$", query, length: query.length + 1 };
}

/** How well an option fits. Lower is better, and `null` doesn't fit. */
function rank(option: ComposerOption, query: string): number | null {
	const { label, detail, source } = option;
	const name = label.toLowerCase();
	if (name === query) return -1;
	if (name.startsWith(query)) return 0;
	if (name.split(/[\s:._-]+/).some((word) => word.startsWith(query))) return 1;
	if (name.includes(query)) return 2;
	// What it is works too: "workflow" finds all of them, and "workflow pet" the ones about pets.
	const kind = source?.label.toLowerCase();
	if (kind && query.length > 2) {
		if (kind.startsWith(query)) return 1;
		if (query.startsWith(kind)) {
			const rest = query.slice(kind.length).replace(/^[\s:-]+/, "");
			return rest ? rank({ ...option, source: undefined }, rest) : 1;
		}
	}
	return query.length > 2 && detail?.toLowerCase().includes(query) ? 3 : null;
}

export const isSkill = ({
	options,
	onSelect,
	isMessage,
	tag,
}: ComposerOption) => !options && !onSelect && !isMessage && !tag;

export function findOptions(options: ComposerOption[], query: string) {
	const words = query.trim().toLowerCase();
	if (!words) return options;
	return options
		.flatMap((option) => {
			const fit = rank(option, words);
			return fit === null ? [] : [{ option, fit }];
		})
		.sort((a, b) => a.fit - b.fit)
		.map(({ option }) => option);
}

/** The rows to show, in groups that keep their order: commands first, then skills. */
export function optionsFor(
	{ kind, query }: ComposerTrigger,
	commands: ComposerOption[],
	skills: ComposerOption[],
	things: ComposerOption[] = [],
): ComposerOption[] {
	if (kind === "!") return findOptions(things, query);
	if (kind === "$") return findOptions(skills, query);
	const [, name, rest] = query.match(/^(\S+) (.*)$/) ?? [];
	if (name !== undefined && rest !== undefined) {
		const command = commands.find(({ label }) => label === name);
		if (command && !command.options && !rest.trim()) return [command];
		// Other text that begins with a slash is only text.
		return findOptions(command?.options ?? [], rest);
	}
	const onlySkills = query.startsWith("skill:");
	return [
		...(onlySkills ? [] : findOptions(commands, query)),
		...findOptions(skills, onlySkills ? query.slice("skill:".length) : query),
	];
}

const GENERIC = /^(image|img|clipboard|screenshot|untitled)\.\w+$/i;

/** Pasted pictures are all called "image.png". Each one gets a name of its own, so the text can point at it. */
export function nameImage(name: string, taken: Iterable<string>) {
	const used = new Set(taken);
	const isGeneric = !name || GENERIC.test(name);
	if (!isGeneric && !used.has(name)) return name;
	const toName = (count: number) =>
		isGeneric ? `Image ${count}` : `${name} (${count})`;
	let count = isGeneric ? 1 : 2;
	while (used.has(toName(count))) count += 1;
	return toName(count);
}
