import type { Place, Project } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuTrigger,
} from "@kubyx-studio/ui/components/context-menu";
import { Dialog } from "@kubyx-studio/ui/components/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@kubyx-studio/ui/components/dropdown-menu";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { PixelLight } from "@kubyx-studio/ui/components/pixel-light";
import { AgentIcon } from "@kubyx-studio/ui/components/provider-icon";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { ThreadStatus } from "@kubyx-studio/ui/components/thread-status";
import {
	CheckIcon,
	CloseIcon,
	EditIcon,
	FolderIcon,
	ImageIcon,
	NewProjectIcon,
	PlaceIcon,
	PlaytestIcon,
	RestoreIcon,
	UnreadIcon,
} from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attachmentUrl, attempt } from "@/lib/api";
import { showInFolder } from "@/lib/desktop";
import { toIcon } from "@/lib/images";
import { isBusy, useOverview, useProject, useThreads } from "@/lib/overview";
import { formatWhen } from "@/lib/time";
import { useOpenProject } from "@/lib/use-open-project";
import { beginNewProject } from "@/new-project/draft";
import { CopyButton } from "./copy-button";
import { RemoveProject } from "./remove-project";

/** The picture the user chose for a Project, the one of its game, or a folder until there's one. */
export function ProjectImage({
	places,
	id,
	className,
}: {
	places: Place[];
	id: string | undefined;
	className?: string;
}) {
	const chosen = useOverview().projectPictures[id ?? ""];
	const own = places.filter(({ projectId, icon }) => projectId === id && icon);
	const icon = chosen
		? attachmentUrl(chosen)
		: (own.find(({ isStart }) => isStart) ?? own[0])?.icon;
	const [failed, setFailed] = React.useState<string>();
	return icon && icon !== failed ? (
		<img
			src={icon}
			alt=""
			onError={() => setFailed(icon)}
			className={cn("object-cover", className)}
		/>
	) : (
		<span className={cn("bg-muted grid place-items-center", className)}>
			<Icon icon={FolderIcon} className="text-foreground/80" />
		</span>
	);
}

/** Lets the user choose a picture of their own. Put `input` anywhere, and call `choose` on a click. */
function usePicture(project: Project) {
	const input = React.useRef<HTMLInputElement>(null);
	const { id } = project;
	const hasOwn = useOverview().projectPictures[id] !== undefined;
	const set = async (file: File | undefined) => {
		if (!file) return;
		const image = await toIcon(file).catch(() => null);
		if (image) await attempt(api.project.setPicture.mutate({ id, image }));
		else {
			notify({
				kind: "error",
				title: "This file isn’t a picture the app can read",
				description: "PNG, JPG, WebP and GIF work.",
			});
		}
	};
	return {
		hasOwn,
		choose: () => input.current?.click(),
		reset: () =>
			void attempt(api.project.setPicture.mutate({ id, image: null })),
		input: (
			<input
				ref={input}
				type="file"
				accept="image/png,image/jpeg,image/webp,image/gif"
				hidden
				onChange={(event) => {
					void set(event.target.files?.[0]);
					// The same file can be chosen again.
					event.target.value = "";
				}}
			/>
		),
	};
}

/** What a right click on a Project and a click on its picture have in common. */
function PictureItems({ picture }: { picture: ReturnType<typeof usePicture> }) {
	return (
		<>
			<DropdownMenuItem onClick={picture.choose}>
				<Icon icon={ImageIcon} className="text-muted-foreground" />
				Choose a picture
			</DropdownMenuItem>
			{picture.hasOwn && (
				<DropdownMenuItem onClick={picture.reset}>
					<Icon icon={RestoreIcon} className="text-muted-foreground" />
					Use the game’s picture
				</DropdownMenuItem>
			)}
		</>
	);
}

const light: React.ComponentProps<typeof PixelLight>["sources"] = [
	{ type: "horizon", x: 0.7, height: 120 },
];

