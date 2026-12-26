/** Markdown as plain words on one line, for a short look at a long message. */
export function toPreview(markdown: string) {
	return (
		markdown
			// Code, tables and rules don't say much in one line.
			.replace(/```[\s\S]*?(```|$)/g, " ")
			.replace(/^\s*\|.*$/gm, " ")
			.replace(/^\s*([-*_]\s*){3,}$/gm, " ")
			.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
			.replace(/^\s*(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
			.replace(/(\*\*|__|~~|`)/g, "")
			.replace(/(^|\s)[*_](\S[^*_\n]*)[*_](?=\s|[.,;:!?]|$)/gm, "$1$2")
			.replace(/\s+/g, " ")
			.trim()
	);
}
