import {
	readCodeMention,
	readShown,
	toCodeMention,
	tours,
} from "@kubyx-studio/api/contract";
import { AppFrame, slimRoom } from "@kubyx-studio/ui/components/app-frame";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { readTag } from "@kubyx-studio/ui/components/image-chip";
import { PixelCubes } from "@kubyx-studio/ui/components/pixel-cubes";
import { PixelLight } from "@kubyx-studio/ui/components/pixel-light";
import { WindowControls } from "@kubyx-studio/ui/components/window-controls";
import { useMediaQuery } from "@kubyx-studio/ui/hooks/use-media-query";
import { EffortMotionContext } from "@kubyx-studio/ui/lib/effort-motion";
import {
	CodeIcon,
	DetailsIcon,
	QuestionIcon,
	SidebarIcon,
	SidePanelIcon,
} from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import * as React from "react";
import type { Asked } from "@/editor/thread-choices";
import { api, attempt } from "@/lib/api";
import { useAskedSettings } from "@/lib/background";
import { carryPage } from "@/lib/browser";
import { useBrowserAgent } from "@/lib/browser-agent";
import { AppActionsContext } from "@/lib/contexts";
import { windowActions } from "@/lib/desktop";
import { changeDraft, draftOf } from "@/lib/drafts";
import { useLiveDesign } from "@/lib/live-design";
import { useModel } from "@/lib/models-3d";
import {
	closeEditor,
	openEditor,
	toggleEditor,
	useEditing,
} from "@/lib/open-editor";
import {
	signalOf,
	useOverview,
	useOverviewPart,
	useProject,
	useThreadSummary,
	useThreads,
} from "@/lib/overview";
import { PanelProvider, usePanel, usePanelWidth } from "@/lib/panel";
import { useThreadNews } from "@/lib/thread-news";
import { startTour, Tours } from "@/welcome/tour";
import { AppRail } from "./app-rail";
import { AppSidebar, type PageName } from "./app-sidebar";
import { Commands } from "./commands";
import { DesignKitPage, DesignPage, DesignsPage } from "./designs-page";
import { FileViewer } from "./file-viewer";
import { IssuePage } from "./issue-page";
import { IssuesCanvas } from "./issues-canvas";
import { IssuesPage, PlanPage } from "./issues-page";
import { useIssuesView } from "./issues-view";
import { LiveDesign } from "./live-design";
import { MemoryPage } from "./memory-page";
import { MemoryReview } from "./memory-review";
import { ModelPage } from "./model-page";
import { ModelWayDialog } from "./model-way";
import { ModelsPage } from "./models-page";
import { NoProject } from "./no-project";
import { PlacePage } from "./place-page";
import { PlacesPage } from "./places-page";
import { PlaytestPage, PlaytestsPage } from "./playtests-page";
import { SettingsDialog, type SettingsPage } from "./settings-dialog";
import { SideView } from "./side-view";
import { SoundsPage } from "./sounds-page";
import { StudiosPage } from "./studios-page";
import { ThreadAside } from "./thread-aside";
import { ThreadBar } from "./thread-bar";
import { ThreadDetailsDialog } from "./thread-details";
import { ThreadView } from "./thread-view";
import { WorkflowPage } from "./workflow-page";
import { WorkflowsPage } from "./workflows-page";

/** It's large, and many never need it. */
const EditorWindow = React.lazy(() => import("@/editor/window"));

/** Where the light thins out, because text stands in front of it. */
const quiet = {
	comfortable: { from: 0.12, to: 0.88 },
	wide: { from: 0.05, to: 0.95 },
	full: { from: 0, to: 1 },
};

const isWriting = (target: EventTarget | null) =>
	target instanceof HTMLElement &&
	(target.isContentEditable ||
		target.matches("input, textarea, select, [role=menuitem]"));

/** Shift+I, except while writing one. */
function useDetailsKey(toggle: () => void) {
	const latest = React.useRef(toggle);
	latest.current = toggle;
	React.useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			const { shiftKey, ctrlKey, altKey, metaKey, code, repeat } = event;
			if (!shiftKey || ctrlKey || altKey || metaKey || repeat) return;
			if (code !== "KeyI" || isWriting(event.target)) return;
			event.preventDefault();
			latest.current();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, []);
}

