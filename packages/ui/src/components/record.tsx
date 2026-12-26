import { CodeBlock } from "@kubyx-studio/ui/components/code-block";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { ArrowRightIcon } from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

// Rows for looking something up: dense, one line each, and everything behind them opens in place.

/** One line that opens. What's inside is only drawn while it's open, so a list can have thousands. */
function RecordRow({
	icon,
	tone = "quiet",
	title,
	detail,
	aside,
	isMono = false,
	open: controlledOpen,
	defaultOpen = false,
	onOpenChange,
	children,
}: {
	icon?: IconShape;
	tone?: "quiet" | "problem";
	title: React.ReactNode;
	/** The beginning of what's inside. */
	detail?: React.ReactNode;
	/** Small facts on the right, such as how long it took. */
	aside?: React.ReactNode;
	/** The title is a name from code. */
	isMono?: boolean;
	open?: boolean;
	defaultOpen?: boolean;
	onOpenChange?: (open: boolean) => void;
	/** Without it, the row doesn't open. */
	children?: () => React.ReactNode;
}) {
	const [ownOpen, setOwnOpen] = React.useState(defaultOpen);
	const isOpen = children !== undefined && (controlledOpen ?? ownOpen);
	const line = (
		<>
			{icon && (
				<Icon
					icon={icon}
					size={14}
					className={cn(
						"shrink-0",
						tone === "problem" ? "text-destructive" : "text-soft",
					)}
				/>
			)}
			<span
				className={cn(
					"max-w-1/2 shrink-0 truncate",
					isMono && "font-mono text-[0.94em]",
					tone === "problem" && "text-destructive",
				)}
			>
				{title}
			</span>
			<span className="text-soft min-w-0 flex-1 truncate">{detail}</span>
			{aside && (
				<span className="text-soft flex shrink-0 items-center gap-3 text-xs tabular-nums">
					{aside}
				</span>
			)}
			{children && (
				<Icon
					icon={ArrowRightIcon}
					size={13}
					className={cn(
						"text-faint ease-swift shrink-0 transition-[rotate] duration-150",
						isOpen && "rotate-90",
					)}
				/>
			)}
		</>
	);
	const style =
		"text-2sm flex h-8 w-full min-w-0 items-center gap-2.5 rounded-[9px] px-2 text-left";
	return (
		<div data-slot="record-row" className="min-w-0">
			{children ? (
				<button
					type="button"
					aria-expanded={isOpen}
					onClick={() => {
						setOwnOpen(!isOpen);
						onOpenChange?.(!isOpen);
					}}
					className={cn(
						style,
						"hover:bg-hover cursor-pointer transition-colors duration-100 select-none",
						focusRing,
					)}
				>
					{line}
				</button>
			) : (
				<div className={style}>{line}</div>
			)}
			{isOpen && (
				<div className={cn("pt-1 pr-2 pb-3", icon ? "pl-8" : "pl-2")}>
					{children?.()}
				</div>
			)}
		</div>
	);
}

/** Colors take time, and nobody reads that much of it closely. */
const MAX_COLORED = 20_000;

/** A piece of data under its name, with a button to copy it. */
function RecordData({
	label,
	text,
	language,
	action,
}: {
	label: string;
	text: string;
	/** For colors, such as "json". */
	language?: string;
	/** Usually a copy button. */
	action?: React.ReactNode;
}) {
	return (
		<section data-slot="record-data" className="min-w-0 not-first:pt-2.5">
			<h4 className="text-soft flex h-6 items-center gap-1 text-xs">
				{label}
				{action}
			</h4>
			{language && text.length <= MAX_COLORED ? (
				<CodeBlock
					code={text}
					name={language}
					wrap
					className="max-h-96 overflow-y-auto"
				/>
			) : (
				<pre className="text-foreground/85 max-h-96 overflow-y-auto rounded-lg bg-black/30 px-3.5 py-2.5 font-mono text-xs/(--code-line) [overflow-wrap:anywhere] whitespace-pre-wrap select-text">
					{text || "Nothing"}
				</pre>
			)}
		</section>
	);
}

export { RecordData, RecordRow };
