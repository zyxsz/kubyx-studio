import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findTexts, isInterface, keyFor } from "./texts";

// `bun run texts`: what has no translation yet, and what the dictionary has but nobody uses.

const root = join(import.meta.dirname, "../../..");
const dictionary: Record<string, string> = JSON.parse(
	readFileSync(join(root, "packages/ui/src/languages/pt-BR.json"), "utf8"),
);
/** Letters that aren't a text: a class, a color, a path, a name in the code. */
const looksLikeCode = (key: string) =>
	/^[a-z\d]+([-_:./#][\w-]+)+$|^[a-z]+[A-Z]\w*$|^\W*[a-z-]+\([^)]*\)$|^#|^\.|^--|^[MLHVCSQTAZ][\d.]|\b\d+(px|rem|vh|ms)\b|var\(|[{}<>;=]\s*$|^(on|data)-|\]:|^\[|^@|^[A-Z][a-z]+[A-Z]\w+$|^[A-Z\d_]+$|\/\*|=>|\b(ease|linear|solid|flex|grid|absolute|relative|rounded|bg|text|size|inset|border|opacity|transition)-/.test(
		key.replace(/\{\d+\}/g, "x"),
	);
const missing = new Map<string, string>();
const used = new Set<string>();
for (const folder of ["apps/web/src", "packages/ui/src"]) {
	for (const name of readdirSync(join(root, folder), { recursive: true })) {
		const file = join(root, folder, String(name));
		if (!isInterface(file)) continue;
		for (const { key } of findTexts(readFileSync(file, "utf8"), file)) {
			const known = keyFor(key, file, dictionary);
			if (known) used.add(known);
			else if (!looksLikeCode(key)) missing.set(key, String(name));
		}
	}
}
if (process.argv.includes("--json")) console.log(JSON.stringify([...missing]));
else {
	for (const [key, file] of missing)
		console.log(`${file.padEnd(38)} ${JSON.stringify(key)}`);
	console.log(
		`\n${missing.size} without a translation, ${Object.keys(dictionary).length} translated.`,
	);
}
