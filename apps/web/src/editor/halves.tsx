import type { EditorSettings } from "@kubyx-studio/api/editor";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Markdown } from "@kubyx-studio/ui/components/markdown";
import { Spinner } from "@kubyx-studio/ui/components/spinner";
import {
	AlertIcon,
	CloseIcon,
	CodeIcon,
	OpenFolderIcon,
} from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { showInFolder } from "@/lib/desktop";
import { FileIcon } from "./file-icon";
import type { Half } from "./memory";
import { MentionSelection } from "./mention";
import { IconButton, sizeOf } from "./parts";
import {
	type Doc,
	type EditorSession,
	isMarkdown,
	nameOf,
	useSession,
} from "./session";
import type { OnMention } from "./thread-choices";

/** Somebody else wrote the file, or it's gone. */
function IssueBar({ session, doc }: { session: EditorSession; doc: Doc }) {
	const { path, issue, comparesTo } = doc;
	if (!issue) return null;
	const isConflict = issue === "conflict";
	return (
		<div className="bg-warning/8 text-2sm flex shrink-0 flex-wrap items-center gap-2 px-4 py-2">
			<Icon icon={AlertIcon} size={15} className="text-warning" />
			<span className="min-w-60 flex-1 text-pretty">
				{isConflict
					? "This file was changed outside of the editor, such as by an agent, while you were writing in it."
					: "This file isn’t on the disk anymore. Saving writes it again."}
			</span>
			{isConflict ? (
				<>
					<Button
						variant="ghost"
						onClick={() =>
							void session.compare(
								path,
								comparesTo === "theirs" ? null : "theirs",
							)
						}
					>
						{comparesTo === "theirs" ? "Hide the difference" : "Compare"}
					</Button>
					<Button
						variant="secondary"
						onClick={() => void session.settle(path, "theirs")}
					>
						Take theirs
					</Button>
					<Button onClick={() => void session.settle(path, "mine")}>
						Keep mine
					</Button>
				</>
			) : (
				<Button onClick={() => void session.save(path, { isForced: true })}>
					Save it again
				</Button>
			)}
		</div>
	);
}

const widths: Record<EditorSettings["previewWidth"], string> = {
	comfortable: "max-w-190",
	wide: "max-w-300",
	full: "max-w-none",
};

function Preview({ session, path }: { session: EditorSession; path: string }) {
	const { docs, settings } = useSession(session);
	const doc = docs.get(path);
	const [text, setText] = React.useState(() => session.textOf(path));
	const { previewWidth } = settings;
	const page = React.useRef<HTMLDivElement>(null);
	// Back to where the user was.
	React.useLayoutEffect(() => {
		if (page.current) page.current.scrollTop = session.previewOf(path);
	}, [session, path]);
	// While you write, it follows a moment later.
	React.useEffect(() => {
		setText(session.textOf(path));
		let before: unknown = null;
		const timer = setInterval(() => {
			const now = session.viewOf(path)?.state.doc;
			if (now === before) return;
			before = now;
			setText(session.textOf(path));
		}, 300);
		return () => clearInterval(timer);
	}, [session, path]);
	void doc;
	return (
		<div
			ref={page}
			onScroll={({ currentTarget }) =>
				session.notePreview(path, currentTarget.scrollTop)
			}
			className="h-full min-w-0 flex-1 overflow-y-auto select-text"
		>
			<Markdown
				className={cn(
					"rich-page mx-auto px-9 py-8 text-sm leading-relaxed",
					widths[previewWidth],
				)}
			>
				{text.replace(/^---\n[\s\S]*?\n---\n/, "")}
			</Markdown>
		</div>
	);
}

