import type { EditorSettings, FileList } from "@kubyx-studio/api/editor";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { notify } from "@kubyx-studio/ui/components/sonner";
import {
	CommentIcon,
	CopyIcon,
	DeleteIcon,
	EditIcon,
	HideIcon,
	NewProjectIcon,
	NewThreadIcon,
	OpenFolderIcon,
	SplitIcon,
} from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import {
	type ContextMenuItem,
	type ContextMenuOpenContext,
	prepareFileTreeInput,
	preparePresortedFileTreeInput,
} from "@pierre/trees";
import { FileTree, useFileTree } from "@pierre/trees/react";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { showInFolder } from "@/lib/desktop";
import { iconsFor } from "./file-icon";
import { type EditorSession, useSession } from "./session";

const look = {
	// Not see-through: folders that stay at the top cover the rows below.
	"--trees-bg-override": "#131216",
	"--trees-fg-override": "#b9b7c0",
	"--trees-fg-muted-override": "#8f8d92",
	"--trees-bg-muted-override": "rgb(220 216 232 / 5%)",
	"--trees-selected-bg-override": "rgb(220 216 232 / 10%)",
	"--trees-selected-fg-override": "#faf9fe",
	"--trees-selected-focused-border-color-override": "transparent",
	"--trees-focus-ring-color-override": "transparent",
	"--trees-focus-ring-width-override": "0px",
	"--trees-indent-guide-bg-override": "rgb(220 216 232 / 8%)",
	"--trees-border-radius-override": "8px",
	"--trees-font-family-override": "var(--app-font)",
	"--trees-font-size-override": "calc(13px * var(--text-scale))",
	"--trees-item-margin-x-override": "6px",
	"--trees-item-padding-x-override": "6px",
	"--trees-padding-inline-override": "2px",
	"--trees-input-bg-override": "#141317",
	"--trees-scrollbar-thumb-override": "rgb(220 216 232 / 18%)",
	"--trees-git-added-color-override": "#7fcf9f",
	"--trees-git-untracked-color-override": "#7fcf9f",
	"--trees-git-modified-color-override": "#e6b968",
	"--trees-git-renamed-color-override": "#b9a9e6",
	"--trees-git-deleted-color-override": "#f4585e",
	"--trees-git-ignored-color-override": "#6a6770",
	"--trees-file-icon-color-folder": "#8d8a97",
	"--trees-file-icon-color-folder-open": "#aba8b6",
} as React.CSSProperties;

/** The tree cuts long names in the middle, in two pieces. As one line, they're cut where they end. */
const cutAtEnd = `
	[data-truncate-priority],
	[data-truncate-priority] > [data-truncate-container] {
		display: inline !important;
		direction: ltr !important;
	}
`;

const parentsOf = (path: string) => {
	const parts = path.split("/").slice(0, -1);
	return parts.map((_, index) => `${parts.slice(0, index + 1).join("/")}/`);
};
const folderOf = (path: string) =>
	path.endsWith("/") ? path : path.slice(0, path.lastIndexOf("/") + 1);

function inputOf(list: FileList, { showIgnored, flatFolders }: EditorSettings) {
	const how = { flattenEmptyDirectories: flatFolders };
	const preparedInput = showIgnored
		? prepareFileTreeInput([...list.paths, ...list.ignored], how)
		: preparePresortedFileTreeInput(list.paths);
	const gitStatus = [
		...list.changes,
		...(showIgnored
			? list.ignored.map((path) => ({ path, status: "ignored" as const }))
			: []),
	];
	return { preparedInput, gitStatus };
}

function MenuItem({
	icon,
	isDangerous,
	children,
	onClick,
}: {
	icon: IconShape;
	isDangerous?: boolean;
	children: React.ReactNode;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			role="menuitem"
			onClick={onClick}
			className={cn(
				"hover:bg-selected focus-visible:bg-selected text-2sm flex h-7.5 cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-left whitespace-nowrap outline-none",
				isDangerous && "text-destructive hover:bg-destructive/12",
			)}
		>
			<Icon
				icon={icon}
				size={15}
				className={isDangerous ? undefined : "text-muted-foreground"}
			/>
			{children}
		</button>
	);
}

