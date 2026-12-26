import type { Project } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import { Icon } from "@kubyx-studio/ui/components/icon";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import { Spinner } from "@kubyx-studio/ui/components/spinner";
import { WindowDialog } from "@kubyx-studio/ui/components/window-dialog";
import {
	AlertIcon,
	CloseIcon,
	NewProjectIcon,
	NewThreadIcon,
	SearchIcon,
	SettingsIcon,
	ShortenIcon,
	SidebarIcon,
	SplitIcon,
} from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { closeEditor, useEditing } from "@/lib/open-editor";
import { FileIcon, IconSprites } from "./file-icon";
import { FollowButton } from "./follow";
import { Halves, views } from "./halves";
import { LineHistory } from "./line-history";
import { NotesBar } from "./notes-bar";
import { OutputPanel } from "./output";
import { IconButton } from "./parts";
import { QuickOpen } from "./quick-open";
import { EditorSearch } from "./search";
import {
	type EditorSession,
	isMarkdown,
	nameOf,
	sessionOf,
	useSession,
} from "./session";
import { EditorSettingsView } from "./settings";
import { StatusBar } from "./status-bar";
import type { OnMention } from "./thread-choices";
import { EditorTree } from "./tree";

function Tabs({
	session,
	onClose,
}: {
	session: EditorSession;
	onClose: (path: string) => void;
}) {
	const { tabs, active, docs, split } = useSession(session);
	const row = React.useRef<HTMLDivElement>(null);
	const [dragged, setDragged] = React.useState<string | null>(null);
	React.useEffect(() => {
		if (!active) return;
		row.current
			?.querySelector("[aria-selected=true]")
			?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}, [active]);
	// Two files with the same name also say where they are.
	const names = new Map<string, number>();
	for (const { path } of tabs) {
		names.set(nameOf(path), (names.get(nameOf(path)) ?? 0) + 1);
	}
	return (
		<div
			ref={row}
			role="tablist"
			aria-label="Open files"
			onWheel={(event) => {
				if (row.current && !event.shiftKey) {
					row.current.scrollLeft += event.deltaY;
				}
			}}
			className="flex min-w-0 flex-1 [scrollbar-width:none] items-end gap-0.5 overflow-x-auto px-1.5 pt-1.5"
		>
			{tabs.map(({ path, isTemporary }, index) => {
				const doc = docs.get(path);
				const isActive = path === active;
				const name = nameOf(path);
				return (
					// biome-ignore lint/a11y/useKeyWithClickEvents: Ctrl+Tab goes through them.
					<div
						key={path}
						role="tab"
						tabIndex={isActive ? 0 : -1}
						aria-selected={isActive}
						title={path}
						draggable
						onDragStart={() => setDragged(path)}
						onDragEnd={() => setDragged(null)}
						onDragOver={(event) => {
							if (!dragged || dragged === path) return;
							event.preventDefault();
							session.moveTab(dragged, index);
						}}
						onPointerDown={({ button, ctrlKey }) => {
							if (button !== 0) return;
							void (ctrlKey ? session.openBeside(path) : session.select(path));
						}}
						onDoubleClick={() => session.pin(path)}
						onAuxClick={({ button }) => button === 1 && onClose(path)}
						className={cn(
							"group/tab text-muted-foreground hover:text-foreground text-2sm relative flex h-8.5 max-w-56 shrink-0 cursor-pointer items-center gap-2 rounded-t-[11px] pr-1.5 pl-3 whitespace-nowrap transition-colors duration-100",
							isActive
								? "text-foreground bg-[#17161a]"
								: path === split?.other
									? "bg-foreground/4"
									: "hover:bg-foreground/4",
							dragged === path && "opacity-50",
							focusRing,
						)}
					>
						<FileIcon path={path} className={cn(!isActive && "opacity-75")} />
						<span className={cn("truncate", isTemporary && "italic")}>
							{name}
						</span>
						{(names.get(name) ?? 0) > 1 && (
							<span className="text-soft truncate text-xs">
								{path.split("/").at(-2)}
							</span>
						)}
						<button
							type="button"
							aria-label={`Close ${name}`}
							tabIndex={-1}
							onPointerDown={(event) => event.stopPropagation()}
							onClick={() => onClose(path)}
							className="hover:bg-selected relative grid size-5 shrink-0 cursor-pointer place-items-center rounded-md"
						>
							{doc?.issue ? (
								<Icon
									icon={AlertIcon}
									size={13}
									className="text-warning group-hover/tab:opacity-0"
								/>
							) : (
								doc?.isDirty && (
									<span className="bg-lavender size-2 rounded-[2.5px] group-hover/tab:opacity-0" />
								)
							)}
							<Icon
								icon={CloseIcon}
								size={12}
								className={cn(
									"absolute opacity-0 group-hover/tab:opacity-100",
									isActive && !doc?.isDirty && !doc?.issue && "opacity-60",
								)}
							/>
						</button>
					</div>
				);
			})}
		</div>
	);
}

