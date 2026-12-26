import type { FoundIn } from "@kubyx-studio/api/editor";
import { Input } from "@kubyx-studio/ui/components/input";
import { Spinner } from "@kubyx-studio/ui/components/spinner";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { api } from "@/lib/api";
import { FileIcon } from "./file-icon";
import { type EditorSession, nameOf, useSession } from "./session";

const WAIT = 220;
/** What stands before a match, so the match itself is always in view. */
const BEFORE = 12;

function Toggle({
	isOn,
	title,
	children,
	onChange,
}: {
	isOn: boolean;
	title: string;
	children: React.ReactNode;
	onChange: (isOn: boolean) => void;
}) {
	return (
		<button
			type="button"
			aria-pressed={isOn}
			title={title}
			onClick={() => onChange(!isOn)}
			className={cn(
				"text-soft hover:text-foreground aria-pressed:bg-secondary aria-pressed:text-foreground grid h-5.5 min-w-5.5 cursor-pointer place-items-center rounded-md px-1 font-mono text-xs transition-colors duration-100",
				focusRing,
			)}
		>
			{children}
		</button>
	);
}

/** Looks through all files of the Project. */
export function EditorSearch({ session }: { session: EditorSession }) {
	const { projectId: id } = session;
	const { searchFor } = useSession(session);
	const [text, setText] = React.useState(searchFor ?? "");
	const [files, setFiles] = React.useState("");
	const [matchCase, setMatchCase] = React.useState(false);
	const [wholeWord, setWholeWord] = React.useState(false);
	const [regex, setRegex] = React.useState(false);
	const [found, setFound] = React.useState<{
		files: FoundIn[];
		isCut: boolean;
	} | null>(null);
	const [problem, setProblem] = React.useState<string | null>(null);
	const [isLooking, setIsLooking] = React.useState(false);
	const [folded, setFolded] = React.useState<ReadonlySet<string>>(new Set());
	const input = React.useRef<HTMLInputElement>(null);

	React.useEffect(() => {
		if (searchFor) setText(searchFor);
		input.current?.focus();
		input.current?.select();
	}, [searchFor]);

	React.useEffect(() => {
		if (!text.trim()) {
			setFound(null);
			setProblem(null);
			return;
		}
		const stop = new AbortController();
		const timer = setTimeout(async () => {
			setIsLooking(true);
			try {
				const next = await api.editor.search.query(
					{ id, text, files, matchCase, wholeWord, regex },
					{ signal: stop.signal },
				);
				setFound(next);
				setProblem(null);
			} catch (error) {
				if (stop.signal.aborted) return;
				setFound(null);
				setProblem(error instanceof Error ? error.message : "It didn’t work.");
			}
			setIsLooking(false);
		}, WAIT);
		return () => {
			clearTimeout(timer);
			stop.abort();
		};
	}, [id, text, files, matchCase, wholeWord, regex]);

	const count = found?.files.reduce((sum, { lines }) => sum + lines.length, 0);
	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="flex flex-col gap-1.5 px-3 pb-2">
				<div className="relative">
					<Input
						ref={input}
						aria-label="Search in all files"
						placeholder="Search in all files"
						value={text}
						onChange={({ target }) => setText(target.value)}
						className="pr-23"
					/>
					<div className="absolute inset-y-0 right-1.5 flex items-center gap-0.5">
						<Toggle
							isOn={matchCase}
							title="Capital letters matter"
							onChange={setMatchCase}
						>
							Aa
						</Toggle>
						<Toggle
							isOn={wholeWord}
							title="Whole words only"
							onChange={setWholeWord}
						>
							<span className="underline underline-offset-2">ab</span>
						</Toggle>
						<Toggle
							isOn={regex}
							title="A regular expression"
							onChange={setRegex}
						>
							.*
						</Toggle>
					</div>
				</div>
				<Input
					aria-label="Only in these files"
					placeholder="Only in, such as *.luau, shared/"
					value={files}
					onChange={({ target }) => setFiles(target.value)}
					className="h-7 text-xs"
				/>
				<p className="text-soft flex h-4 items-center gap-2 px-0.5 text-xs tabular-nums">
					{isLooking && !found && <Spinner className="size-3" />}
					{problem ??
						(found &&
							(count === 0
								? "Nothing found"
								: `${found.isCut ? "More than " : ""}${count} in ${found.files.length} ${found.files.length === 1 ? "file" : "files"}`))}
				</p>
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-3">
				{found?.files.map(({ path, lines }) => {
					const isFolded = folded.has(path);
					return (
						<section
							key={path}
							// Hundreds of files only cost something while they're in view.
							style={{
								contentVisibility: "auto",
								containIntrinsicBlockSize: `auto ${28 + (isFolded ? 0 : lines.length * 24)}px`,
							}}
						>
							<button
								type="button"
								aria-expanded={!isFolded}
								title={path}
								onClick={() => {
									const next = new Set(folded);
									if (!next.delete(path)) next.add(path);
									setFolded(next);
								}}
								className={cn(
									"hover:bg-hover flex h-7 w-full cursor-pointer items-center gap-2 rounded-lg px-1.5 text-left",
									focusRing,
								)}
							>
								<FileIcon path={path} />
								<span className="text-2sm shrink-0">{nameOf(path)}</span>
								<span className="text-faint min-w-0 flex-1 truncate text-xs [direction:rtl]">
									<bdi>{path.split("/").slice(0, -1).join("/")}</bdi>
								</span>
								<span className="text-soft text-xs tabular-nums">
									{lines.length}
								</span>
							</button>
							{!isFolded &&
								lines.map(({ line, text: whole, from, to }) => {
									const start = whole.search(/\S/);
									const first = Math.min(Math.max(0, start), from);
									const isFar = from - first > BEFORE + 4;
									const begin = isFar ? from - BEFORE : first;
									return (
										<button
											key={`${line}-${from}`}
											type="button"
											onClick={() =>
												void session.open(path, {
													from: line,
													isTemporary: true,
												})
											}
											onDoubleClick={() => session.pin(path)}
											className={cn(
												"hover:bg-hover text-muted-foreground flex h-6 w-full cursor-pointer items-center gap-2 rounded-lg pr-1.5 pl-7 text-left font-mono text-xs",
												focusRing,
											)}
										>
											<span className="min-w-0 truncate">
												{isFar && "…"}
												{whole.slice(begin, from)}
												<mark className="bg-warning/28 text-foreground rounded-[3px]">
													{whole.slice(from, to)}
												</mark>
												{whole.slice(to)}
											</span>
										</button>
									);
								})}
						</section>
					);
				})}
			</div>
		</div>
	);
}
