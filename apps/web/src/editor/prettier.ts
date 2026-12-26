import type { Plugin } from "prettier";

// Prettier runs right here, and only loads when something is formatted with it for the first time.

const kinds: [RegExp, string, (() => Promise<{ default: Plugin }>)[]][] = [
	[
		/\.(json|jsonc|json5)$|(^|\/)\.(luaurc|prettierrc)$/i,
		"json",
		[
			() => import("prettier/plugins/babel"),
			() => import("prettier/plugins/estree") as Promise<{ default: Plugin }>,
		],
	],
	[
		/\.([cm]?ts|tsx)$/i,
		"typescript",
		[
			() => import("prettier/plugins/typescript"),
			() => import("prettier/plugins/estree") as Promise<{ default: Plugin }>,
		],
	],
	[
		/\.([cm]?js|jsx)$/i,
		"babel",
		[
			() => import("prettier/plugins/babel"),
			() => import("prettier/plugins/estree") as Promise<{ default: Plugin }>,
		],
	],
	[
		/\.(md|mdx|markdown)$/i,
		"markdown",
		[() => import("prettier/plugins/markdown")],
	],
	[/\.css$/i, "css", [() => import("prettier/plugins/postcss")]],
	[/\.html?$/i, "html", [() => import("prettier/plugins/html")]],
	[/\.ya?ml$/i, "yaml", [() => import("prettier/plugins/yaml")]],
];

/** Null when Prettier doesn't know this kind of file. */
export async function formatHere(path: string, text: string, tabSize: number) {
	const [, parser, load] = kinds.find(([files]) => files.test(path)) ?? [];
	if (!parser || !load) return null;
	const [{ format }, ...plugins] = await Promise.all([
		import("prettier/standalone"),
		...load.map((one) => one()),
	]);
	const isTabs = /^\t/m.test(text);
	const spaces = text.match(/^( {2,8})\S/m)?.[1]?.length;
	return await format(text, {
		parser,
		plugins: plugins.map((plugin) => plugin.default),
		useTabs: isTabs,
		tabWidth: spaces ?? tabSize,
	});
}
