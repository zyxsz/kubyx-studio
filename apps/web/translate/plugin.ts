import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { findTexts, isInterface, keyFor } from "./texts";

const DICTIONARY = fileURLToPath(
	new URL("../../../packages/ui/src/languages/pt-BR.json", import.meta.url),
);

/** Puts `t` around every text that has a translation, before anything else reads the file. */
export function translate(
	source: string,
	file: string,
	dictionary: Record<string, string>,
) {
	const changes: { from: number; to: number; text: string }[] = [];
	for (const { kind, key, from, to, values, before, after } of findTexts(
		source,
		file,
	)) {
		const known = keyFor(key, file, dictionary);
		if (known === null) continue;
		const text = JSON.stringify(known);
		if (kind === "jsx") {
			const parts = [
				before && JSON.stringify(before),
				`__t(${text})`,
				after && JSON.stringify(after),
			].filter(Boolean);
			changes.push({ from, to, text: `{${parts.join("+")}}` });
		} else if (kind === "attribute") {
			changes.push({ from, to, text: `{__t(${text})}` });
		} else if (kind === "string") {
			changes.push({ from, to, text: `__t(${text})` });
		} else {
			// The values stay where they are, because there can be more texts in them.
			let last = from;
			(values ?? []).forEach((value, index) => {
				changes.push({
					from: last,
					to: value.from,
					text: index === 0 ? `__tt(${text},[(` : "),(",
				});
				last = value.to;
			});
			changes.push({ from: last, to, text: ")])" });
		}
	}
	if (changes.length === 0) return null;
	changes.sort((a, b) => a.from - b.from || a.to - b.to);
	let code = "";
	let last = 0;
	for (const change of changes) {
		// Lines keep their numbers, so errors still point at the right place.
		const lines = source.slice(change.from, change.to).split("\n").length - 1;
		code += source.slice(last, change.from) + change.text + "\n".repeat(lines);
		last = change.to;
	}
	const directive = source.match(/^\s*["']use \w+["'];?/)?.[0] ?? "";
	return `${directive}import { t as __t, tt as __tt } from "@kubyx-studio/ui/lib/language";${(code + source.slice(last)).slice(directive.length)}`;
}

export function languages(): Plugin {
	let dictionary: Record<string, string> = {};
	const read = () => {
		dictionary = JSON.parse(readFileSync(DICTIONARY, "utf8"));
	};
	return {
		name: "kubyx-languages",
		enforce: "pre",
		buildStart: read,
		configureServer(server) {
			read();
			server.watcher.add(DICTIONARY);
			server.watcher.on("change", (file) => {
				if (!file.replaceAll("\\", "/").endsWith("languages/pt-BR.json"))
					return;
				read();
				server.moduleGraph.invalidateAll();
				server.ws.send({ type: "full-reload" });
			});
		},
		transform(source, id) {
			const file = id.split("?")[0] ?? id;
			if (file !== id || !isInterface(file)) return null;
			const code = translate(source, file, dictionary);
			return code === null ? null : { code, map: null };
		},
	};
}
