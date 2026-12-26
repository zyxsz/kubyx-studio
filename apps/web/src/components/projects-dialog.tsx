import type { Place, Project } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog } from "@kubyx-studio/ui/components/dialog";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { PixelLight } from "@kubyx-studio/ui/components/pixel-light";
import { AgentIcon } from "@kubyx-studio/ui/components/provider-icon";
import { ThreadStatus } from "@kubyx-studio/ui/components/thread-status";
import {
	CheckIcon,
	FolderIcon,
	OpenFolderIcon,
	PlaceIcon,
	PlaytestIcon,
	UnreadIcon,
} from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { askBringGame } from "@/lib/bring-game";
import { showInFolder } from "@/lib/desktop";
import { isBusy, useOverview, useProject, useThreads } from "@/lib/overview";
import { formatWhen } from "@/lib/time";
import { useOpenProject } from "@/lib/use-open-project";
import { CopyButton } from "./copy-button";

/** The picture of a Project's game, or a folder until there's one. */
export function ProjectImage({
	places,
	id,
	className,
}: {
	places: Place[];
	id: string | undefined;
	className?: string;
}) {
	const own = places.filter(({ projectId, icon }) => projectId === id && icon);
	const icon = (own.find(({ isStart }) => isStart) ?? own[0])?.icon;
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

const light: React.ComponentProps<typeof PixelLight>["sources"] = [
	{ type: "horizon", x: 0.7, height: 120 },
];

function Row({
	project,
	isShown,
	isOpen,
	onShow,
	onOpen,
}: {
	project: Project;
	isShown: boolean;
	/** It's the one the app works with. */
	isOpen: boolean;
	onShow: () => void;
	onOpen: () => void;
}) {
	const { places } = useOverview();
	const threads = useThreads();
	const own = threads.filter(({ projectId }) => projectId === project.id);
	const needsYou = own.some(({ status }) => status === "needs-you");
	const isWorking = own.some(isBusy);
	return (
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

/** Everything about one Project that's worth knowing before going there. */
function About({
	project,
	isOpen,
	onOpen,
	onClose,
}: {
	project: Project;
	isOpen: boolean;
	onOpen: () => Promise<void>;
	onClose: () => void;
}) {
	const { places, playtests } = useOverview();
	const threads = useThreads();
	const navigate = useNavigate();
	const [isOpening, setIsOpening] = React.useState(false);
	const inIt = <One extends { projectId: string }>(all: One[]) =>
		all.filter(({ projectId }) => projectId === project.id);
	const own = inIt(threads).filter(({ parentId }) => !parentId);
	const busy = inIt(threads).filter(isBusy).length;
	const ownPlaces = inIt(places);
	const recent = own
		.toSorted((a, b) => b.statusSince - a.statusSince)
		.slice(0, 4);
	const open = async () => {
		setIsOpening(true);
		await onOpen();
		setIsOpening(false);
	};
	return (
		<div className="flex min-h-0 min-w-0 flex-1 flex-col">
			<div className="border-divider relative flex h-32 shrink-0 items-end gap-4 overflow-hidden border-b px-6 pb-5">
				<PixelLight active={busy > 0} sources={light} />
				<ProjectImage
					places={places}
					id={project.id}
					className="inset-ring-foreground/12 relative size-16 shrink-0 rounded-[18px] shadow-[0_4px_16px_rgb(0_0_0/45%)]"
				/>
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
	const [shownId, setShownId] = React.useState<string>();
	// It always begins with the one that's open.
	React.useEffect(() => {
		if (open) setShownId(undefined);
	}, [open]);
	const shown = projects.find(({ id }) => id === shownId) ?? current;
	// The one that was opened last comes first, and a click shouldn't move it.
	const sorted = projects.toSorted((a, b) => a.name.localeCompare(b.name));
	const goTo = async (path?: string) => {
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
						/>
					))}
				</div>
				<div className="flex flex-col gap-1.5 p-3">
					<Button
						variant="ghost"
						className="h-9 w-full rounded-xl"
						title="An agent copies it into files, and puts them in order"
						onClick={() => {
							onOpenChange(false);
							askBringGame();
						}}
					>
						<Icon icon={PlaytestIcon} size={15} />
						Bring a game from Roblox
					</Button>
					<Button
						variant="secondary"
						className="h-9 w-full rounded-xl"
						title="A folder with a game in it, or an empty one"
						onClick={() => void goTo()}
					>
						<Icon icon={OpenFolderIcon} size={15} />
						Open a folder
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
				/>
			) : (
				<div className="text-muted-foreground grid flex-1 place-items-center px-10 text-center text-pretty">
					A Project keeps one Roblox game together, in a folder on your PC.
				</div>
			)}
		</Dialog>
	);
}