function Side({
	session,
	onAsk,
}: {
	session: EditorSession;
	onAsk: (path: string) => void;
}) {
	const { side, list, settings } = useSession(session);
	const tell = (name: string, detail?: unknown) =>
		window.dispatchEvent(new CustomEvent(name, { detail }));
	const isFiles = side.view === "files";
	return (
		<aside
			style={{ width: side.width }}
			className="relative flex shrink-0 flex-col bg-[#131216]"
		>
			<div className="flex h-10 shrink-0 items-center gap-0.5 pr-2 pl-3">
				<SegmentedControl
					aria-label="Beside the text"
					value={side.view}
					onValueChange={(view) => session.setSide({ view })}
					className="-ml-1"
				>
					<SegmentedControlItem value="files" className="px-2.5">
						Files
					</SegmentedControlItem>
					<SegmentedControlItem value="search" className="px-2.5">
						Search
					</SegmentedControlItem>
				</SegmentedControl>
				<span className="flex-1" />
				{isFiles && (
					<>
						<IconButton
							icon={NewThreadIcon}
							label="New file"
							onClick={() => tell("editor-make", false)}
							className="size-6.5"
						/>
						<IconButton
							icon={NewProjectIcon}
							label="New folder"
							onClick={() => tell("editor-make", true)}
							className="size-6.5"
						/>
						<IconButton
							icon={ShortenIcon}
							label="Close all folders"
							onClick={() => tell("editor-fold")}
							className="size-6.5"
						/>
					</>
				)}
			</div>
			{!isFiles ? (
				<EditorSearch session={session} />
			) : list ? (
				<EditorTree
					key={`${settings.showIgnored} ${settings.flatFolders}`}
					session={session}
					list={list}
					settings={settings}
					onAsk={onAsk}
				/>
			) : (
				<div className="grid flex-1 place-items-center">
					<Spinner />
				</div>
			)}
			{/* biome-ignore lint/a11y/noStaticElementInteractions: the width isn't needed to use anything. */}
			<div
				onPointerDown={(event) => {
					event.preventDefault();
					const start = event.clientX - side.width;
					const onMove = ({ clientX }: PointerEvent) =>
						session.setSide({
							width: Math.min(560, Math.max(190, clientX - start)),
						});
					window.addEventListener("pointermove", onMove);
					window.addEventListener(
						"pointerup",
						() => window.removeEventListener("pointermove", onMove),
						{ once: true },
					);
				}}
				className="hover:bg-foreground/14 absolute inset-y-0 -right-0.5 z-5 w-1 cursor-col-resize transition-colors duration-150"
			/>
		</aside>
	);
}

/** The keys of the editor, wherever the focus is in it. They never reach the app behind it. */
function keysOf(event: KeyboardEvent) {
	const { ctrlKey, shiftKey, altKey, code, key } = event;
	return [
		ctrlKey && "ctrl",
		shiftKey && "shift",
		altKey && "alt",
		key === "Tab" ? "tab" : code.replace(/^Key/, "").toLowerCase(),
	]
		.filter(Boolean)
		.join("+");
}