function Row({
	project,
	isShown,
	isOpen,
	onShow,
	onOpen,
	onRemove,
}: {
	project: Project;
	isShown: boolean;
	/** It's the one the app works with. */
	isOpen: boolean;
	onShow: () => void;
	onOpen: () => void;
	onRemove: () => void;
}) {
	const { places } = useOverview();
	const threads = useThreads();
	const own = threads.filter(({ projectId }) => projectId === project.id);
	const needsYou = own.some(({ status }) => status === "needs-you");
	const isWorking = own.some(isBusy);
	const picture = usePicture(project);
	const row = (
		<button
			type="button"
			aria-pressed={isShown}
			title={`${project.path}. Double-click to open it.`}
			onClick={onShow}
			onDoubleClick={onOpen}
			className={cn(
				"hover:bg-hover aria-pressed:bg-selected flex w-full cursor-pointer items-center gap-3 rounded-xl p-2 text-left transition-colors duration-100",
				focusRing,
			)}
		>
			<ProjectImage
				places={places}
				id={project.id}
				className="size-9 shrink-0 rounded-[10px]"
			/>
			<span className="min-w-0 flex-1">
				<span className="block truncate font-medium">{project.name}</span>
				<span className="text-soft block truncate text-xs">
					{isOpen ? "Open now" : `Opened ${formatWhen(project.openedAt)}`}
				</span>
			</span>
			{(needsYou || isWorking) && (
				<PixelIcon name={needsYou ? "needs-you" : "working"} className="mr-1" />
			)}
		</button>
	);
	return (
		<>
			{picture.input}
			<ContextMenu>
				<ContextMenuTrigger>{row}</ContextMenuTrigger>
				<ContextMenuContent>
					{!isOpen && (
						<DropdownMenuItem onClick={onOpen}>
							<Icon icon={PlaytestIcon} className="text-muted-foreground" />
							Open it
						</DropdownMenuItem>
					)}
					<DropdownMenuItem onClick={() => showInFolder(project.path)}>
						<Icon icon={FolderIcon} className="text-muted-foreground" />
						Show the folder
					</DropdownMenuItem>
					<PictureItems picture={picture} />
					<DropdownMenuSeparator />
					<DropdownMenuItem onClick={onRemove}>
						<Icon icon={CloseIcon} className="text-muted-foreground" />
						Remove from Kubyx
					</DropdownMenuItem>
				</ContextMenuContent>
			</ContextMenu>
		</>
	);
}

function Count({
	icon,
	many,
	one,
	more,
	detail,
}: {
	icon: IconShape;
	many: number;
	one: string;
	more: string;
	detail?: string;
}) {
	return (
		<div className="flex flex-col gap-1.5 px-4 py-3.5">
			<span className="flex items-baseline gap-2">
				<span className="text-xl font-medium tracking-tight tabular-nums">
					{many}
				</span>
				<Icon icon={icon} size={14} className="text-soft ml-auto self-center" />
			</span>
			<span className="text-soft truncate text-xs">
				{many === 1 ? one : more}
				{detail && `, ${detail}`}
			</span>
		</div>
	);
}

const pictureButton = cn(
	"group/picture relative size-16 shrink-0 cursor-pointer overflow-hidden rounded-[18px] shadow-[0_4px_16px_rgb(0_0_0/45%)]",
	focusRing,
);

