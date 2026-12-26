import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { FileIcon } from "./file-icon";
import { type EditorSession, nameOf } from "./session";

const MOST = 40;

/** How well a path fits, or 0. Letters may be left out, and the name counts more than its folders. */
export function scoreOf(path: string, words: string[]) {
	const lower = path.toLowerCase();
	const name = lower.slice(lower.lastIndexOf("/") + 1);
	let score = 0;
	for (const word of words) {
		if (name === word || name.startsWith(`${word}.`)) score += 100;
		else if (name.startsWith(word)) score += 60;
		else if (name.includes(word)) score += 40;
		else if (lower.includes(word)) score += 20;
		else {
			// "drwluau" is "Drawing.luau".
			let at = 0;
			for (const letter of word) {
				at = name.indexOf(letter, at) + 1;
				if (at === 0) return 0;
			}
			score += 5;
		}
	}
	return score - path.length / 1000;
}

export function findPaths(paths: string[], text: string) {
	const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
	const best: { path: string; score: number }[] = [];
	for (const path of paths) {
		const score = scoreOf(path, words);
		if (score <= 0) continue;
		const last = best.at(-1);
		if (best.length === MOST && last && last.score >= score) continue;
		const at = best.findIndex((one) => one.score < score);
		best.splice(at < 0 ? best.length : at, 0, { path, score });
		if (best.length > MOST) best.pop();
	}
	return best.map(({ path }) => path);
}

/** Opens a file by typing a part of its name. A ":12" behind it goes to that line. */
export function QuickOpen({
	session,
	onClose,
}: {
	session: EditorSession;
	onClose: () => void;
}) {
	const [text, setText] = React.useState("");
	const [at, setAt] = React.useState(0);
	const { list, recent, active } = session.snapshot();
	const later = React.useDeferredValue(text);
	const [, wanted = "", line] = later.match(/^(.*?)(?::(\d+))?$/) ?? [];
	const found = React.useMemo(() => {
		const paths = list?.paths ?? [];
		if (wanted.trim()) return findPaths(paths, wanted);
		const known = new Set(paths);
		return recent.filter((path) => path !== active && known.has(path));
	}, [list, recent, active, wanted]);
	const shown = React.useRef<HTMLDivElement>(null);
	React.useEffect(() => {
		shown.current?.children[at]?.scrollIntoView({ block: "nearest" });
	}, [at]);
	const open = (path: string | undefined, isBeside = false) => {
		onClose();
		if (path && isBeside) void session.openBeside(path);
		else if (path) {
			void session.open(path, line ? { from: Number(line) } : {});
		} else if (line) session.goTo(Number(line));
	};
	return (
		<div
			className="absolute inset-0 z-20 flex justify-center bg-black/25 pt-[9vh]"
			onPointerDown={(event) =>
				event.target === event.currentTarget && onClose()
			}
		>
			<div className="bg-popover shadow-float inset-ring-border animate-in fade-in zoom-in-98 flex h-fit max-h-[60%] w-150 max-w-[calc(100%-40px)] flex-col rounded-2xl inset-ring duration-150">
				<input
					// biome-ignore lint/a11y/noAutofocus: it opens to be typed in.
					autoFocus
					aria-label="Open a file"
					placeholder="Open a file, or :12 for a line. Ctrl + Enter opens it beside"
					value={text}
					onChange={({ target }) => {
						setText(target.value);
						setAt(0);
					}}
					onKeyDown={(event) => {
						const { key } = event;
						if (key === "ArrowDown" || key === "ArrowUp") {
							const by = key === "ArrowDown" ? 1 : -1;
							setAt((at + by + found.length) % Math.max(1, found.length));
						} else if (key === "Enter") open(found[at], event.ctrlKey);
						else if (key === "Escape") onClose();
						else return;
						event.preventDefault();
						event.stopPropagation();
					}}
					className="placeholder:text-soft h-12 shrink-0 bg-transparent px-4.5 text-sm outline-none"
				/>
				{found.length > 0 && (
					<div
						ref={shown}
						className="border-divider min-h-0 overflow-y-auto border-t p-1.5"
					>
						{found.map((path, index) => (
							<button
								key={path}
								type="button"
								tabIndex={-1}
								onPointerMove={() => setAt(index)}
								onClick={({ ctrlKey }) => open(path, ctrlKey)}
								className={cn(
									"flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-left",
									index === at && "bg-selected",
								)}
							>
								<FileIcon path={path} />
								<span className="text-2sm shrink-0">{nameOf(path)}</span>
								<span className="text-soft min-w-0 truncate text-xs">
									{path.split("/").slice(0, -1).join("/")}
								</span>
							</button>
						))}
					</div>
				)}
				{found.length === 0 && wanted.trim() && (
					<p className="border-divider text-muted-foreground border-t px-4.5 py-4 text-sm">
						No file is called that.
					</p>
				)}
			</div>
		</div>
	);
}
