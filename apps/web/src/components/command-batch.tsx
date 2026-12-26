import { CodeBlock } from "@kubyx-studio/ui/components/code-block";
import { Icon } from "@kubyx-studio/ui/components/icon";
import {
	AlertIcon,
	ArrowRightIcon,
	CodeIcon,
	SaveIcon,
	SearchIcon,
	TerminalIcon,
} from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import {
	type BatchPart,
	type CommandLabel,
	commentOf,
	labelOf,
	partsOf,
} from "@/lib/command";
import { fileProps } from "@/lib/open-file";
import { ReadableOutput } from "./readable-output";

export const commandIcons = {
	read: CodeIcon,
	search: SearchIcon,
	save: SaveIcon,
	run: TerminalIcon,
};

/** What a command did. Without an icon: its row already has one, and the same one below it again looks crowded. */
function Said({ label }: { label: CommandLabel }) {
	const { verb, target, path, lines } = label;
	return (
		<span className="flex min-w-0 items-baseline gap-1.5">
			<span className="text-soft shrink-0">{verb[1]}</span>
			<span {...fileProps(path, lines)} className="text-foreground/85 truncate">
				{target}
			</span>
		</span>
	);
}

function Part({ part }: { part: BatchPart }) {
	const { command, output, took, isFailed } = part;
	const [isOpen, setIsOpen] = React.useState(false);
	const label = labelOf(command);
	const code = commentOf(command)
		? command.replace(/^\s*#[^\n]*\n/, "")
		: command;
	return (
		<li>
			<button
				type="button"
				aria-expanded={isOpen}
				onClick={() => setIsOpen(!isOpen)}
				className={cn(
					"group/part hover:bg-hover -mx-2 flex h-7 w-[calc(100%+16px)] cursor-pointer items-center gap-2.5 rounded-md px-2 text-left text-xs transition-colors duration-100",
					focusRing,
				)}
			>
				{isFailed && (
					<Icon
						icon={AlertIcon}
						size={14}
						className="text-destructive shrink-0"
					/>
				)}
				{label && (
					<span className="max-w-[62%] shrink-0">
						<Said label={label} />
					</span>
				)}
				<code
					className={cn(
						"min-w-0 flex-1 truncate font-mono",
						label ? "text-faint" : "text-foreground/85",
					)}
				>
					{code !== label?.target && code.split("\n")[0]}
				</code>
				{took && !/^\d{1,2}(\.\d+)?ms$/.test(took) && (
					<span className="text-faint shrink-0 tabular-nums">{took}</span>
				)}
				<Icon
					icon={ArrowRightIcon}
					size={13}
					className={cn(
						"text-faint group-hover/part:text-foreground ease-swift shrink-0 transition-[rotate,color] duration-200",
						isOpen && "rotate-90",
					)}
				/>
			</button>
			{isOpen && (
				<div className="mt-0.5 mb-2.5 flex flex-col gap-1.5">
					<CodeBlock wrap code={code} className="max-h-40 overflow-y-auto" />
					<ReadableOutput command={command}>
						{output || "It said nothing."}
					</ReadableOutput>
				</div>
			)}
		</li>
	);
}

/** One call: what it did in words, what came back, and the command itself behind a click. */
export function CommandResult({
	command,
	output,
	isClear,
}: {
	command: string;
	output?: string;
	/** Its row already says what it does. */
	isClear: boolean;
}) {
	const [isOpen, setIsOpen] = React.useState(false);
	const title = labelOf(command);
	// When one of them already is what the row says, the list would only repeat it.
	const all = partsOf(command);
	const parts = all?.some(({ label }) => label?.target === title?.target)
		? null
		: all;
	const code = commentOf(command)
		? command.replace(/^\s*#[^\n]*\n/, "")
		: command;
	const block = (
		<CodeBlock wrap code={code} className="max-h-60 overflow-y-auto" />
	);
	return (
		<div className="flex flex-col gap-1.5">
			{!isClear && block}
			{isClear && parts && (
				<ul className="flex flex-col pb-0.5">
					{parts.map(({ label, code: one }, index) => (
						<li
							// biome-ignore lint/suspicious/noArrayIndexKey: they never change places.
							key={index}
							title={one}
							className="flex min-h-6 items-center text-xs"
						>
							{label && <Said label={label} />}
						</li>
					))}
				</ul>
			)}
			{output && <ReadableOutput command={command}>{output}</ReadableOutput>}
			{isClear && (
				<>
					<button
						type="button"
						aria-expanded={isOpen}
						onClick={() => setIsOpen(!isOpen)}
						className={cn(
							"text-faint hover:text-foreground flex h-6 w-fit cursor-pointer items-center gap-1 rounded-md text-xs transition-colors duration-100",
							focusRing,
						)}
					>
						{isOpen ? "Hide the command" : "Show the command"}
						<Icon
							icon={ArrowRightIcon}
							size={12}
							className={cn(
								"ease-swift transition-[rotate] duration-200",
								isOpen && "rotate-90",
							)}
						/>
					</button>
					{isOpen && block}
				</>
			)}
		</div>
	);
}

/** Commands that ran in one call: what each one did, and its own output behind a click. */
export function CommandBatch({ parts }: { parts: BatchPart[] }) {
	return (
		<ol className="flex flex-col">
			{parts.map((part, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: the commands never change places.
				<Part key={index} part={part} />
			))}
		</ol>
	);
}