/** Everything about one Project that's worth knowing before going there. */
function About({
	project,
	isOpen,
	onOpen,
	onClose,
	onRemove,
}: {
	project: Project;
	isOpen: boolean;
	onOpen: () => Promise<void>;
	onClose: () => void;
	onRemove: () => void;
}) {
	const { places, playtests } = useOverview();
	const threads = useThreads();
	const navigate = useNavigate();
	const picture = usePicture(project);
	const [isOpening, setIsOpening] = React.useState(false);
	const inIt = <One extends { projectId: string }>(all: One[]) =>
		all.filter(({ projectId }) => projectId === project.id);
	const own = inIt(threads).filter(({ parentId }) => !parentId);
	const busy = inIt(threads).filter(isBusy).length;
	const ownPlaces = inIt(places);
	const recent = own
		.toSorted((a, b) => b.statusSince - a.statusSince)
		.slice(0, 4);
	const face = (
		<>
			<ProjectImage places={places} id={project.id} className="size-full" />
			<span className="absolute inset-0 grid place-items-center bg-black/55 opacity-0 transition-opacity duration-150 group-hover/picture:opacity-100 group-focus-visible/picture:opacity-100 group-data-popup-open/picture:opacity-100">
				<Icon icon={EditIcon} size={18} />
			</span>
		</>
	);
	const open = async () => {
		setIsOpening(true);
		await onOpen();
		setIsOpening(false);
	};
	return (
		<div className="flex min-h-0 min-w-0 flex-1 flex-col">
			<div className="border-divider relative flex h-32 shrink-0 items-end gap-4 overflow-hidden border-b px-6 pb-5">
				<PixelLight active={busy > 0} sources={light} />
				{picture.input}
				{picture.hasOwn ? (
					<DropdownMenu>
						<DropdownMenuTrigger
							aria-label="Change the picture"
							title="Change the picture"
							className={pictureButton}
						>
							{face}
						</DropdownMenuTrigger>
						<DropdownMenuContent>
							<PictureItems picture={picture} />
						</DropdownMenuContent>
					</DropdownMenu>
				) : (
					<button
						type="button"
						aria-label="Choose a picture"
						title="Choose a picture"
						onClick={picture.choose}
						className={pictureButton}
					>
						{face}
					</button>
				)}
				<div className="relative min-w-0 flex-1 pb-0.5">
					<h3 className="truncate text-xl font-medium tracking-tight">
						{project.name}
					</h3>
					<p className="text-muted-foreground flex min-w-0 items-center gap-0.5 text-xs">
						<span className="truncate" title={project.path}>
							{project.path}
						</span>
						<CopyButton value={project.path} label="path" />
					</p>
				</div>
			</div>
			<div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 pt-5 pb-5">
				<div className="divide-divider bg-foreground/4 grid grid-cols-3 divide-x rounded-2xl">
					<Count
						icon={UnreadIcon}
						many={own.length}
						one="Thread"
						more="Threads"
						detail={busy > 0 ? `${busy} working` : undefined}
					/>
					<Count
						icon={PlaceIcon}
						many={ownPlaces.length}
						one="place"
						more="places"
					/>
					<Count
						icon={PlaytestIcon}
						many={inIt(playtests).length}
						one="playtest"
						more="playtests"
					/>
				</div>
				{recent.length > 0 && (
					<section>
						<h4 className="text-soft pb-1.5 text-xs">Last Threads</h4>
						<ul className="-mx-2.5 flex flex-col">
							{recent.map((thread) => (
								<li key={thread.id}>
									<button
										type="button"
										onClick={async () => {
											if (!isOpen) await onOpen();
											onClose();
											void navigate({
												to: "/threads/$threadId",
												params: { threadId: thread.id },
											});
										}}
										className={cn(
											"hover:bg-hover text-2sm flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 text-left transition-colors duration-100",
											focusRing,
										)}
									>
										<AgentIcon
											provider={thread.provider}
											isKubyx={thread.agent === "kubyx"}
											active={thread.status === "working"}
											className="text-soft"
										/>
										<span className="min-w-0 flex-1 truncate">
											{thread.title}
										</span>
										<ThreadStatus
											status={thread.status}
											since={thread.statusSince}
										/>
									</button>
								</li>
							))}
						</ul>
					</section>
				)}
				{ownPlaces.length > 0 && (
					<section>
						<h4 className="text-soft pb-2 text-xs">Places</h4>
						<ul className="flex flex-wrap gap-1.5">
							{ownPlaces.map(({ id, name, isStart }) => (
								<li
									key={id}
									title={isStart ? "Players start here" : undefined}
									className="bg-foreground/5 flex h-7 max-w-full items-center gap-1.5 rounded-lg px-2.5 text-xs"
								>
									<span className="truncate">{name}</span>
								</li>
							))}
						</ul>
					</section>
				)}
			</div>
			<footer className="border-divider flex shrink-0 items-center gap-2 border-t px-6 py-3.5">
				<Button variant="ghost" onClick={() => showInFolder(project.path)}>
					<Icon icon={FolderIcon} size={14} />
					Show the folder
				</Button>
				<Button variant="ghost" title="No file is deleted" onClick={onRemove}>
					<Icon icon={CloseIcon} size={14} />
					Remove
				</Button>
				<span className="flex-1" />
				{isOpen ? (
					<span className="text-muted-foreground flex items-center gap-1.5 text-xs">
						<Icon icon={CheckIcon} size={14} className="text-success" />
						You’re in this one
					</span>
				) : (
					<Button loading={isOpening} onClick={() => void open()}>
						Open {project.name}
					</Button>
				)}
			</footer>
		</div>
	);
}

