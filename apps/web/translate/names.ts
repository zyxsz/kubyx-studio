import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { findTexts, isInterface, keyFor } from "./texts";

// Finds texts that would be translated although the code uses them as a name, such as "done" for a picture. Those have
// to leave the dictionary, or the app breaks in every language but English.

const web = fileURLToPath(new URL("..", import.meta.url));
const dictionary: Record<string, string> = JSON.parse(
	readFileSync(
		new URL("../../../packages/ui/src/languages/pt-BR.json", import.meta.url),
		"utf8",
	),
);

const config = ts.getParsedCommandLineOfConfigFile(
	`${web}tsconfig.json`,
	{},
	{ ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} },
);
if (!config) throw new Error("tsconfig.json can't be read.");
const program = ts.createProgram(config.fileNames, config.options);
const checker = program.getTypeChecker();

/** The smallest part of a file that begins at a place. */
function nodeAt(file: ts.SourceFile, place: number) {
	let found: ts.Node = file;
	const visit = (node: ts.Node) => {
		if (node.getStart(file) > place || place >= node.end) return;
		found = node;
		ts.forEachChild(node, visit);
	};
	visit(file);
	return found;
}

/** Whether only a few exact strings fit. */
function isNames(type: ts.Type): boolean {
	const nothing = ts.TypeFlags.Undefined | ts.TypeFlags.Null;
	const kinds = type.isUnion()
		? type.types.filter(({ flags }) => !(flags & nothing))
		: [type];
	return (
		kinds.some((kind) => kind.isStringLiteral()) &&
		kinds.every(
			(kind) =>
				kind.isStringLiteral() || kind.flags & ts.TypeFlags.BooleanLiteral,
		)
	);
}

let problems = 0;
for (const file of program.getSourceFiles()) {
	if (file.isDeclarationFile || !isInterface(file.fileName)) continue;
	for (const { kind, key, from } of findTexts(file.text, file.fileName)) {
		if (kind !== "string" || keyFor(key, file.fileName, dictionary) === null)
			continue;
		const node = nodeAt(file, from);
		const type =
			ts.isStringLiteralLike(node) && checker.getContextualType(node);
		if (!type || !isNames(type)) continue;
		problems++;
		const { line } = file.getLineAndCharacterOfPosition(from);
		console.log(`${file.fileName}:${line + 1} uses "${key}" as a name`);
	}
}
console.log(
	problems ? `${problems} names` : "No name in the code is translated.",
);
process.exit(problems ? 1 : 0);