/** Right at the pointer, wherever the tree puts it first, and never out of the window. */
function MenuBox({
	name,
	anchor,
	children,
}: {
	name: string;
	anchor: ContextMenuOpenContext["anchorRect"];
	children: React.ReactNode;
}) {
	const box = React.useRef<HTMLDivElement>(null);
	React.useLayoutEffect(() => {
		const menu = box.current;
		if (!menu) return;
		menu.style.translate = "none";
		const { left, top, width, height } = menu.getBoundingClientRect();
		// The whole app can be zoomed.
		const zoom = width / menu.offsetWidth || 1;
		const isLow = anchor.bottom + height + 8 > window.innerHeight;
		const x = Math.min(anchor.left + 2, window.innerWidth - width - 8);
		const y = isLow ? Math.max(8, anchor.top - height) : anchor.bottom;
		menu.style.translate = `${(x - left) / zoom}px ${(y - top) / zoom}px`;
	}, [anchor]);
	return (
		<div
			ref={box}
			role="menu"
			aria-label={name}
			className="bg-popover text-popover-foreground shadow-float inset-ring-border absolute top-0 left-0 z-10 flex min-w-52 flex-col gap-0.5 rounded-2xl p-1.5 inset-ring"
		>
			{children}
		</div>
	);
}

/** Names that are typed for the first time. They stand in the tree until then. */
const NEW = "untitled";

