import type { OpenedFile } from "@kubyx-studio/api/editor";
import { Button } from "@kubyx-studio/ui/components/button";
import { useCodeLines } from "@kubyx-studio/ui/components/code-block";
import { Dialog } from "@kubyx-studio/ui/components/dialog";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { Spinner } from "@kubyx-studio/ui/components/spinner";
import { CopyIcon, OpenFolderIcon } from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { api } from "@/lib/api";
import { showInFolder } from "@/lib/desktop";
import { openEditor } from "@/lib/open-editor";
import { fileAt, type OpenFile } from "@/lib/open-file";
import { useProject } from "@/lib/overview";

/** Coloring more than this takes longer than anyone wants to wait. */
const COLORED = 400_000;
/** So many lines are laid out at once, and only while they're near. */
const CHUNK = 100;

function FileText({
	text,
	name,
	from = 0,
	to = 0,
}: {
	text: string;
	name: string;
	from?: number;
	to?: number;
}) {
	const lines = useCodeLines(text, text.length > COLORED ? "" : name);
	const scroller = React.useRef<HTMLDivElement>(null);
	const isLong = lines.length > 0;
	React.useLayoutEffect(() => {
		if (!isLong || !from) return;
		scroller.current
			?.querySelector(`[data-line="${from}"]`)
			?.scrollIntoView({ block: "center" });
	}, [from, isLong]);
	const chunks = Array.from(
		{ length: Math.ceil(lines.length / CHUNK) },
		(_, index) => index * CHUNK,
	);
	const digits = Math.max(3, String(lines.length).length);
	return (
		<div
			ref={scroller}
			// biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling area must be reachable by keyboard.
			tabIndex={0}
			className="min-h-0 flex-1 overflow-auto rounded-xl bg-[#141317] py-3 font-mono text-xs/(--code-line) [tab-size:4] outline-none select-text"
		>
			{chunks.map((start) => {
				const own = lines.slice(start, start + CHUNK);
				return (
					<div
						key={start}
						style={{
							contentVisibility: "auto",
							containIntrinsicBlockSize: `calc(${own.length} * var(--code-line))`,
						}}
						className="w-max min-w-full"
					>
						{own.map((line, index) => {
							const number = start + index + 1;
							const isMeant = number >= from && number <= to;
							return (
								<div
									key={number}
									data-line={number}
									className={cn(
										"flex border-l-2 border-transparent pr-5 pl-2",
										isMeant && "border-lavender/70 bg-foreground/6",
									)}
								>
									<span
										style={{ width: `calc(${digits}ch + 18px)` }}
										className="text-faint shrink-0 pr-4.5 text-right select-none"
									>
										{number}
									</span>
									<span className="text-foreground/85 min-h-(--code-line) whitespace-pre">
										{line}
									</span>
								</div>
							);
						})}
					</div>
				);
			})}
		</div>
	);
}

const sizeOf = (bytes: number) =>
	bytes < 1024
		? `${bytes} bytes`
		: bytes < 1024 ** 2
			? `${Math.round(bytes / 1024)} KB`
			: `${(bytes / 1024 ** 2).toFixed(1)} MB`;

function Content({ file, open }: { file: OpenedFile; open: OpenFile }) {
	if (file.kind === "text") {
		return (
			<FileText
				text={file.text}
				name={file.path}
				from={open.from}
				to={open.to}
			/>
		);
	}
	if (file.kind === "image") {
		return (
			<div className="grid min-h-0 flex-1 place-items-center overflow-hidden rounded-xl bg-[#141317] p-4">
				<img
					src={file.url}
					alt={file.path}
					className="max-h-full min-h-0 max-w-full object-contain"
				/>
			</div>
		);
	}
	return (
		<p className="text-muted-foreground grid flex-1 place-items-center rounded-xl bg-[#141317] p-8 text-center text-pretty">
			{file.kind === "missing"
				? "This file isn’t there anymore, or it’s in another folder."
				: `This can’t be shown here (${sizeOf(file.size)}). Its folder opens with the button above.`}
		</p>
	);
}

