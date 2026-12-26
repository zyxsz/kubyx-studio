import { toCodeMention } from "@kubyx-studio/api/contract";
import type { OutputLine, StudioOutput } from "@kubyx-studio/api/editor";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import { Spinner } from "@kubyx-studio/ui/components/spinner";
import { CloseIcon } from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { api } from "@/lib/api";
import { IconButton } from "./parts";
import { type EditorSession, nameOf } from "./session";
import type { OnMention } from "./thread-choices";

type Row = OutputLine & { key: number; times: number };
const MOST = 1500;

/** The same line again and again is one, with a count. */
function toRows(lines: OutputLine[]) {
	const rows: Row[] = [];
	for (const [key, line] of lines.slice(-MOST).entries()) {
		const last = rows.at(-1);
		if (last?.text === line.text) last.times += 1;
		else rows.push({ ...line, key, times: 1 });
	}
	return rows;
}

const looks: Record<OutputLine["level"], string> = {
	info: "text-muted-foreground",
	warning: "text-warning",
	error: "text-destructive",
	trace: "text-soft pl-4",
};

/** What Studio says, with the way into the code. It's only read while this is open. */
export function OutputPanel({
	session,
	onMention,
	onClose,
}: {
	session: EditorSession;
	onMention: OnMention;
	onClose: () => void;
}) {
	const [output, setOutput] = React.useState<StudioOutput | null>(null);
	const [shown, setShown] = React.useState<"all" | "problems">("all");
	const [height, setHeight] = React.useState(220);
	const list = React.useRef<HTMLDivElement>(null);
	const isAtEnd = React.useRef(true);
	React.useEffect(
		() =>
			api.editor.output.subscribe(
				{ id: session.projectId },
				{ onData: setOutput },
			).unsubscribe,
		[session],
	);
	const rows = React.useMemo(() => {
		const all = toRows(output?.lines ?? []);
		return shown === "all" ? all : all.filter(({ level }) => level !== "info");
	}, [output, shown]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: new lines come at the end.
	React.useLayoutEffect(() => {
		if (isAtEnd.current && list.current) {
			list.current.scrollTop = list.current.scrollHeight;
		}
	}, [rows]);

	/** The error itself, and how it came about. */
	const fix = (at: number) => {
		const said = [rows[at]];
		for (const row of rows.slice(at + 1)) {
			if (row.level !== "trace") break;
			said.push(row);
		}
		const source = said.find((row) => row?.source)?.source;
		const where = source
			? ` in ${toCodeMention({ path: source.path, from: source.line })}`
			: "";
		onMention({
			text: `Fix this error from Studio${where}:\n\n\`\`\`\n${said
				.map((row) => row?.text)
				.join("\n")}\n\`\`\``,
		});
	};
	const { studio } = output ?? {};
	return (
		<section
			aria-label="Output of Studio"
			data-slot="studio-output"
			style={{ height }}
			className="border-divider relative flex shrink-0 flex-col border-t bg-[#131216]"
		>
			{/* biome-ignore lint/a11y/noStaticElementInteractions: the height isn't needed to use anything. */}
			<div
				onPointerDown={(event) => {
					event.preventDefault();
					const start = event.clientY + height;
					const onMove = ({ clientY }: PointerEvent) =>
						setHeight(Math.min(560, Math.max(110, start - clientY)));
					window.addEventListener("pointermove", onMove);
					window.addEventListener(
						"pointerup",
						() => window.removeEventListener("pointermove", onMove),
						{ once: true },
					);
				}}
				className="hover:bg-foreground/14 absolute inset-x-0 -top-0.5 z-5 h-1 cursor-row-resize transition-colors duration-150"
			/>
			<header className="text-2sm flex h-9.5 shrink-0 items-center gap-2.5 pr-2 pl-3.5">
				<span className="font-medium">Output</span>
				<span className="text-soft min-w-0 flex-1 truncate text-xs">
					{studio
						? `${studio.name}${studio.isPlaying ? ", playing" : ""}`
						: output
							? "No Studio is open"
							: ""}
				</span>
				<SegmentedControl
					aria-label="Which lines are shown"
					value={shown}
					onValueChange={setShown}
				>
					<SegmentedControlItem value="all" className="px-2.5">
						All
					</SegmentedControlItem>
					<SegmentedControlItem value="problems" className="px-2.5">
						Problems
					</SegmentedControlItem>
				</SegmentedControl>
				<IconButton
					icon={CloseIcon}
					label="Close the output"
					onClick={onClose}
					className="size-6.5"
				/>
			</header>
			<div
				ref={list}
				onScroll={({
					currentTarget: { scrollTop, scrollHeight, clientHeight },
				}) => {
					isAtEnd.current = scrollHeight - scrollTop - clientHeight < 24;
				}}
				className="min-h-0 flex-1 overflow-y-auto pb-2 font-mono text-xs leading-relaxed select-text"
			>
				{!output && (
					<div className="grid h-full place-items-center">
						<Spinner />
					</div>
				)}
				{output && rows.length === 0 && (
					<p className="text-soft px-3.5 pt-1 font-sans text-pretty">
						{!studio
							? "Open one of this Project’s places in Studio, and what its scripts print shows up here."
							: shown === "problems"
								? "No warnings and no errors."
								: "Nothing was printed yet."}
					</p>
				)}
				{rows.map(({ key, text, level, source, times }, index) => (
					<div
						key={key}
						style={{
							contentVisibility: "auto",
							containIntrinsicBlockSize: "auto 20px",
						}}
						className={cn(
							"group/line hover:bg-foreground/3 flex items-start gap-3 px-3.5 py-px",
							looks[level],
						)}
					>
						<span className="min-w-0 flex-1 [overflow-wrap:anywhere] whitespace-pre-wrap">
							{text}
							{times > 1 && <span className="text-soft"> ×{times}</span>}
						</span>
						{level === "error" && (
							<button
								type="button"
								onClick={() => fix(index)}
								className={cn(
									"text-muted-foreground hover:text-foreground shrink-0 cursor-pointer rounded font-sans opacity-0 group-hover/line:opacity-100 focus-visible:opacity-100",
									focusRing,
								)}
							>
								Fix with an agent
							</button>
						)}
						{source && (
							<button
								type="button"
								title={`${source.path}:${source.line}`}
								onClick={() =>
									void session.open(source.path, { from: source.line })
								}
								className={cn(
									"text-muted-foreground hover:text-foreground shrink-0 cursor-pointer rounded underline decoration-dotted underline-offset-3",
									focusRing,
								)}
							>
								{nameOf(source.path)}:{source.line}
							</button>
						)}
					</div>
				))}
			</div>
		</section>
	);
}