/** The Project's files. It only draws the rows in view, so the size of the Project doesn't matter. */
export function EditorTree({
	session,
	list,
	settings,
	onAsk,
}: {
	session: EditorSession;
	list: FileList;
	settings: EditorSettings;
	/** Puts a file into the message box of the open Thread. */
	onAsk: (path: string) => void;
}) {
	const { projectId: id } = session;
	const { active, expanded } = useSession(session);
	const { showIgnored, stickyFolders, flatFolders, coloredIcons } = settings;
	const first = React.useMemo(
		() => inputOf(list, settings),
		// biome-ignore lint/correctness/useExhaustiveDependencies: later ones are put in below.
		[],
	);
	const isRevealing = React.useRef(false);
	const making = React.useRef(new Set<string>());
	const reload = () => void session.reload();

	const { model } = useFileTree({
		preparedInput: first.preparedInput,
		gitStatus: first.gitStatus,
		initialExpandedPaths: expanded,
		unloadedDirectories: showIgnored
			? list.ignored.filter((path) => path.endsWith("/"))
			: [],
		stickyFolders,
		flattenEmptyDirectories: flatFolders,
		// Its icon already says which kind of file it is.
		nameTruncationPriority: "start",
		unsafeCSS: cutAtEnd,
		flattenedSegmentsTruncation: "end",
		itemHeight: 26,
		density: 0.85,
		icons: iconsFor(coloredIcons),
		composition: { contextMenu: { enabled: true, triggerMode: "right-click" } },
		onExpandedChange: (path, isOpen) => {
			const now = session.snapshot().expanded;
			session.setExpanded(
				isOpen ? [...now, path] : now.filter((one) => one !== path),
			);
		},
		onSelectionChange: ([path, ...others]) => {
			if (isRevealing.current || !path || others.length > 0) return;
			if (path.endsWith("/") || making.current.has(path)) return;
			void session.open(path, { isTemporary: true });
		},
		renaming: {
			onError: (title) => notify({ kind: "warning", title }),
			onRename: ({ sourcePath, destinationPath, isFolder }) => {
				const key = isFolder ? `${sourcePath}/` : sourcePath;
				if (making.current.delete(key)) {
					void attempt(
						api.editor.create.mutate({
							id,
							path: isFolder ? `${destinationPath}/` : destinationPath,
						}),
					).then(async () => {
						await session.reload();
						if (!isFolder) void session.open(destinationPath);
					});
					return;
				}
				void move(sourcePath, destinationPath);
			},
		},
		dragAndDrop: {
			onDropComplete: ({ draggedPaths, target }) => {
				for (const path of draggedPaths) {
					const from = path.replace(/\/$/, "");
					const name = from.split("/").at(-1);
					const to = `${target.directoryPath ?? ""}${name}`;
					if (from !== to) void move(from, to);
				}
			},
		},
	});

	const move = async (from: string, to: string) => {
		const isMoved = await attempt(
			api.editor.move.mutate({ id, from, to }).then(() => true),
		);
		if (isMoved) session.renamed(from, to);
		// The tree already shows it. When it didn't work, this puts it back.
		await session.reload();
	};

	const latestSettings = React.useRef(settings);
	latestSettings.current = settings;
	// A new list only counts when it says something new.
	const shown = React.useRef({ list, showIgnored });
	React.useEffect(() => {
		const before = shown.current;
		if (before.list === list && before.showIgnored === showIgnored) return;
		shown.current = { list, showIgnored };
		const isSame =
			before.showIgnored === showIgnored &&
			before.list.paths.length === list.paths.length &&
			before.list.paths.every((path, index) => path === list.paths[index]);
		const { preparedInput, gitStatus } = inputOf(list, latestSettings.current);
		if (!isSame && making.current.size === 0) {
			model.resetPaths({
				preparedInput,
				initialExpandedPaths: model.getExpandedPaths(),
			});
		}
		model.setGitStatus(gitStatus);
	}, [list, showIgnored, model]);
	React.useEffect(() => {
		model.setIcons(iconsFor(coloredIcons));
	}, [coloredIcons, model]);

	// Shows where the open file is.
	React.useEffect(() => {
		if (!active) return;
		const item = model.getItem(active);
		if (!item || model.getSelectedPaths().includes(active)) return;
		isRevealing.current = true;
		const open = new Set([...model.getExpandedPaths(), ...parentsOf(active)]);
		model.setExpandedPaths([...open]);
		for (const path of model.getSelectedPaths()) {
			model.getItem(path)?.deselect();
		}
		item.select();
		model.scrollToPath(active, { offset: "nearest", focus: false });
		isRevealing.current = false;
	}, [active, model]);

	const make = (folder: string, isFolder: boolean) => {
		let name = NEW;
		for (let count = 2; model.getItem(folder + name); count++) {
			name = `${NEW}-${count}`;
		}
		const path = `${folder}${name}${isFolder ? "/" : ""}`;
		making.current.add(path);
		if (folder) {
			model.setExpandedPaths([
				...new Set([...model.getExpandedPaths(), ...parentsOf(folder), folder]),
			]);
		}
		model.add(path);
		model.startRenaming(path, { removeIfCanceled: true });
	};
	const latest = React.useRef(make);
	latest.current = make;
	React.useEffect(() => {
		const onMake = (event: Event) =>
			latest.current(
				folderOf(session.snapshot().active ?? ""),
				(event as CustomEvent<boolean>).detail,
			);
		const onFold = () => {
			model.setExpandedPaths([]);
			session.setExpanded([]);
		};
		window.addEventListener("editor-make", onMake);
		window.addEventListener("editor-fold", onFold);
		return () => {
			window.removeEventListener("editor-make", onMake);
			window.removeEventListener("editor-fold", onFold);
		};
	}, [model, session]);

	const menu = (
		{ path, kind, name }: ContextMenuItem,
		{ close, anchorRect }: ContextMenuOpenContext,
	) => {
		const isFolder = kind === "directory";
		const folder = isFolder ? path.replace(/\/?$/, "/") : folderOf(path);
		const run = (then: () => void) => () => {
			close({ restoreFocus: false });
			then();
		};
		const plain = path.replace(/\/$/, "");
		return (
			<MenuBox name={name} anchor={anchorRect}>
				<MenuItem icon={NewThreadIcon} onClick={run(() => make(folder, false))}>
					New file
				</MenuItem>
				<MenuItem icon={NewProjectIcon} onClick={run(() => make(folder, true))}>
					New folder
				</MenuItem>
				{!isFolder && (
					<MenuItem
						icon={SplitIcon}
						onClick={run(() => void session.openBeside(plain))}
					>
						Open beside
					</MenuItem>
				)}
				<MenuDivider />
				<MenuItem
					icon={EditIcon}
					onClick={run(() => model.startRenaming(path))}
				>
					Rename
				</MenuItem>
				<MenuItem
					icon={CopyIcon}
					onClick={run(
						() =>
							void navigator.clipboard
								.writeText(plain)
								.then(() => notify({ title: "Path copied" })),
					)}
				>
					Copy the path
				</MenuItem>
				<MenuItem
					icon={OpenFolderIcon}
					onClick={run(() => showInFolder(`${list.root}/${plain}`))}
				>
					Show in its folder
				</MenuItem>
				<MenuItem icon={CommentIcon} onClick={run(() => onAsk(plain))}>
					Mention it to the agent
				</MenuItem>
				<MenuItem
					icon={HideIcon}
					onClick={run(() => {
						void session.change({ hidden: [...settings.hidden, plain] });
						notify({
							title: `${name} is hidden`,
							description: "The editor’s settings bring it back.",
						});
					})}
				>
					Hide it
				</MenuItem>
				<MenuDivider />
				<MenuItem
					icon={DeleteIcon}
					isDangerous
					onClick={run(() => {
						void attempt(
							api.editor.remove.mutate({ id, path: plain }).then(() => {
								session.deleted(plain);
								notify({ title: `${name} is in the recycle bin` });
							}),
						).then(reload);
					})}
				>
					Delete
				</MenuItem>
			</MenuBox>
		);
	};

	return (
		<FileTree
			model={model}
			style={look}
			className="min-h-0 flex-1"
			renderContextMenu={menu}
			onDoubleClick={() => active && session.pin(active)}
		/>
	);
}

const MenuDivider = () => (
	<hr className="bg-divider mx-2.5 my-1 h-px border-0" />
);
