import type { Language } from "@kubyx-studio/api/contract";

// Agents write short lines for the user, such as what a command is for. In a long conversation, some slip into a language that
// neither the app nor the user has. Common little words tell which one it is, and only a clear case counts.

const words: Record<string, string[]> = {
	en: "the and for with from what how when where that this which are is was if into of to in on by all see look read check find show get make run start open write whether why its".split(
		" ",
	),
	"pt-BR":
		"o a os as do da dos das de no na nos nas em um uma para com por que se como e ou ao à pelo pela sem ver ler abrir buscar rodar conferir procurar olhar mostrar criar testar medir guardar está são".split(
			" ",
		),
	de: "der die das den dem des ein eine einen einer eines und oder für mit von vom zum zur im am auf aus nach ob wie was wo ist sind nicht lesen prüfen ansehen nachsehen suchen finden zeigen schreiben messen starten öffnen".split(
		" ",
	),
	es: "el los las del en un una y para con por que si como lugar leer buscar abrir revisar mirar mostrar crear probar medir está son hacia desde cómo qué dónde".split(
		" ",
	),
	fr: "le les des du un une et ou pour avec dans sur par que qui est sont lire voir chercher ouvrir vérifier regarder montrer créer comment où".split(
		" ",
	),
};
const sets = Object.entries(words).map(
	([language, list]) => [language, new Set(list)] as const,
);

/** The language of a short text, or null when it isn't clear. */
export function languageOf(text: string): string | null {
	const found = text.toLowerCase().match(/[\p{L}]+/gu) ?? [];
	const counts = sets
		.map(([language, set]) => ({
			language,
			count: found.filter((word) => set.has(word)).length,
		}))
		.sort((a, b) => b.count - a.count);
	const [best, next] = counts;
	return best && next && best.count >= 2 && best.count >= next.count + 2
		? best.language
		: null;
}

export const isOtherLanguage = (text: string, language: Language) => {
	const found = languageOf(text);
	return found !== null && found !== language;
};