/** Everything that isn't a whole path somewhere else, such as a file in a temporary folder. */
function isInProject(path: string, folder = "") {
	const plain = (one: string) =>
		one
			.replaceAll("\\", "/")
			.replace(/^\/([a-z])\//i, "$1:/")
			.toLowerCase();
	return (
		!/^([a-z]:|\/)/.test(plain(path)) ||
		plain(path).startsWith(`${plain(folder)}/`)
	);
}

/**
 * Opens the file whose name was clicked with Ctrl held down, wherever in the app that was: in the editor when it's one of
 * the Project's, and by itself when it isn't.
 */
export function FileViewer() {
	const project = useProject();
	const [open, setOpen] = React.useState<OpenFile | null>(null);
	const [isShown, setIsShown] = React.useState(false);
	const [file, setFile] = React.useState<OpenedFile | null>(null);
	const id = project?.id;
	const latest = React.useRef(project?.path);
	latest.current = project?.path;

	React.useEffect(() => {
		// Only while Ctrl is held do the names of files look like links.
		const mark = (isHeld: boolean) =>
			document.documentElement.toggleAttribute("data-ctrl", isHeld);
		const onKey = ({ ctrlKey }: KeyboardEvent) => mark(ctrlKey);
		const onBlur = () => mark(false);
		const onClick = (event: MouseEvent) => {
			const isMeant =
				event.ctrlKey ||
				(event.target instanceof Element &&
					event.target.closest("[data-click]"));
			const found = isMeant ? fileAt(event.target) : null;
			if (!found) return;
			// The row it's in stays as it is.
			event.preventDefault();
			event.stopPropagation();
			if (isInProject(found.path, latest.current)) {
				openEditor(found);
				return;
			}
			setFile(null);
			setOpen(found);
			setIsShown(true);
		};
		window.addEventListener("keydown", onKey);
		window.addEventListener("keyup", onKey);
		window.addEventListener("blur", onBlur);
		document.addEventListener("click", onClick, true);
		return () => {
			window.removeEventListener("keydown", onKey);
			window.removeEventListener("keyup", onKey);
			window.removeEventListener("blur", onBlur);
			document.removeEventListener("click", onClick, true);
		};
	}, []);

	React.useEffect(() => {
		if (!open || !id) return;
		let isCurrent = true;
		api.editor.read.query({ id, path: open.path }).then(
			(found) => isCurrent && setFile(found),
			() =>
				isCurrent &&
				setFile({ kind: "missing", path: open.path, full: open.path }),
		);
		return () => {
			isCurrent = false;
		};
	}, [open, id]);

	if (!open) return null;
	const path = file?.path ?? open.path;
	const full = file && file.kind !== "missing" ? file.full : undefined;
	return (
		<Dialog
			open={isShown}
			onOpenChange={setIsShown}
			initialFocus={false}
			title={path.split(/[\\/]/).at(-1) ?? path}
			description={path}
			className="h-[calc(100vh-72px)] w-280 max-w-[calc(100vw-72px)] overflow-hidden"
		>
			{full && (
				<div className="absolute top-3.5 right-13 flex gap-1">
					<Button
						variant="ghost"
						size="icon"
						aria-label="Copy the path"
						title="Copy the path"
						onClick={() =>
							void navigator.clipboard
								.writeText(full)
								.then(() => notify({ title: "Path copied" }))
						}
					>
						<Icon icon={CopyIcon} size={15} />
					</Button>
					<Button
						variant="ghost"
						size="icon"
						aria-label="Show it in its folder"
						title="Show it in its folder"
						onClick={() => showInFolder(full)}
					>
						<Icon icon={OpenFolderIcon} size={15} />
					</Button>
				</div>
			)}
			{file ? (
				<Content file={file} open={open} />
			) : (
				<div className="grid flex-1 place-items-center rounded-xl bg-[#141317]">
					<Spinner />
				</div>
			)}
			{file?.kind === "text" && file.isCut && (
				<p className="text-soft text-xs">
					Only the beginning. The whole file has {sizeOf(file.size)}.
				</p>
			)}
		</Dialog>
	);
}
