import { mentions, readCodeMention } from "@kubyx-studio/api/contract";
import type { MessagePart } from "./agent";

export type LoadedImage = {
	id: string;
	name: string;
	mediaType: string;
	data: string;
};

/** Names that are used twice get a number, so a name always means one picture. */
function toLabels(images: LoadedImage[]) {
	const used = new Set<string>();
	return new Map(
		images.map(({ id, name }) => {
			let label = name || "Image";
			for (let count = 2; used.has(label); count += 1) {
				label = `${name} (${count})`;
			}
			used.add(label);
			return [id, label];
		}),
	);
}

/**
 * A message the way an agent should read it. Each picture comes right after the words that mention it, under the same
 * name, so "make this one bigger" is never a guess. Pictures that aren't mentioned come last.
 */
export function toParts(text: string, images: LoadedImage[]): MessagePart[] {
	const labels = toLabels(images);
	const waiting = new Map(images.map((image) => [image.id, image]));
	const parts: MessagePart[] = [];
	const skills = new Set<string>();
	let words = "";
	const flush = () => {
		if (words.trim()) parts.push({ type: "text", text: words });
		words = "";
	};
	const show = (image: LoadedImage) => {
		waiting.delete(image.id);
		parts.push({
			type: "image",
			name: labels.get(image.id) ?? image.name,
			mediaType: image.mediaType,
			data: image.data,
		});
	};
	let from = 0;
	for (const match of text.matchAll(mentions)) {
		const [whole, name = "", kind, target = ""] = match;
		words += text.slice(from, match.index);
		from = match.index + whole.length;
		if (kind === "skill") {
			words += `$${target}`;
			skills.add(target);
			continue;
		}
		if (kind === "design" || kind === "model") {
			words += `[${kind === "design" ? "Design" : "3D model"} “${name}”, id: ${target}]`;
			continue;
		}
		if (kind === "workflow") {
			words += `[Workflow “${name}”, id: ${target}]`;
			continue;
		}
		if (kind === "code") {
			const { path, from: first, to: last } = readCodeMention(target);
			const lines = first === last ? `line ${first}` : `lines ${first}–${last}`;
			words += `\`${path}\`${first ? ` (${lines})` : ""}`;
			continue;
		}
		words += `[${labels.get(target) ?? name}]`;
		const image = waiting.get(target);
		if (!image) continue;
		flush();
		show(image);
	}
	words += text.slice(from);
	flush();
	for (const image of [...waiting.values()]) {
		parts.push({ type: "text", text: `[${labels.get(image.id)}]` });
		show(image);
	}
	return [
		...parts,
		...[...skills].map((name) => ({ type: "skill", name }) as const),
	];
}

/** A message in plain words, for titles. */
export const toPlainText = (text: string) =>
	text.replace(mentions, (_, name, kind, target) => {
		if (kind === "skill") return `$${target}`;
		return kind === "attachment" ? "" : name;
	});
