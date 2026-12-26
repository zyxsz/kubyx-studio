import portuguese from "@kubyx-studio/ui/languages/pt-BR.json";

// Every text of the app is written in English, right where it's used. While the app is built, `translate/plugin.ts` in
// `apps/web` finds the ones that a dictionary knows, and puts `t` around them. So nobody has to think of it while they write
// an interface, and a text without a translation simply stays English. `bun run texts` lists those.

/** The same ones as in the settings. */
export type Language = "en" | "pt-BR";

export const languageNames: Record<Language, string> = {
	en: "English",
	"pt-BR": "Português",
};

const dictionaries: Record<Language, Record<string, string> | null> = {
	en: null,
	"pt-BR": portuguese,
};

const KEY = "language";
const isKnown = (name: string | null): name is Language =>
	name !== null && name in dictionaries;

/** The first language of the PC that the app has. */
export function languageOfPc(): Language {
	if (typeof navigator === "undefined") return "en";
	for (const wanted of navigator.languages ?? []) {
		const start = wanted.slice(0, 2).toLowerCase();
		if (start === "pt") return "pt-BR";
		if (start === "en") return "en";
	}
	return "en";
}

function first(): Language {
	if (typeof localStorage === "undefined") return "en";
	const saved = localStorage.getItem(KEY);
	return isKnown(saved) ? saved : languageOfPc();
}

/** The one the app was opened with. Some texts are only read once, so after another choice the app opens again. */
export const openedWith: Language = first();
let current: Language = openedWith;
let words = dictionaries[current];

const say = (language: Language) => {
	if (typeof document !== "undefined") document.documentElement.lang = language;
};
say(current);

export const language = () => current;

/** Only what's drawn from now on is in it. */
export function setLanguage(next: Language) {
	current = next;
	words = dictionaries[next];
	if (typeof localStorage !== "undefined") localStorage.setItem(KEY, next);
	say(next);
}

/** How days and numbers are written. */
export const locale = () => (current === "en" ? "en-GB" : current);

/** A text in the user's language. "Open@@studios-page" only says where it stands, for the dictionary. */
export const t = (text: string) =>
	words?.[text] ?? text.replace(/@@[\w-]+$/, "");

const fill = (text: string, values: unknown[]) =>
	text.replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)] ?? ""));

/** A text with values in it: "Fork of {0}". */
export const tt = (text: string, values: unknown[]) => fill(t(text), values);

let patterns: { looks: RegExp; words: string }[] | undefined;

/** A text that comes from the server while the app runs. It can have names and numbers in it already. */
export function tr(text: string): string;
export function tr(text: string | undefined): string | undefined;
export function tr(text: string | undefined) {
	if (!words || !text) return text;
	const known = words[text];
	if (known !== undefined) return known;
	patterns ??= Object.entries<string>(portuguese)
		// With only a word or two around the values, it would fit nearly everything.
		.filter(
			([key]) => key.includes("{0}") && key.replace(/\{\d+\}/g, "").length > 11,
		)
		.map(([key, words]) => ({
			looks: new RegExp(
				`^${key
					.split(/\{\d+\}/)
					.map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
					.join("([\\s\\S]+?)")}$`,
			),
			words,
		}));
	for (const { looks, words } of patterns ?? []) {
		const found = text.match(looks);
		if (found)
			return fill(
				words,
				found.slice(1).map((part) => t(part)),
			);
	}
	return text;
}