function useShortcuts(
	/** With Ctrl. Such as "k", or "alt+s". */
	shortcuts: Record<string, () => void>,
	/** Something in front of the app has keys of its own. */
	isOff = false,
) {
	const latest = React.useRef(shortcuts);
	latest.current = isOff ? {} : shortcuts;
	React.useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			const { ctrlKey, shiftKey, altKey, repeat, key, code } = event;
			if (!ctrlKey || shiftKey || repeat) return;
			// With Alt, some keyboards write another letter.
			const name = altKey
				? `alt+${code.replace("Key", "").toLowerCase()}`
				: key.toLowerCase();
			const run = latest.current[name];
			if (!run) return;
			event.preventDefault();
			run();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, []);
}

/**
 * A Thread that was just started keeps the view it was written in, so the message box can glide down.
 * Every other Thread gets a fresh view.
 */
function useViewKey(threadId: string | null) {
	const [count, setCount] = React.useState(0);
	const [started, setStarted] = React.useState<{ id: string; key: string }>();
	const fresh = `new-${count}`;
	return {
		key:
			threadId === null
				? fresh
				: threadId === started?.id
					? started.key
					: threadId,
		onStarted: (id: string) => {
			setStarted({ id, key: fresh });
			setCount(count + 1);
		},
	};
}

const DETAILS = "details";

/** Whether the details stand beside the Thread. Where they'd cover it, they only show until the user goes on. */
function useDetails(sidebarOpen: boolean) {
	const isWide = useMediaQuery(`(min-width: ${slimRoom(sidebarOpen)}px)`);
	const [isWanted, setIsWanted] = React.useState(
		() => localStorage.getItem(DETAILS) !== "no",
	);
	const [isOver, setIsOver] = React.useState(false);
	return {
		isOn: isWide ? isWanted : isOver,
		show: (isOn: boolean) => {
			if (!isWide) return setIsOver(isOn);
			setIsWanted(isOn);
			localStorage.setItem(DETAILS, isOn ? "yes" : "no");
		},
	};
}

