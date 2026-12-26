/** Fonts that come with the app, and Windows' own. Any other installed font works too, by its name. */
export const fonts = [
	{ value: "Geist Variable", label: "Geist" },
	{ value: "Inter Variable", label: "Inter" },
	{ value: "Figtree Variable", label: "Figtree" },
	{ value: "Manrope Variable", label: "Manrope" },
	{ value: "Atkinson Hyperlegible Next Variable", label: "Atkinson" },
	{ value: "Segoe UI Variable Text", label: "Segoe UI" },
];

export const codeFonts = [
	{ value: "Geist Mono Variable", label: "Geist Mono" },
	{ value: "JetBrains Mono Variable", label: "JetBrains Mono" },
	{ value: "Fira Code Variable", label: "Fira Code" },
	{ value: "Cascadia Code", label: "Cascadia Code" },
	{ value: "Consolas", label: "Consolas" },
];

/** The size of normal text, in pixels. Everything else grows with it. */
export const textSizes = [13, 14, 15, 16, 17, 18] as const;

/** How wide a conversation gets. A smaller window always wins. */
export const threadWidths = [
	{ value: "comfortable", label: "Comfortable", width: "840px" },
	{ value: "wide", label: "Wide", width: "1080px" },
	{ value: "full", label: "Full", width: "100%" },
] as const;
type ThreadWidth = (typeof threadWidths)[number]["value"];

const quoted = (font: string) => `"${font.replace(/["\\]/g, "")}"`;

/** Changes the fonts, the text size and the width of conversations in the whole app. */
export function applyAppearance(
	{
		font,
		codeFont,
		textSize,
		threadWidth,
	}: {
		font: string;
		codeFont: string;
		textSize: number;
		threadWidth: ThreadWidth;
	},
	root = document.documentElement,
) {
	root.style.setProperty(
		"--app-font",
		`${quoted(font)}, "Geist Variable", sans-serif`,
	);
	root.style.setProperty(
		"--app-code-font",
		`${quoted(codeFont)}, "Geist Mono Variable", monospace`,
	);
	root.style.setProperty("--text-scale", String(textSize / 14));
	const { width } =
		threadWidths.find(({ value }) => value === threadWidth) ?? threadWidths[0];
	root.style.setProperty("--thread-width", width);
	// Otherwise it loads when the first code shows up, and lines wrap differently a moment later.
	void document.fonts.load(`12px ${quoted(codeFont)}`);
}
