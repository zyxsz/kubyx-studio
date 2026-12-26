import {
	CODE_THEME,
	GrowingCode,
	languageOf,
	loadHighlighter,
	readyHighlighter,
	tokenize,
} from "@kubyx-studio/ui/lib/code";
import { chase } from "@kubyx-studio/ui/lib/conversation-motion";
import { cn } from "@kubyx-studio/ui/lib/utils";
import {
	parseDiffFromFile,
	parsePatchFiles,
	setLanguageOverride,
} from "@pierre/diffs";
import { FileDiff } from "@pierre/diffs/react";
import * as React from "react";

const surface =
	"relative overflow-hidden rounded-lg bg-card font-mono text-foreground/85 text-xs/(--code-line) [tab-size:4]";

/** Colored lines of code. It keeps coloring correctly while code is still being written. */
function useCodeLines(code: string, name: string) {
	const { highlighter, language } = useHighlighter(name);
	return React.useMemo(
		() => tokenize(highlighter, code, language).map(toLine),
		[highlighter, code, language],
	);
}

const toLine = (tokens: ReturnType<typeof tokenize>[number], index: number) => (
	<React.Fragment key={index}>
		{tokens.map((token, position) => (
			<span key={position} style={{ color: token.color }}>
				{token.content}
			</span>
		))}
	</React.Fragment>
);

/** The highlighter for a file, once it's loaded. */
function useHighlighter(name: string) {
	const language = languageOf(name);
	const [highlighter, setHighlighter] = React.useState(() =>
		readyHighlighter(language),
	);
	React.useEffect(() => {
		let isCurrent = true;
		loadHighlighter(language).then((loaded) => {
			if (isCurrent) setHighlighter(loaded);
		});
		return () => {
			isCurrent = false;
		};
	}, [language]);
	const isReady = highlighter?.hasLoadedLanguages([language]);
	return { highlighter: isReady ? highlighter : undefined, language };
}

/** Code with syntax colors, such as in a message. */
function CodeBlock({
	code,
	name = "",
	wrap = false,
	className,
	...props
}: Omit<React.ComponentProps<"pre">, "children"> & {
	code: string;
	/** A file name or a language, to pick the colors. */
	name?: string;
	/** Breaks long lines instead of scrolling. For commands. */
	wrap?: boolean;
}) {
	const lines = useCodeLines(code, name);
	return (
		<pre
			data-slot="code-block"
			className={cn(
				surface,
				"overflow-x-auto px-3.5 py-2.5 select-text",
				className,
			)}
			{...props}
		>
			{lines.map((line, index) => (
				<span
					key={index}
					className={cn(
						"block min-h-(--code-line)",
						wrap
							? "[overflow-wrap:anywhere] whitespace-pre-wrap"
							: "whitespace-pre",
					)}
				>
					{line}
				</span>
			))}
		</pre>
	);
}

/** So many lines of live code are on the page. Four can be seen, and more slide by when several arrive at once. */
const SHOWN = 12;

/** Finished lines never draw again. */
const LiveLine = React.memo(function LiveLine({
	number,
	tokens,
}: {
	number: number;
	tokens: ReturnType<typeof tokenize>[number];
}) {
	return (
		<span className="border-success/60 block min-h-(--code-line) border-l-2 pr-4 whitespace-pre">
			<span className="text-faint inline-block min-w-[38px] pr-4 text-right select-none">
				{number}
			</span>
			{toLine(tokens, 0)}
		</span>
	);
});

