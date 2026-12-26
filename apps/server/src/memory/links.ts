import type { MemoryLink } from "@kubyx-studio/api/contract";

// Which memories are about the same things. Nobody writes that down, so it's read out of the memories themselves: one that
// names another, and words that few of them use but both do.

type Text = { path: string; title: string; text: string };

/** Words that say how something is said, and not what it's about. */
const EMPTY = new Set(
	"about above after again agent agents always also another anything because been before being below between both came cannot come could does doing done each either else even every everything file files first from game gets give goes good have here into instead just keep kept know last left less like look looks made make makes many mean more most much must need needs never next nothing once only open other others over part parts place project right same says seen shows since some something still such take takes than that their them then there these they thing things this those through time times until upon user users uses using very want wants well were what when where whether which while will with without work works would wrong your yours true false docs tools none stay stays built build show already back down less long small large really exactly close both under against used full wish asked approved".split(
		" ",
	),
);
const MOST = 3;
/** Below this, two memories only happen to use the same words. */
const ENOUGH = 0.12;
/** How much more a word in the title says. */
const TITLE = 4;

/** "blueprints" and "blueprint" are the same. */
const stem = (word: string) =>
	word.length > 4 && /[^su]s$/.test(word) ? word.slice(0, -1) : word;

function wordsOf(text: string) {
	const counts = new Map<string, number>();
	const plain = text
		// Where a file is says little about what a memory means.
		.replace(/`[^`]*[\\/][^`]*`/g, " ")
		.replace(/https?:\S+/g, " ")
		.toLowerCase();
	for (const [word] of plain.matchAll(/\p{L}[\p{L}\d]{3,}/gu)) {
		if (EMPTY.has(word)) continue;
		const one = stem(word);
		counts.set(one, (counts.get(one) ?? 0) + 1);
	}
	return counts;
}

/** A real reference, and not only a word they share. */
const names = (text: string, path: string, title: string) =>
	text.includes(path) || (title.length > 15 && text.includes(title));

export function linksOf(memories: Text[]): MemoryLink[] {
	const all = memories.map(({ title, text }) => {
		const words = wordsOf(text);
		for (const [word, count] of wordsOf(title)) {
			words.set(word, (words.get(word) ?? 0) + count * TITLE);
		}
		return words;
	});
	const inHowMany = new Map<string, number>();
	for (const words of all) {
		for (const word of words.keys()) {
			inHowMany.set(word, (inHowMany.get(word) ?? 0) + 1);
		}
	}
	const vectors = all.map((words) => {
		const vector = new Map<string, number>();
		let length = 0;
		for (const [word, count] of words) {
			const many = inHowMany.get(word) ?? 1;
			// What only one says links nothing, and what a third of them say means nothing.
			if (many < 2 || many > Math.max(4, memories.length / 3)) continue;
			const weight = (1 + Math.log(count)) * Math.log(memories.length / many);
			vector.set(word, weight);
			length += weight ** 2;
		}
		return { vector, length: Math.sqrt(length) || 1 };
	});
	const found = new Map<string, MemoryLink>();
	const add = (a: number, b: number, link: Omit<MemoryLink, "a" | "b">) => {
		const [first, second] = [Math.min(a, b), Math.max(a, b)];
		const key = `${first} ${second}`;
		const known = found.get(key);
		if (known?.isNamed && !link.isNamed) return;
		found.set(key, {
			a: memories[first]?.path ?? "",
			b: memories[second]?.path ?? "",
			...link,
			words: link.words.length > 0 ? link.words : (known?.words ?? []),
		});
	};
	const alike = (a: number, b: number) => {
		const [one, other] = [vectors[a], vectors[b]];
		if (!one || !other) return { strength: 0, words: [] };
		const shared: [string, number][] = [];
		let sum = 0;
		for (const [word, weight] of one.vector) {
			const both = weight * (other.vector.get(word) ?? 0);
			if (both === 0) continue;
			sum += both;
			shared.push([word, both]);
		}
		return {
			strength: sum / (one.length * other.length),
			words: shared
				.sort(([, x], [, y]) => y - x)
				.slice(0, 3)
				.map(([word]) => word),
		};
	};
	for (const [index, { text }] of memories.entries()) {
		const near = memories
			.map((_, other) => ({ other, ...alike(index, other) }))
			.filter(
				({ other, strength, words }) =>
					other !== index && strength >= ENOUGH && words.length > 1,
			)
			.sort((a, b) => b.strength - a.strength)
			.slice(0, MOST);
		for (const { other, strength, words } of near) {
			add(index, other, { strength, words, isNamed: false });
		}
		for (const [other, { path, title }] of memories.entries()) {
			if (other === index) continue;
			if (!names(text, path, title)) continue;
			const { strength, words } = alike(index, other);
			add(index, other, {
				strength: Math.max(strength, 0.5),
				words,
				isNamed: true,
			});
		}
	}
	return [...found.values()].sort((a, b) => b.strength - a.strength);
}
