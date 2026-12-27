import { useCodeLines } from "@kubyx-studio/ui/components/code-block";
import { DiffStat } from "@kubyx-studio/ui/components/step";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { layOut, type OutputLine } from "@/lib/command-output";
import { fileProps } from "@/lib/open-file";
import { Silent } from "./step-output";

/** More than anyone reads here, and it keeps opening a step quick. */
const MOST = 400;

type CodeLine = Extract<OutputLine, { kind: "add" | "del" | "plain" }>;
type Group = CodeLine[] | Exclude<OutputLine, CodeLine>;

const isCode = (line: OutputLine): line is CodeLine =>
	line.kind === "add" || line.kind === "del" || line.kind === "plain";

/** Lines of the same file that follow each other. They're colored together. */
function groupsOf(lines: OutputLine[]) {
	const groups: Group[] = [];
	for (const line of lines) {
		const before = groups.at(-1);
		if (!isCode(line)) groups.push(line);
		else if (Array.isArray(before) && before[0]?.file === line.file) {
			before.push(line);
		} else groups.push([line]);
	}
	return groups;
}

const tones = {
	add: "bg-success/10 border-success/60",
	del: "bg-destructive/10 border-destructive/60 opacity-75",
	plain: "border-transparent",
};

function CodeLines({ lines }: { lines: CodeLine[] }) {
	const [first] = lines;
	const colored = useCodeLines(
		lines.map(({ text }) => text).join("\n"),
		first?.file ?? "",
	);
	const digits = Math.max(
		0,
		...lines.map(({ number }) => String(number ?? "").length),
	);
	return lines.map(({ kind, number, text }, index) => (
		<div
			// biome-ignore lint/suspicious/noArrayIndexKey: lines never change places.
			key={index}
			className={cn("flex border-l-2 pr-3.5 pl-3", tones[kind])}
		>
			{digits > 0 && (
				<span
					style={{ width: `calc(${Math.max(3, digits)}ch + 14px)` }}
					className="text-faint shrink-0 pr-3.5 text-right select-none"
				>
					{number}
				</span>
			)}
			<span className="min-h-(--code-line) min-w-0 flex-1 [overflow-wrap:anywhere] whitespace-pre-wrap">
				{colored[index] ?? text}
			</span>
		</div>
	));
}

function Part({ group }: { group: Group }) {
	if (Array.isArray(group)) return <CodeLines lines={group} />;
	if (group.kind === "file") {
		return (
			<p className="text-foreground/90 mb-1 px-3.5 font-sans font-medium [overflow-wrap:anywhere] not-first:mt-2.5">
				<span {...fileProps(group.text)}>{group.text}</span>
			</p>
		);
	}
	if (group.kind === "stat") {
		return (
			<div className="flex items-center gap-3 px-3.5 py-0.5">
				<span {...fileProps(group.text)} className="min-w-0 truncate">
					{group.text}
				</span>
				<DiffStat added={group.added} removed={group.removed} />
			</div>
		);
	}
	return <p className="text-faint px-3.5">{group.text}</p>;
}

/** What a command said, laid out for people: code in its colors with its line numbers, matches below their file, and changes in green and red. */
export function ReadableOutput({
	children,
	command,
	className,
}: {
	children: string;
	/** It says which file the output is from. */
	command?: string;
	className?: string;
}) {
	const lines = React.useMemo(
		() => layOut(children, command),
		[children, command],
	);
	const groups = React.useMemo(() => groupsOf(lines.slice(0, MOST)), [lines]);
	// Some tools add how long it took, also when there was nothing else.
	if (lines.every((line) => line.kind === "plain" && !line.text.trim())) {
		return <Silent />;
	}
	return (
		<div
			className={cn(
				"bg-card text-foreground/80 max-h-72 overflow-auto rounded-lg py-2.5 font-mono text-xs/(--code-line) [tab-size:4] select-text",
				className,
			)}
		>
			{groups.map((group, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: they never change places.
				<Part key={index} group={group} />
			))}
			{lines.length > MOST && (
				<p className="text-faint px-3.5 pt-2 font-sans">
					{lines.length - MOST} more lines
				</p>
			)}
		</div>
	);
}
