/** A number of tokens as a short label: "820", "4.2k", "251k", "1M". */
export function formatTokens(tokens: number) {
	if (tokens < 1000) return String(tokens);
	if (tokens < 999_500) {
		const thousands = tokens / 1000;
		return `${thousands < 10 ? Number(thousands.toFixed(1)) : Math.round(thousands)}k`;
	}
	return `${Number((tokens / 1_000_000).toFixed(1))}M`;
}