/** All Projects, and what goes on in each. */
export function ProjectsDialog({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { projects } = useOverview();
	const current = useProject();
	const openProject = useOpenProject();
	const navigate = useNavigate();
	const [shownId, setShownId] = React.useState<string>();
	const [removing, setRemoving] = React.useState<Project>();
	// It always begins with the one that's open.
	React.useEffect(() => {
		if (open) setShownId(undefined);
	}, [open]);
	const shown = projects.find(({ id }) => id === shownId) ?? current;
	// The one that was opened last comes first, and a click shouldn't move it.
	const sorted = projects.toSorted((a, b) => a.name.localeCompare(b.name));
	const goTo = async (path: string) => {
		await openProject(path);
		onOpenChange(false);
	};
	return (
		<Dialog
			open={open}
			onOpenChange={onOpenChange}
			title="Projects"
			isBare
			initialFocus={false}
			className="h-140 w-210 flex-row overflow-hidden rounded-3xl"
		>
			<div className="border-divider flex w-72 shrink-0 flex-col border-r bg-[#121115]">
				<h2 className="px-5 pt-5 pb-3 text-base font-medium">Projects</h2>
				<div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3">
					{sorted.map((project) => (
						<Row
							key={project.id}
							project={project}
							isShown={project.id === shown?.id}
							isOpen={project.id === current?.id}
							onShow={() => setShownId(project.id)}
							onOpen={() => void goTo(project.path)}
							onRemove={() => setRemoving(project)}
						/>
					))}
				</div>
				<div className="p-3">
					<Button
						variant="secondary"
						className="h-9 w-full rounded-xl"
						title="A folder you have, a new one, or a game from Roblox"
						onClick={() => {
							onOpenChange(false);
							beginNewProject();
							void navigate({ to: "/new" });
						}}
					>
						<Icon icon={NewProjectIcon} size={15} />
						Add a game
					</Button>
				</div>
			</div>
			{shown ? (
				<About
					key={shown.id}
					project={shown}
					isOpen={shown.id === current?.id}
					onOpen={() => goTo(shown.path)}
					onClose={() => onOpenChange(false)}
					onRemove={() => setRemoving(shown)}
				/>
			) : (
				<div className="text-muted-foreground grid flex-1 place-items-center px-10 text-center text-pretty">
					A Project keeps one Roblox game together, in a folder on your PC.
				</div>
			)}
			{removing && (
				<RemoveProject
					project={removing}
					isOpen={removing.id === current?.id}
					onClose={() => setRemoving(undefined)}
					onGone={() => {
						setShownId(undefined);
						// The app goes on with another one, or with none.
						if (removing.id === current?.id) onOpenChange(false);
					}}
				/>
			)}
		</Dialog>
	);
}
