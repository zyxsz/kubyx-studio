import { CommandMenu } from "@kubyx-studio/ui/components/command-menu";
import { issueStatusLooks } from "@kubyx-studio/ui/components/issue";
import { Kbd } from "@kubyx-studio/ui/components/kbd";
import { ThreadStatus } from "@kubyx-studio/ui/components/thread-status";
import {
	AssetIcon,
	CommentIcon,
	DesignIcon,
	FolderIcon,
	IssueIcon,
	MemoryIcon,
	NewProjectIcon,
	NewThreadIcon,
	PlaceIcon,
	PlaytestIcon,
	SendIcon,
	SettingsIcon,
	SidebarIcon,
	StudioIcon,
	WorkflowIcon,
} from "@kubyx-studio/ui/lib/icons";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { isReady, useMemory } from "@/lib/memory";
import { providerLooks } from "@/lib/models";
import { useOverview, useProject, useThreads } from "@/lib/overview";
import { useOpenProject } from "@/lib/use-open-project";
import { useWork } from "@/lib/work";
import { beginNewProject } from "@/new-project/draft";

/** Ctrl+K: finds Threads and Projects, and runs actions. */
export function Commands({
	open,
	onOpenChange,
	onNewThread,
	onToggleSidebar,
	onSettings,
	onFeedback,
	onAsk,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onNewThread: () => void;
	onToggleSidebar: () => void;
	onSettings: () => void;
	onFeedback: () => void;
	/** Starts a Thread with this message. */
	onAsk: (text: string) => void;
}) {
	const { projects } = useOverview();
	const threads = useThreads();
	const project = useProject();
	const navigate = useNavigate();
	const openProject = useOpenProject();
	const sync = useMemory()?.sync;
	const { plans, issues } = useWork();
	const [query, setQuery] = React.useState("");
	return (
		<CommandMenu
			open={open}
			onOpenChange={onOpenChange}
			query={query}
			onQueryChange={setQuery}
			groups={[
				{
					title: "Threads",
					items: threads
						.filter(
							({ projectId, parentId }) =>
								projectId === project?.id && parentId === null,
						)
						.map((thread) => ({
							id: thread.id,
							label: thread.title,
							icon: providerLooks[thread.provider].icon,
							detail: thread.settledAt
								? "Settled"
								: (thread.branch ?? undefined),
							keywords: thread.provider,
							show: thread.settledAt ? "searching" : undefined,
							aside: (
								<ThreadStatus
									status={thread.status}
									since={thread.statusSince}
								/>
							),
							onSelect: () =>
								void navigate({
									to: "/threads/$threadId",
									params: { threadId: thread.id },
								}),
						})),
				},
				{
					title: "Issues",
					items: [
						...plans.map(({ id, title, kind }) => ({
							id,
							label: title,
							icon: IssueIcon,
							detail: kind === "feature" ? "Feature" : "Plan",
							show: "searching" as const,
							onSelect: () =>
								void navigate({
									to: "/issues/plan/$planId",
									params: { planId: id },
								}),
						})),
						...issues.map(({ id, number, title, status }) => ({
							id,
							label: `#${number} ${title}`,
							icon: issueStatusLooks[status].icon,
							detail: issueStatusLooks[status].label,
							show: "searching" as const,
							onSelect: () =>
								void navigate({
									to: "/issues/$issueId",
									params: { issueId: id },
								}),
						})),
					],
				},
				{
					title: "Projects",
					items: projects
						.filter(({ id }) => id !== project?.id)
						.map(({ id, name, path }) => ({
							id,
							label: name,
							icon: FolderIcon,
							detail: path,
							show: "searching" as const,
							onSelect: () => void openProject(path),
						})),
				},
				{
					title: "Actions",
					items: [
						{
							id: "new",
							label: "New Thread",
							icon: NewThreadIcon,
							aside: <Kbd plain>Ctrl N</Kbd>,
							onSelect: onNewThread,
						},
						{
							id: "open",
							label: "Add a game",
							icon: NewProjectIcon,
							keywords: "project folder open new switch",
							onSelect: () => {
								beginNewProject();
								void navigate({ to: "/new" });
							},
						},
						{
							id: "bring",
							label: "Bring a game from Roblox",
							icon: PlaytestIcon,
							keywords: "import port studio rojo project new structure",
							onSelect: () => {
								beginNewProject({ kind: "game", step: "game" });
								void navigate({ to: "/new" });
							},
						},
						{
							id: "issues",
							label: "Issues",
							icon: IssueIcon,
							keywords: "plans features todo tasks work backlog",
							onSelect: () => void navigate({ to: "/issues" }),
						},
						{
							id: "places",
							label: "Places",
							icon: PlaceIcon,
							keywords: "roblox game sub-place universe",
							onSelect: () => void navigate({ to: "/places" }),
						},
						{
							id: "playtests",
							label: "Playtests",
							icon: PlaytestIcon,
							keywords: "play roblox comments notes screenshots overlay",
							onSelect: () => void navigate({ to: "/playtests" }),
						},
						{
							id: "memory",
							label: "Memory",
							icon: MemoryIcon,
							keywords: "remember rules notes claude codex sync",
							detail: isReady(sync, threads)
								? "Suggestions to review"
								: undefined,
							onSelect: () => void navigate({ to: "/memory" }),
						},
						{
							id: "designs",
							label: "Designs",
							icon: DesignIcon,
							keywords: "ui interface menu",
							onSelect: () => void navigate({ to: "/designs" }),
						},
						{
							id: "3d",
							label: "3D",
							icon: AssetIcon,
							keywords: "models assets blender",
							onSelect: () => void navigate({ to: "/3d" }),
						},
						{
							id: "workflows",
							label: "Workflows",
							icon: WorkflowIcon,
							keywords: "steps recipe routine automate repeat",
							onSelect: () => void navigate({ to: "/workflows" }),
						},
						{
							id: "studios",
							label: "Studios",
							icon: StudioIcon,
							keywords: "roblox studio windows memory",
							onSelect: () => void navigate({ to: "/studios" }),
						},
						{
							id: "sidebar",
							label: "Show or hide the sidebar",
							icon: SidebarIcon,
							aside: <Kbd plain>Ctrl Alt S</Kbd>,
							onSelect: onToggleSidebar,
						},
						{
							id: "settings",
							label: "Settings",
							icon: SettingsIcon,
							aside: <Kbd plain>Ctrl ,</Kbd>,
							onSelect: onSettings,
						},
						{
							id: "feedback",
							label: "Send feedback",
							detail: "about the app",
							keywords: "problem bug idea export",
							icon: CommentIcon,
							onSelect: onFeedback,
						},
					],
				},
				{
					title: "Start something new",
					items: [
						{
							id: "ask",
							label: `“${query}”`,
							detail: "in a new Thread",
							icon: SendIcon,
							show: "always",
							onSelect: () => onAsk(query),
						},
					],
				},
			]}
		/>
	);
}
