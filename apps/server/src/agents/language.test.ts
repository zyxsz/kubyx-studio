import { expect, test } from "bun:test";
import { isOtherLanguage, languageOf } from "./language";

test("a clear other language is noticed", () => {
	expect(
		languageOf(
			"Lesen, was ohne Schlüssel passiert und wie man eine Tür öffnet",
		),
	).toBe("de");
	expect(
		isOtherLanguage(
			"Den Start einer Runde ohne Spieler lesen und prüfen",
			"pt-BR",
		),
	).toBe(true);
	expect(
		isOtherLanguage("Look for the script that opens the shop", "pt-BR"),
	).toBe(true);
});

test("names, short lines and the right language are left alone", () => {
	expect(
		isOtherLanguage(
			"Conferir o código e montar o lugar de teste com a loja",
			"pt-BR",
		),
	).toBe(false);
	expect(isOtherLanguage("Buscar una espada", "pt-BR")).toBe(false);
	expect(isOtherLanguage("Rebuild the dog's page", "en")).toBe(false);
	expect(isOtherLanguage("Pet Shop (Dev)", "pt-BR")).toBe(false);
	expect(
		isOtherLanguage(
			"Guardar a parte da loja no código num commit local",
			"pt-BR",
		),
	).toBe(false);
});