/** Code as it's being written. The window keeps its height, and the newest line is always at the bottom. */
function LiveCode({
	code,
	name,
	firstLine = 1,
	className,
}: {
	code: string;
	name: string;
	firstLine?: number;
	className?: string;
}) {
	const { highlighter, language } = useHighlighter(name);
	const growing = React.useRef<GrowingCode>(null);
	const lines = React.useMemo(() => {
		growing.current ??= new GrowingCode();
		return growing.current.read(highlighter, code, language);
	}, [highlighter, code, language]);
	React.useEffect(() => () => growing.current?.close(), []);
	// Older lines are out of sight.
	const from = Math.max(0, lines.length - SHOWN);
	const content = React.useRef<HTMLPreElement>(null);
	const before = React.useRef(lines.length);
	React.useLayoutEffect(() => {
		const added = lines.length - before.current;
		before.current = lines.length;
		const line = content.current?.firstElementChild;
		if (added > 0 && content.current && line) {
			const height = line.getBoundingClientRect().height;
			chase(content.current, added * height);
		}
	}, [lines.length]);
	return (
		<div
			data-slot="live-code"
			className={cn(
				surface,
				"before:from-card after:to-card flex h-24 flex-col justify-end before:absolute before:inset-x-0 before:top-0 before:z-1 before:h-6.5 before:bg-linear-to-b before:to-transparent after:absolute after:inset-y-0 after:right-0 after:w-9 after:bg-linear-to-r after:from-transparent",
				className,
			)}
		>
			<pre ref={content} className="pb-1.5">
				{lines.slice(from).map((tokens, index) => (
					<LiveLine
						key={from + index}
						number={firstLine + from + index}
						tokens={tokens}
					/>
				))}
			</pre>
		</div>
	);
}

const diffStyle = {
	"--diffs-font-family": "var(--app-code-font)",
	"--diffs-font-size": "calc(12px * var(--text-scale))",
	"--diffs-line-height": "var(--code-line)",
	"--diffs-tab-size": "4",
	"--diffs-gap-block": "6px",
	"--diffs-addition-color-override": "#7fcf9f",
	"--diffs-deletion-color-override": "#f4585e",
	"--diffs-bg-addition-emphasis-override": "#457059",
	"--diffs-bg-deletion-emphasis-override": "#853a43",
	"--diffs-fg-number-override": "#6a6770",
} as React.CSSProperties;

/** What changed in a file. Built on Diffs (diffs.com), with the exact words that changed marked. */
function CodeDiff({
	name,
	before = "",
	after = "",
	patch,
	layout = "unified",
	className,
}: {
	/** The file's name. It also picks the syntax colors. */
	name: string;
	/** The whole file before and after. */
	before?: string;
	after?: string;
	/** Or only the parts that changed, as a unified diff. */
	patch?: string;
	layout?: "unified" | "split";
	className?: string;
}) {
	const file = React.useMemo(() => {
		const lang = languageOf(name);
		if (patch === undefined) {
			return parseDiffFromFile(
				{ name, contents: before, lang },
				{ name, contents: after, lang },
			);
		}
		const parsed = parsePatchFiles(patch)[0]?.files[0];
		return parsed && setLanguageOverride(parsed, lang);
	}, [name, before, after, patch]);
	const isNew = file?.type === "new" || (file?.deletionLines.length ?? 1) === 0;
	const options = React.useMemo(
		() =>
			({
				theme: CODE_THEME,
				themeType: "dark",
				diffStyle: layout,
				diffIndicators: "bars",
				hunkSeparators: "simple",
				lineDiffType: "word-alt",
				overflow: "scroll",
				disableFileHeader: true,
				unsafeCSS:
					":host(:hover) [data-code]::-webkit-scrollbar-thumb { background-color: rgb(220 216 232 / 22%) }",
				// A new file is all additions, so the bars say enough.
				disableBackground: isNew,
			}) as const,
		[layout, isNew],
	);
	if (!file) return null;
	return (
		<div
			data-slot="code-diff"
			className={cn(
				"bg-card max-h-80 overflow-auto rounded-lg select-text",
				className,
			)}
		>
			<FileDiff fileDiff={file} options={options} style={diffStyle} />
		</div>
	);
}

export { CodeBlock, CodeDiff, LiveCode, useCodeLines };