/** A picture on a checkered floor, so what's see-through shows. */
function Picture({
	url,
	path,
	size,
}: {
	url: string;
	path: string;
	size: number;
}) {
	const [measure, setMeasure] = React.useState("");
	const [isReal, setIsReal] = React.useState(false);
	return (
		<div className="flex h-full flex-col overflow-auto [background:repeating-conic-gradient(rgb(255_255_255/2.5%)_0_25%,transparent_0_50%)_0_0/20px_20px]">
			<button
				type="button"
				aria-label={isReal ? "Fit it in the window" : "See it in its real size"}
				onClick={() => setIsReal(!isReal)}
				className={cn(
					"m-auto flex flex-col items-center gap-3 p-8 outline-none",
					isReal ? "cursor-zoom-out" : "max-h-full min-h-0 cursor-zoom-in",
				)}
			>
				<img
					src={url}
					alt={path}
					onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) =>
						setMeasure(`${naturalWidth} × ${naturalHeight}`)
					}
					className={cn(
						"rounded-lg",
						isReal
							? "max-w-none [image-rendering:pixelated]"
							: "max-h-full min-h-0 max-w-full object-contain",
					)}
				/>
				<span className="text-soft shrink-0 text-xs tabular-nums">
					{[measure, sizeOf(size)].filter(Boolean).join(" · ")}
				</span>
			</button>
		</div>
	);
}

export const views: [EditorSettings["markdown"], string][] = [
	["edit", "Edit"],
	["split", "Split"],
	["preview", "Preview"],
];

/** One file, whatever kind it is. */
export function HalfView({
	session,
	half,
	threadId,
	onMention,
}: {
	session: EditorSession;
	half: Half;
	threadId: string | null;
	onMention: OnMention;
}) {
	const { docs, settings, loading, tabs, split } = useSession(session);
	const path = session.pathIn(half);
	const doc = path ? docs.get(path) : undefined;
	const isFront = !split || split.focus === half;
	const host = React.useRef<HTMLDivElement>(null);
	// Leaves while it's still on the page, so it can tell where it was.
	React.useLayoutEffect(() => {
		if (!host.current) return;
		session.attach(host.current, half);
		return () => session.detach(half);
	}, [session, half]);
	const isText = doc?.file.kind === "text";
	const view = isText && isMarkdown(doc.path) ? settings.markdown : "edit";
	const isHidden = !isText || view === "preview";
	React.useLayoutEffect(() => {
		if (!isHidden) session.reveal(half);
	}, [session, half, isHidden]);
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: the text in it takes the focus with the keyboard.
		<div
			data-half={half}
			onPointerDownCapture={() => session.focusHalf(half)}
			className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-[#17161a]"
		>
			{split && (
				<div
					className={cn(
						"text-2sm flex h-8 shrink-0 items-center gap-2 pr-1.5 pl-3.5 transition-opacity duration-100",
						isFront ? "text-foreground" : "text-muted-foreground opacity-70",
					)}
				>
					{path && <FileIcon path={path} />}
					<span className="min-w-0 flex-1 truncate">
						{path ? nameOf(path) : "Choose a file"}
					</span>
					<IconButton
						icon={CloseIcon}
						label="Close this half"
						onClick={() => session.closeSplit(half)}
						className="size-6"
					/>
				</div>
			)}
			{doc && <IssueBar session={session} doc={doc} />}
			{isText && doc.file.kind === "text" && doc.file.isCut && (
				<p className="bg-warning/8 text-2sm shrink-0 px-4 py-2">
					This is only the beginning of a very large file (
					{sizeOf(doc.file.size)}
					), so it can’t be changed here.
				</p>
			)}
			<div className="relative flex min-h-0 flex-1">
				<div
					ref={host}
					data-slot="editor-text"
					hidden={isHidden}
					style={
						{ "--editor-font": `${settings.fontSize}px` } as React.CSSProperties
					}
					className="h-full min-w-0 flex-1"
				/>
				{isFront && isText && view !== "preview" && (
					<MentionSelection
						session={session}
						threadId={threadId}
						onMention={onMention}
					/>
				)}
				{doc && isText && view !== "edit" && (
					<>
						{view === "split" && <div className="bg-divider w-px" />}
						<Preview key={doc.path} session={session} path={doc.path} />
					</>
				)}
				{doc?.file.kind === "image" && (
					<div className="min-w-0 flex-1">
						<Picture
							key={doc.path}
							url={doc.file.url}
							path={doc.path}
							size={doc.file.size}
						/>
					</div>
				)}
				{(doc?.file.kind === "other" || doc?.file.kind === "missing") && (
					<div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center text-sm">
						<FileIcon path={doc.path} className="size-9" />
						<p className="text-muted-foreground max-w-90 text-pretty">
							{doc.file.kind === "missing"
								? "This file isn’t there anymore."
								: `This kind of file can’t be shown as text. It has ${sizeOf(doc.file.size)}.`}
						</p>
						{doc.file.kind === "other" && (
							<Button
								variant="secondary"
								onClick={() => showInFolder(doc.file.full)}
							>
								<Icon icon={OpenFolderIcon} size={14} />
								Show it in its folder
							</Button>
						)}
					</div>
				)}
				{path && !doc && loading.has(path) && (
					<div className="absolute inset-0 grid place-items-center">
						<Spinner />
					</div>
				)}
				{split && !path && (
					<p className="text-soft text-2sm m-auto max-w-60 p-6 text-center text-pretty">
						Click a file or a tab, and it opens here.
					</p>
				)}
				{!split && tabs.length === 0 && (
					<div className="flex flex-1 flex-col items-center justify-center gap-5 text-sm">
						<Icon icon={CodeIcon} size={34} className="text-faint" />
						<dl className="text-muted-foreground text-2sm grid grid-cols-[auto_auto] gap-x-7 gap-y-2">
							{[
								["Open a file", "Ctrl P"],
								["Search in all files", "Ctrl Shift F"],
								["Suggestions", "Ctrl Space"],
								["Mention code to an agent", "Ctrl L"],
								["Comment on lines", "Ctrl Shift M"],
								["Two files beside each other", "Ctrl \\"],
								["Show or hide the files", "Ctrl B"],
								["Close the editor", "Ctrl E"],
							].map(([what, keys]) => (
								<React.Fragment key={what}>
									<dt>{what}</dt>
									<dd className="text-soft text-right font-mono text-xs">
										{keys}
									</dd>
								</React.Fragment>
							))}
						</dl>
					</div>
				)}
			</div>
		</div>
	);
}