function Inside({
	session,
	project,
	threadId,
	onMention,
	onOpenThread,
}: {
	session: EditorSession;
	project: Project;
	threadId: string | null;
	onMention: OnMention;
	onOpenThread: (id: string) => void;
}) {
	const { active, docs, side, settings, split, isOutputOpen } =
		useSession(session);
	const [isHistoryOpen, setIsHistoryOpen] = React.useState(false);
	const closeHistory = React.useCallback(() => setIsHistoryOpen(false), []);
	const { target } = useEditing();
	const [isFinding, setIsFinding] = React.useState(false);
	const [isInSettings, setIsInSettings] = React.useState(false);
	const [closing, setClosing] = React.useState<string[]>([]);
	const doc = active ? docs.get(active) : undefined;

	React.useEffect(() => {
		void session.start();
		window.addEventListener("blur", session.onBlur);
		return () => {
			window.removeEventListener("blur", session.onBlur);
			session.stop();
		};
	}, [session]);
	React.useEffect(() => {
		if (!target) return;
		setIsInSettings(false);
		void session.open(target.path, { from: target.from, to: target.to });
	}, [session, target]);

	const close = (...paths: string[]) => {
		const dirty = paths.filter((path) => docs.get(path)?.isDirty);
		session.close(...paths.filter((path) => !dirty.includes(path)));
		setClosing(dirty);
	};
	const mention: OnMention = (what, to) => {
		// The agent reads what's on the disk, so the lines have to be there.
		if ("path" in what && docs.get(what.path)?.isDirty) {
			void session.save(what.path);
		}
		onMention(what, to);
	};
	React.useEffect(() => {
		session.onAsk = (text) => onMention({ text });
	}, [session, onMention]);
	const parts = (doc?.path ?? "").split("/").filter(Boolean);
	const onKey = (event: KeyboardEvent) => {
		const keys: Record<string, () => void> = {
			"ctrl+s": () => void session.save(),
			"ctrl+shift+s": () => void session.saveAll(),
			"ctrl+w": () => active && close(active),
			"ctrl+p": () => setIsFinding(true),
			"ctrl+g": () => setIsFinding(true),
			"ctrl+b": () => session.setSide({ isOpen: !side.isOpen }),
			"ctrl+e": closeEditor,
			"ctrl+l": () => {
				const file = session.selection();
				if (file) mention(file);
			},
			"ctrl+shift+m": () => session.comment(),
			"ctrl+shift+h": () => setIsHistoryOpen((value) => !value),
			"ctrl+j": () => session.setOutputOpen(!isOutputOpen),
			"ctrl+backslash": () =>
				split ? session.closeSplit() : void session.openBeside(),
			"ctrl+intlbackslash": () =>
				split ? session.closeSplit() : void session.openBeside(),
			"ctrl+tab": () => session.step(1),
			"ctrl+shift+tab": () => session.step(-1),
			"ctrl+pagedown": () => session.step(1),
			"ctrl+pageup": () => session.step(-1),
			"ctrl+comma": () => setIsInSettings((value) => !value),
			"alt+z": () => void session.change({ wrap: !settings.wrap }),
			"shift+alt+f": () => active && void session.format(active),
			"ctrl+shift+f": () => {
				const state = session.view?.state;
				const { from = 0, to = 0 } = state?.selection.main ?? {};
				const text = state?.sliceDoc(from, to) ?? "";
				session.showSide("search", /^.{1,200}$/.test(text) ? text : null);
			},
			"shift+f12": () => {
				const state = session.view?.state;
				const word = state?.wordAt(state.selection.main.head);
				if (state && word) {
					session.showSide("search", state.sliceDoc(word.from, word.to));
				}
			},
		};
		const run = keys[keysOf(event)];
		if (!run) return;
		event.preventDefault();
		event.stopPropagation();
		run();
	};
	const latest = React.useRef(onKey);
	latest.current = onKey;
	// Wherever the focus is, and before anything else sees them.
	React.useEffect(() => {
		const listen = (event: KeyboardEvent) => latest.current(event);
		window.addEventListener("keydown", listen, true);
		return () => window.removeEventListener("keydown", listen, true);
	}, []);

	return (
		<div className="relative flex h-full flex-col">
			<header className="flex h-11 shrink-0 items-center gap-2 bg-[#131216] pr-2.5 pl-3">
				<IconButton
					icon={SidebarIcon}
					label={side.isOpen ? "Hide the files" : "Show the files"}
					shortcut="Ctrl B"
					onClick={() => session.setSide({ isOpen: !side.isOpen })}
				/>
				<nav
					aria-label="Where the file is"
					className="text-2sm flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden whitespace-nowrap"
				>
					<span className="shrink-0 font-medium">{project.name}</span>
					{parts.map((part, index) => (
						<React.Fragment
							// biome-ignore lint/suspicious/noArrayIndexKey: two folders may have the same name.
							key={index}
						>
							<span className="text-faint">/</span>
							<span
								className={cn(
									index === parts.length - 1
										? "text-foreground/85 truncate"
										: "text-soft shrink truncate",
								)}
							>
								{part}
							</span>
						</React.Fragment>
					))}
				</nav>
				<FollowButton session={session} threadId={threadId} />
				<IconButton
					icon={SplitIcon}
					label={split ? "Back to one file" : "Two files beside each other"}
					shortcut="Ctrl \\"
					isOn={split !== null}
					onClick={() =>
						split ? session.closeSplit() : void session.openBeside()
					}
				/>
				<IconButton
					icon={SearchIcon}
					label="Open a file"
					shortcut="Ctrl P"
					onClick={() => setIsFinding(true)}
				/>
				<IconButton
					icon={SettingsIcon}
					label="Settings of the editor"
					shortcut="Ctrl ,"
					isOn={isInSettings}
					onClick={() => setIsInSettings(!isInSettings)}
				/>
				<IconButton
					icon={CloseIcon}
					label="Close the editor"
					shortcut="Ctrl E"
					onClick={closeEditor}
				/>
			</header>
			<div className="flex min-h-0 flex-1">
				{side.isOpen && (
					<Side session={session} onAsk={(path) => mention({ path })} />
				)}
				<div className="relative flex min-w-0 flex-1 flex-col">
					<div className="flex shrink-0 items-center bg-[#131216]">
						<Tabs session={session} onClose={(path) => close(path)} />
						{doc?.file.kind === "text" && isMarkdown(doc.path) && (
							<SegmentedControl
								aria-label="How Markdown is shown"
								value={settings.markdown}
								onValueChange={(markdown) => void session.change({ markdown })}
								className="mx-2 shrink-0"
							>
								{views.map(([value, label]) => (
									<SegmentedControlItem
										key={value}
										value={value}
										className="px-3"
									>
										{label}
									</SegmentedControlItem>
								))}
							</SegmentedControl>
						)}
					</div>
					<Halves session={session} threadId={threadId} onMention={mention} />
					<NotesBar session={session} threadId={threadId} onMention={mention} />
					{isOutputOpen && (
						<OutputPanel
							session={session}
							onMention={mention}
							onClose={() => session.setOutputOpen(false)}
						/>
					)}
					{isInSettings && (
						<div className="absolute inset-0 z-10 bg-[#17161a]">
							<EditorSettingsView session={session} />
							<Button
								variant="secondary"
								onClick={() => setIsInSettings(false)}
								className="absolute top-3 right-4"
							>
								Done
							</Button>
						</div>
					)}
				</div>
			</div>
			<StatusBar
				session={session}
				isHistoryOpen={isHistoryOpen}
				onHistory={() => setIsHistoryOpen(!isHistoryOpen)}
				onSettings={() => setIsInSettings(true)}
			/>
			{isHistoryOpen && doc?.file.kind === "text" && (
				<LineHistory
					session={session}
					onOpenThread={onOpenThread}
					onClose={closeHistory}
				/>
			)}
			{isFinding && (
				<QuickOpen
					session={session}
					onClose={() => {
						setIsFinding(false);
						session.view?.focus();
					}}
				/>
			)}
			<Dialog
				open={closing.length > 0}
				onOpenChange={(isOpen) => !isOpen && setClosing([])}
				title={
					closing.length === 1
						? `Save ${nameOf(closing[0] ?? "")}?`
						: `Save ${closing.length} files?`
				}
				description="What you wrote isn’t saved yet. Without saving, it’s gone once the tab closes."
			>
				<DialogFooter>
					<Button variant="ghost" onClick={() => setClosing([])}>
						Cancel
					</Button>
					<Button
						variant="destructive-soft"
						onClick={() => {
							session.close(...closing);
							setClosing([]);
						}}
					>
						Don’t save
					</Button>
					<Button
						onClick={async () => {
							for (const path of closing) {
								if (await session.save(path)) session.close(path);
							}
							setClosing([]);
						}}
					>
						Save
					</Button>
				</DialogFooter>
			</Dialog>
		</div>
	);
}

/** The code editor, in front of everything else. */
export default function EditorWindow({
	project,
	threadId,
	onMention,
	onOpenThread,
}: {
	project: Project;
	/** The Thread that's open behind it. */
	threadId: string | null;
	onMention: OnMention;
	onOpenThread: (id: string) => void;
}) {
	const { isOpen } = useEditing();
	const session = sessionOf(project.id);
	return (
		<WindowDialog open={isOpen} onClose={closeEditor} label="Code editor">
			<IconSprites />
			<Inside
				key={project.id}
				session={session}
				project={project}
				threadId={threadId}
				onMention={onMention}
				onOpenThread={onOpenThread}
			/>
		</WindowDialog>
	);
}
