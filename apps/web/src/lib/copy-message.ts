import { mentions } from "@kubyx-studio/api/contract";

const safe = (text: string) =>
	text.replace(
		/[&<>"]/g,
		(sign) =>
			({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[sign] ?? "",
	);

/** What's pasted elsewhere: the names of what's tagged, without the way the app writes them down. */
export const toWords = (text: string) =>
	text.replace(mentions, (_, name, kind) =>
		kind === "skill" ? `$${name}` : name,
	);

/** The same for the message box, which makes tags of them again. */
export function toTagged(text: string) {
	let html = "";
	let from = 0;
	for (const {
		0: whole,
		1: name = "",
		2: kind,
		3: id = "",
		index,
	} of text.matchAll(mentions)) {
		html += safe(text.slice(from, index));
		html +=
			kind === "attachment"
				? safe(name)
				: kind === "skill"
					? `<span data-skill-reference="${safe(id)}">$${safe(name)}</span>`
					: `<span data-tag-reference="${kind}:${safe(id)}">${safe(name)}</span>`;
		from = index + whole.length;
	}
	html += safe(text.slice(from));
	return html
		.split("\n")
		.map((line) => `<p>${line}</p>`)
		.join("");
}

export async function copyMessage(text: string) {
	const words = toWords(text);
	if (words === text) return navigator.clipboard.writeText(text);
	const as = (type: string, value: string) => new Blob([value], { type });
	await navigator.clipboard.write([
		new ClipboardItem({
			"text/plain": as("text/plain", words),
			"text/html": as("text/html", toTagged(text)),
		}),
	]);
}
