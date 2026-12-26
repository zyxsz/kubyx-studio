import ts from "typescript";

// Finds the texts of an interface in its source. The plugin and the list of missing translations both use it.

export type Text = {
	kind: "jsx" | "attribute" | "string" | "template";
	/** What the dictionary calls it: the English text, with {0} for values. */
	key: string;
	from: number;
	to: number;
	/** Where the values of a template are, in order. */
	values?: { from: number; to: number }[];
	/** Spaces around a text between two elements count. */
	before?: string;
	after?: string;
	/** One small word, which is as often a name in the code as it's a text. Only its place says which. */
	isWord?: boolean;
};

/** These belong to the code, whatever is in them. */
const names = new Set([
	"className",
	"d",
	"id",
	"value",
	"type",
	"kind",
	"state",
	"status",
	"key",
	"to",
	"view",
	"tool",
	"href",
	"src",
	"role",
	"data-slot",
	"data-tour",
	"variant",
	"side",
	"align",
	"family",
	"code",
]);
const asks = new Set([
	"startsWith",
	"endsWith",
	"includes",
	"indexOf",
	"split",
	"replace",
	"replaceAll",
	"match",
	"matches",
	"closest",
	"querySelector",
	"querySelectorAll",
	"getAttribute",
	"setAttribute",
	"getItem",
	"setItem",
	"addEventListener",
	"createElement",
	"cn",
	"cva",
]);
/** Functions that put a number and a word together. */
const counts = /^(count|plural|amount|many|number)/i;

const entities: Record<string, string> = {
	"&amp;": "&",
	"&lt;": "<",
	"&gt;": ">",
	"&nbsp;": "\u00a0",
	"&quot;": '"',
};

/** What React makes of a text between two elements. */
function toJsxText(raw: string) {
	const lines = raw.split("\n");
	let text = "";
	lines.forEach((line, index) => {
		let part = line.replaceAll("\t", " ");
		if (index > 0) part = part.replace(/^ +/, "");
		if (index < lines.length - 1) part = part.replace(/ +$/, "");
		if (!part) return;
		text += text && index > 0 ? ` ${part}` : part;
	});
	return text.replace(/&\w+;/g, (sign) => entities[sign] ?? sign);
}

function nameOfCall({ expression }: ts.CallExpression) {
	if (ts.isIdentifier(expression)) return expression.text;
	return ts.isPropertyAccessExpression(expression) ? expression.name.text : "";
}

/** Whether a string can be something the user reads, by where it stands. */
function isRead(node: ts.Node) {
	const { parent } = node;
	if (ts.isJsxAttribute(parent)) return !names.has(parent.name.getText());
	if (ts.isPropertyAssignment(parent)) {
		if (parent.name === node) return false;
		const name = parent.name;
		return !(
			(ts.isIdentifier(name) || ts.isStringLiteral(name)) &&
			names.has(name.text)
		);
	}
	if (
		ts.isCaseClause(parent) ||
		ts.isLiteralTypeNode(parent) ||
		ts.isElementAccessExpression(parent) ||
		ts.isImportDeclaration(parent) ||
		ts.isExportDeclaration(parent) ||
		ts.isEnumMember(parent)
	) {
		return false;
	}
	if (ts.isBinaryExpression(parent)) {
		const { kind } = parent.operatorToken;
		return ![
			ts.SyntaxKind.EqualsEqualsEqualsToken,
			ts.SyntaxKind.ExclamationEqualsEqualsToken,
			ts.SyntaxKind.EqualsEqualsToken,
			ts.SyntaxKind.InKeyword,
		].includes(kind);
	}
	if (ts.isCallExpression(parent)) return !asks.has(nameOfCall(parent));
	return true;
}

/** A small word is only a text where a number or a choice stands beside it. */
function isWordRead(node: ts.Node): boolean {
	const { parent } = node;
	if (ts.isCallExpression(parent)) return counts.test(nameOfCall(parent));
	if (ts.isConditionalExpression(parent) && parent.condition !== node) {
		let up: ts.Node = parent;
		while (
			ts.isConditionalExpression(up) ||
			ts.isParenthesizedExpression(up) ||
			ts.isBinaryExpression(up)
		) {
			up = up.parent;
		}
		return (
			(ts.isJsxExpression(up) && !ts.isJsxAttribute(up.parent)) ||
			ts.isTemplateSpan(up)
		);
	}
	return false;
}

const LETTERS = /\p{L}{2}/u;

export function findTexts(source: string, file: string): Text[] {
	const tree = ts.createSourceFile(
		file,
		source,
		ts.ScriptTarget.Latest,
		true,
		file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
	);
	const found: Text[] = [];
	const visit = (node: ts.Node) => {
		if (ts.isTypeNode(node) || ts.isImportDeclaration(node)) return;
		const range = { from: node.getStart(tree), to: node.getEnd() };
		if (ts.isJsxText(node)) {
			const text = toJsxText(source.slice(node.getFullStart(), node.getEnd()));
			const key = text.trim();
			if (LETTERS.test(key)) {
				found.push({
					kind: "jsx",
					key,
					from: node.getFullStart(),
					to: node.getEnd(),
					before: text.match(/^ */)?.[0],
					after: text.match(/ *$/)?.[0],
				});
			}
			return;
		}
		if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
			if (!LETTERS.test(node.text) || !isRead(node)) return;
			if (ts.isTaggedTemplateExpression(node.parent)) return;
			const isWord = /^\p{Ll}[\p{L}-]*$/u.test(node.text);
			if (isWord && !isWordRead(node)) return;
			found.push({
				kind: ts.isJsxAttribute(node.parent) ? "attribute" : "string",
				key: node.text,
				isWord,
				...range,
			});
			return;
		}
		if (
			ts.isTemplateExpression(node) &&
			!ts.isTaggedTemplateExpression(node.parent) &&
			isRead(node)
		) {
			const key = node.templateSpans.reduce(
				(all, span, index) => `${all}{${index}}${span.literal.text}`,
				node.head.text,
			);
			if (LETTERS.test(key.replace(/\{\d+\}/g, ""))) {
				found.push({
					kind: "template",
					key,
					...range,
					values: node.templateSpans.map(({ expression }) => ({
						from: expression.getFullStart(),
						to: expression.getEnd(),
					})),
				});
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(tree);
	return found;
}

/** A text can mean something else in one file. Then the dictionary has it as "Open@@studios-page". */
export const keyFor = (
	key: string,
	file: string,
	dictionary: Record<string, string>,
) => {
	const name = file.replace(/^.*[\\/]/, "").replace(/\.\w+$/, "");
	const own = `${key}@@${name}`;
	return own in dictionary ? own : key in dictionary ? key : null;
};

export const isInterface = (file: string) =>
	/(apps[\\/]web|packages[\\/]ui)[\\/]src[\\/].*\.tsx?$/.test(file) &&
	!/\.(test|stories|gen)\.|[\\/]env\.ts$|[\\/]language\.ts$|\.d\.ts$/.test(
		file,
	);