/** The files that are open, one or two of them. */
export function Halves(
	props: Omit<React.ComponentProps<typeof HalfView>, "half">,
) {
	const { session } = props;
	const { split } = useSession(session);
	const row = React.useRef<HTMLDivElement>(null);
	const share = split?.share ?? 1;
	return (
		<div ref={row} className="relative flex min-h-0 flex-1">
			<div className="flex min-w-0" style={{ width: `${share * 100}%` }}>
				<HalfView half="left" {...props} />
			</div>
			{split && (
				<>
					{/* biome-ignore lint/a11y/noStaticElementInteractions: the width isn't needed to use anything. */}
					<div
						onPointerDown={(event) => {
							event.preventDefault();
							const onMove = ({ clientX }: PointerEvent) => {
								const area = row.current?.getBoundingClientRect();
								if (area) session.setShare((clientX - area.left) / area.width);
							};
							window.addEventListener("pointermove", onMove);
							window.addEventListener(
								"pointerup",
								() => window.removeEventListener("pointermove", onMove),
								{ once: true },
							);
						}}
						className="group/divider relative z-5 w-0 cursor-col-resize"
					>
						<span className="bg-divider absolute inset-y-0 left-0 w-px" />
						<span className="group-hover/divider:bg-foreground/14 absolute inset-y-0 -left-0.5 w-1 transition-colors duration-150" />
					</div>
					<div className="flex min-w-0 flex-1">
						<HalfView half="right" {...props} />
					</div>
				</>
			)}
		</div>
	);
}