/** The window around every page. */
export function Shell({
	threadId,
	page,
	placeId,
	playtestId,
	issueId,
	planId,
	designId,
	modelId,
	groupId,
	workflowId,
}: {
	threadId: string | null;
	/** The place whose own page is open. */
	placeId?: string;
	playtestId?: string;
	issueId?: string;
	planId?: string;
	/** The 3D model whose own page is open. */
	modelId?: string;
	/** The group of 3D models that's open. */
	groupId?: string;
	designId?: string;
	/** `new` is one that's being written. */
	workflowId?: string;
	/** Shown instead of a Thread. */
	page?: PageName;
}) {
	const { settings } = useOverview();
	const threads = useThreads();
	const project = useProject();
	const navigate = useNavigate();
	const [issuesView] = useIssuesView(planId);
	const [isSidebarOpen, setIsSidebarOpen] = React.useState(true);
	const [isSearching, setIsSearching] = React.useState(false);
	const [isInSettings, setIsInSettings] = React.useState(false);
	const [settingsPage, setSettingsPage] = React.useState<SettingsPage>("look");
	const [detailsOf, setDetailsOf] = React.useState<string | null>(null);
	const { isOpen: isEditing } = useEditing();
	const isDesignFull = useLiveDesign()?.isFull === true;
	const [wasEditing, setWasEditing] = React.useState(false);
	if (isEditing && !wasEditing) setWasEditing(true);
	/** Puts a file, some lines of it, or words about them into the message box of a Thread. */
	const mention = (what: Asked, to: string | null = threadId) => {
		const id = to ?? `new-${project?.id}`;
		const { text: before } = draftOf(id);
		const start = before.trimEnd();
		changeDraft(id, {
			text:
				"text" in what
					? `${start ? `${start}\n\n` : ""}${what.text}`
					: `${start ? `${start} ` : ""}${toCodeMention(what)} `,
		});
		closeEditor();
		if (to === null) void navigate({ to: "/" });
		else {
			void navigate({ to: "/threads/$threadId", params: { threadId: to } });
		}
	};
	const panel = usePanel(threadId, page !== undefined);
	const { openShown } = panel;
	useBrowserAgent((id) => panel.openView("browser", id), panel.openShown);
	// A Design or a 3D model that's tagged in a message opens beside it.
	React.useEffect(() => {
		const onClick = ({ target }: MouseEvent) => {
			const tagged =
				target instanceof Element && target.closest<HTMLElement>("[data-tag]");
			const tag = tagged && readTag(tagged.dataset.tag ?? "");
			if (!tag) return;
			if (tag.kind === "workflow") {
				void navigate({
					to: "/workflows/$workflowId",
					params: { workflowId: tag.id },
				});
			} else if (tag.kind === "code") openEditor(readCodeMention(tag.id));
			else openShown(tag.kind, readShown(tag.id));
		};
		document.addEventListener("click", onClick);
		return () => document.removeEventListener("click", onClick);
	}, [openShown, navigate]);
	const [panelWidth, setPanelWidth] = usePanelWidth();
	const signal = useOverviewPart(({ quietThreads }) =>
		signalOf(
			threadId === null
				? []
				: quietThreads.filter(({ parentId }) => parentId === threadId),
		),
	);
	const hasTrail = useOverviewPart(({ threads }) =>
		threads.some(({ id, trail }) => id === threadId && trail !== null),
	);
	const view = useViewKey(threadId);
	const thread = threads.find(({ id }) => id === threadId);
	// Whoever looks at a 3D model already sees that its agent waits for a review.
	const { model } = useModel(modelId ?? "");
	useThreadNews(
		threadId ?? (model?.review ? model.threadId : null),
		panel.openDelegate,
	);

	/** Only the first page of each explains itself, not a single Design or place. */
	const hasOwn =
		placeId ??
		playtestId ??
		issueId ??
		planId ??
		designId ??
		modelId ??
		groupId ??
		workflowId;
	const tour = hasOwn ? undefined : tours.find((name) => name === page);

	const details = useDetails(isSidebarOpen);
	const summary = useThreadSummary(threadId ?? "");
	const hasDetails =
		details.isOn && !page && !panel.state.isOpen && summary !== undefined;
	const toggleDetails = () => {
		if (page || !threadId) return;
		// The panel is in its place, so it makes room.
		if (panel.state.isOpen) panel.close();
		details.show(!hasDetails);
	};

	const goToNew = () => navigate({ to: "/" });
	const toggleSidebar = () => setIsSidebarOpen((value) => !value);
	useShortcuts(
		{
			k: () => project && setIsSearching((value) => !value),
			n: () => void goToNew(),
			s: () => !page && panel.toggle(),
			d: toggleDetails,
			e: () => project && toggleEditor(),
			"alt+s": toggleSidebar,
			",": () => setIsInSettings(true),
		},
		isEditing || isDesignFull,
	);

	useDetailsKey(() =>
		setDetailsOf((shown) => (shown || page ? null : threadId)),
	);

	// Opening a Thread that finished counts as having seen it.
	const isUnseen = thread?.status === "done";
	React.useEffect(() => {
		if (!threadId || !isUnseen) return;
		const see = () => {
			if (document.hasFocus()) void api.thread.seen.mutate({ id: threadId });
		};
		see();
		window.addEventListener("focus", see);
		return () => window.removeEventListener("focus", see);
	}, [threadId, isUnseen]);

	// A Thread that no longer exists, such as after its Project was removed.
	const isGone = threadId !== null && !thread;
	React.useEffect(() => {
		if (!isGone) return;
		const timer = setTimeout(() => void navigate({ to: "/" }), 1000);
		return () => clearTimeout(timer);
	}, [isGone, navigate]);

	const active =
		thread?.status === "working" ||
		(threadId === null &&
			threads.some(
				({ status, projectId }) =>
					status === "working" && projectId === project?.id,
			));

	const sidebarButton = (
		<Button
			variant="ghost"
			size="icon"
			title="Sidebar (Ctrl Alt S)"
			aria-label={isSidebarOpen ? "Hide sidebar" : "Show sidebar"}
			onClick={toggleSidebar}
		>
			<Icon icon={SidebarIcon} />
		</Button>
	);

	const appActions = React.useRef({
		newThread: () => {},
		openSettings: () => {},
		openDetails: setDetailsOf,
	});
	appActions.current.newThread = () => void goToNew();
	appActions.current.openSettings = () => setIsInSettings(true);
	useAskedSettings((asked) => {
		if (asked) setSettingsPage(asked);
		setIsInSettings(true);
	});

	return (
		<PanelProvider value={panel}>
			<AppActionsContext value={appActions.current}>
				<EffortMotionContext value={settings.effortMotion}>
					<AppFrame
						rail={
							<AppRail
								page={page}
								onOpenSettings={() => setIsInSettings(true)}
							/>
						}
						sidebarOpen={isSidebarOpen}
						sidebar={
							<AppSidebar threadId={threadId} page={page} top={sidebarButton} />
						}
						header={
							<>
								{!isSidebarOpen && (
									<span className="-ml-1.5">{sidebarButton}</span>
								)}
								<ThreadBar threadId={thread ? threadId : null} />
							</>
						}
						panel={
							panel.state.isOpen &&
							!page && (
								<SideView
									threadId={threadId}
									state={panel.state}
									onOpenView={panel.openView}
									onOpenDelegate={panel.openDelegate}
									onOpenDesign={panel.openDesign}
									onOpenModel={panel.openModel}
									onClose={panel.close}
								/>
							)
						}
						aside={hasDetails && summary && <ThreadAside thread={summary} />}
						panelWidth={panelWidth}
						onPanelWidthChange={setPanelWidth}
						windowControls={
							<>
								{tour && (
									<Button
										variant="ghost"
										size="icon"
										title="How this page works"
										aria-label="How this page works"
										onClick={() => startTour(tour)}
									>
										<Icon icon={QuestionIcon} />
									</Button>
								)}
								<Button
									variant="ghost"
									size="icon"
									hidden={!project}
									title="Code editor (Ctrl E)"
									aria-label="Open the code editor"
									aria-pressed={isEditing}
									onClick={toggleEditor}
									className="aria-pressed:text-foreground mr-0.5"
								>
									<Icon icon={CodeIcon} />
								</Button>
								<Button
									variant="ghost"
									size="icon"
									hidden={page !== undefined || !threadId}
									title="Details (Ctrl D)"
									aria-label={
										hasDetails ? "Hide the details" : "Show the details"
									}
									aria-pressed={hasDetails}
									onClick={toggleDetails}
									className="aria-pressed:text-foreground mr-0.5"
								>
									<Icon icon={DetailsIcon} />
								</Button>
								<Button
									variant="ghost"
									size="icon"
									hidden={page !== undefined}
									title="Side panel (Ctrl S)"
									aria-label={
										panel.state.isOpen
											? "Hide the side panel"
											: "Show the side panel"
									}
									aria-pressed={panel.state.isOpen}
									onClick={panel.toggle}
									className="aria-pressed:text-foreground mr-1"
								>
									<Icon icon={SidePanelIcon} />
									{signal && !panel.state.isOpen && (
										<span
											className={cn(
												"absolute top-0.5 right-0.5 size-1.5 rounded-full",
												signal === "needs-you" ? "bg-warning" : "bg-lavender",
											)}
										/>
									)}
								</Button>
								<WindowControls {...windowActions} />
							</>
						}
						backdrop={
							<PixelLight
								active={active}
								sources={[
									{ type: "horizon", x: 0.42 },
									{ type: "pool", x: 0.8, y: 0.16 },
									{ type: "pool", x: 0.93, y: 0.74 },
								]}
							/>
						}
					>
						<PixelLight
							active={active}
							motes={40}
							quiet={quiet[settings.threadWidth] ?? quiet.comfortable}
							sources={[
								{ type: "beam", x: 0.04 },
								{ type: "beam", x: 0.93, width: 52 },
								{ type: "skylight", x: 0.6, width: 300 },
							]}
						/>
						<AnimatePresence>
							{!page &&
								project &&
								(threadId ? thread : settings)?.agent === "kubyx" &&
								// Then the steps are the cubes.
								!hasTrail &&
								// Without a margin, they'd be behind the text.
								!(threadId && settings.threadWidth === "full") && (
									<motion.div
										key={threadId ? "beside" : "around"}
										initial={{ opacity: 0 }}
										animate={{ opacity: 1 }}
										exit={{ opacity: 0 }}
										transition={{ duration: 0.5 }}
										className="pointer-events-none absolute inset-0"
									>
										<PixelCubes
											place={threadId ? "beside" : "around"}
											active={thread?.status === "working"}
										/>
									</motion.div>
								)}
						</AnimatePresence>
						{page === "memory" && project ? (
							<MemoryPage key={project.id} />
						) : page === "memory-review" && project ? (
							<MemoryReview key={project.id} />
						) : page === "3d" && project && modelId ? (
							<ModelPage key={modelId} id={modelId} />
						) : page === "3d" && project ? (
							<ModelsPage key={project.id} groupId={groupId} />
						) : page === "sounds" && project ? (
							<SoundsPage key={project.id} />
						) : page === "workflows" && project && workflowId ? (
							<WorkflowPage key={workflowId} id={workflowId} />
						) : page === "workflows" && project ? (
							<WorkflowsPage key={project.id} />
						) : page === "design-kit" && project ? (
							<DesignKitPage key={project.id} />
						) : page === "designs" && project && designId ? (
							<DesignPage key={designId} id={designId} />
						) : page === "designs" && project ? (
							<DesignsPage key={project.id} />
						) : page === "studios" ? (
							<StudiosPage />
						) : page === "issues" && issueId ? (
							<IssuePage key={issueId} id={issueId} />
						) : page === "issues" && project && issuesView === "canvas" ? (
							<IssuesCanvas key={planId ?? project.id} planId={planId} />
						) : page === "issues" && planId ? (
							<PlanPage key={planId} id={planId} />
						) : page === "issues" && project ? (
							<IssuesPage key={project.id} />
						) : page === "playtests" && playtestId ? (
							<PlaytestPage key={playtestId} id={playtestId} />
						) : page === "playtests" && project ? (
							<PlaytestsPage key={project.id} />
						) : page === "places" && project && placeId ? (
							<PlacePage key={placeId} id={placeId} />
						) : page === "places" && project ? (
							<PlacesPage key={project.id} />
						) : project || threadId ? (
							<ThreadView
								key={view.key}
								threadId={threadId}
								onStarted={(id) => {
									view.onStarted(id);
									panel.carryOver(id);
									carryPage(id);
									void navigate({
										to: "/threads/$threadId",
										params: { threadId: id },
									});
								}}
							/>
						) : (
							<NoProject />
						)}
						<Commands
							open={isSearching}
							onOpenChange={setIsSearching}
							onNewThread={goToNew}
							onToggleSidebar={toggleSidebar}
							onSettings={() => setIsInSettings(true)}
							onFeedback={() => {
								setSettingsPage("feedback");
								setIsInSettings(true);
							}}
							onAsk={async (text) => {
								if (!project) return;
								const started = await attempt(
									api.thread.start.mutate({
										projectId: project.id,
										text,
										images: [],
										model: settings.model,
										effort: settings.effort,
										fast: settings.fast,
										accessMode: settings.accessMode,
									}),
								);
								if (started) {
									await navigate({
										to: "/threads/$threadId",
										params: { threadId: started.id },
									});
								}
							}}
						/>
						<ThreadDetailsDialog
							threadId={detailsOf}
							onClose={() => setDetailsOf(null)}
						/>
						<FileViewer />
						<Tours page={project ? tour : undefined} />
						<LiveDesign />
						{project && (isEditing || wasEditing) && (
							<React.Suspense>
								<EditorWindow
									project={project}
									threadId={threadId}
									onMention={mention}
									onOpenThread={(id) => {
										closeEditor();
										void navigate({
											to: "/threads/$threadId",
											params: { threadId: id },
										});
									}}
								/>
							</React.Suspense>
						)}
						<ModelWayDialog />
						<SettingsDialog
							open={isInSettings}
							onOpenChange={setIsInSettings}
							page={settingsPage}
							onPageChange={setSettingsPage}
						/>
					</AppFrame>
				</EffortMotionContext>
			</AppActionsContext>
		</PanelProvider>
	);
}
