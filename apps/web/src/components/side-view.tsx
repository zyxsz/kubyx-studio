import type { Designs, Thread } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { CodeDiff } from "@kubyx-studio/ui/components/code-block";
import {
	DelegateGroup,
	DelegateItem,
	DelegateList,
	DelegatesEmpty,
} from "@kubyx-studio/ui/components/delegate-list";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@kubyx-studio/ui/components/empty";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Loading } from "@kubyx-studio/ui/components/loading";
import {
	SidePanel,
	SidePanelCanvas,
	SidePanelFooter,
	SidePanelHeader,
} from "@kubyx-studio/ui/components/side-panel";
import {
	type PanelView,
	SidePanelMenu,
	SidePanelSwitch,
} from "@kubyx-studio/ui/components/side-panel-views";
import { DiffStat } from "@kubyx-studio/ui/components/step";
import { ThreadStatus } from "@kubyx-studio/ui/components/thread-status";
import { Tip } from "@kubyx-studio/ui/components/tip";
import { formatExactDuration } from "@kubyx-studio/ui/lib/duration";
import {
	AssetIcon,
	BrowserIcon,
	CloseIcon,
	CodeIcon,
	DelegateIcon,
	DesignIcon,
	ExpandIcon,
	ThinkingIcon,
} from "@kubyx-studio/ui/lib/icons";
import { toPreview } from "@kubyx-studio/ui/lib/preview";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { usePage } from "@/lib/browser";
import { changesOf, useConversation } from "@/lib/conversation";
import { PIECES, useDesigns } from "@/lib/designs";
import { kindNames, useModels } from "@/lib/models-3d";
import { isBusy, signalOf, useChildren, useOverview } from "@/lib/overview";
import type { PanelState, PanelViewId } from "@/lib/panel";
import { useOpenWhole } from "@/lib/thread-links";
import { BrowserView } from "./browser-view";
import { DesignGrid } from "./designs-page";
import { DesignSlot } from "./live-design";
import { ModelTag } from "./model-tag";
import { ModelsSide } from "./models-side";
import { fileName, lookOf } from "./step-view";
import { ThreadView } from "./thread-view";

/** Everything one turn changed, file by file. */
function useChanges(changes: PanelState["changes"]) {
	const items = useConversation(changes?.threadId ?? null)?.items;
	return React.useMemo(
		() => (items && changes ? changesOf(items, changes.outcomeId) : []),
		[items, changes],
	);
}

function Changes({ files }: { files: ReturnType<typeof useChanges> }) {
	return (
		<div className="relative flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-2.5">
			{files.map(({ path, added, removed, patches }) => (
				<section key={path} className="flex flex-col gap-2">
					<h3 className="text-2sm flex items-center gap-2.5 px-1.5 pt-1">
						<span className="truncate font-medium" title={path}>
							{fileName(path)}
						</span>
						<DiffStat added={added} removed={removed} />
					</h3>
					{patches.map((patch, index) => (
						<CodeDiff
							key={`${path}-${index}`}
							name={path}
							patch={patch}
							className="max-h-none"
						/>
					))}
				</section>
			))}
		</div>
	);
}

function Delegate({ agent, onOpen }: { agent: Thread; onOpen: () => void }) {
	const { title, provider, status, statusSince, createdAt, activity } = agent;
	const isWorking = isBusy(agent);
	const steps = activity?.steps ?? 0;
	const look = activity?.doing && lookOf(activity.doing);
	const openWhole = useOpenWhole();
	return (
		<DelegateItem
			title={title}
			provider={provider}
			status={status}
			since={statusSince}
			model={<ModelTag agent={agent} />}
			steps={steps}
			took={
				isWorking
					? undefined
					: formatExactDuration((statusSince - createdAt) / 1000)
			}
			doing={
				isWorking
					? look
						? {
								icon: look.icon,
								text: (
									<>
										{look.verb[0]} {look.target}
									</>
								),
							}
						: { icon: ThinkingIcon, text: "Thinking" }
					: undefined
			}
			said={toPreview(activity?.said ?? "")}
			isKubyx={agent.agent === "kubyx"}
			onOpen={onOpen}
			onOpenWhole={openWhole(agent.id)}
		/>
	);
}

const stop = (id: string) => void attempt(api.thread.stop.mutate({ id }));

/** The panel beside a Thread: its sub-agents, a browser, and what changed. */
export function SideView({
	threadId,
	state: { view, delegateId, changes, design: openDesign, model: openModel },
	onOpenView,
	onOpenDelegate,
	onOpenDesign,
	onOpenModel,
	onClose,
}: {
	threadId: string | null;
	state: PanelState;
	/** `null` goes back to the panel's menu. */
	onOpenView: (view: PanelViewId | null) => void;
	onOpenDelegate: (id: string | undefined) => void;
	onOpenDesign: (id: string | undefined) => void;
	onOpenModel: (open: PanelState["model"]) => void;
	onClose: () => void;
}) {
	const children = useChildren(threadId);
	const page = usePage(threadId ?? "new");
	const designs = useDesigns();
	const design = designs?.designs.find(({ id }) => id === openDesign?.id);
	const models = useModels();
	const navigate = useNavigate();
	const model =
		view === "3d"
			? models?.models.find(({ id }) => id === openModel?.id)
			: undefined;
	const modelGroup = model ? null : (openModel?.group ?? null);
	const files = useChanges(view === "changes" ? changes : undefined);
	const working = children.filter(isBusy);
	const family = new Set([threadId, ...children.map(({ id }) => id)]);
	const ownModels = (models?.models ?? []).filter(
		(one) => one.threadId !== null && family.has(one.threadId),
	);
	const delegate = children.find(({ id }) => id === delegateId);
	const isConversation = view === "agents" && delegate !== undefined;

	const views: PanelView<PanelViewId>[] = [
		{
			id: "agents",
			label: "Sub-agents",
			icon: DelegateIcon,
			shortcut: "A",
			signal: signalOf(children),
		},
		{ id: "design", label: "Designs", icon: DesignIcon, shortcut: "D" },
		{
			id: "3d",
			label: "3D models",
			icon: AssetIcon,
			shortcut: "M",
			signal: ownModels.some(({ review }) => review)
				? "needs-you"
				: ownModels.some(
							({ isWorking, status }) => isWorking && status !== "ready",
						)
					? "active"
					: undefined,
		},
		{ id: "browser", label: "Browser", icon: BrowserIcon, shortcut: "B" },
		{
			id: "changes",
			label: "Changes",
			icon: CodeIcon,
			shortcut: "C",
			unavailable: changes ? undefined : "None opened yet",
		},
	];

	const { title, kind } =
		view === null
			? { title: "Side panel", kind: undefined }
			: view === "design"
				? { title: design?.title ?? "Designs", kind: design && "Design" }
				: view === "3d"
					? {
							title: model?.title ?? "3D models",
							kind: model && kindNames[model.kind],
						}
					: view === "browser"
						? { title: "Browser", kind: hostOf(page.url) }
						: view === "changes"
							? {
									title: "Changes",
									kind: `${files.length} ${files.length === 1 ? "file" : "files"}`,
								}
							: delegate
								? { title: delegate.title, kind: <ModelTag agent={delegate} /> }
								: {
										title: "Sub-agents",
										kind:
											working.length > 0
												? `${working.length} working`
												: undefined,
									};
	const added = files.reduce((sum, file) => sum + file.added, 0);
	const removed = files.reduce((sum, file) => sum + file.removed, 0);

	return (
		<SidePanel>
			<SidePanelHeader
				title={title}
				kind={kind}
				onBack={
					view === "design" && openDesign
						? () => onOpenDesign(undefined)
						: model
							? () => onOpenModel({ group: model.group })
							: view === "3d" && modelGroup
								? () =>
										onOpenModel({
											group:
												models?.groups.find(({ id }) => id === modelGroup)
													?.parent ?? null,
										})
								: isConversation
									? () => onOpenDelegate(undefined)
									: view === null
										? undefined
										: () => onOpenView(null)
				}
			>
				<SidePanelSwitch
					views={views}
					value={view}
					onValueChange={onOpenView}
					className="mr-1.5 shrink-0"
				/>
				{isConversation && (
					<Button
						variant="ghost"
						size="icon"
						title="Open it on the whole page"
						aria-label="Open it on the whole page"
						onClick={() =>
							void navigate({
								to: "/threads/$threadId",
								params: { threadId: delegate.id },
							})
						}
					>
						<Icon icon={ExpandIcon} size={15} />
					</Button>
				)}
				{view === "design" && (
					<Tip label="Open it on the whole page" side="bottom">
						<Button
							variant="ghost"
							size="icon"
							aria-label="Open it on the whole page"
							onClick={() =>
								void (design
									? navigate({
											to: "/designs/$designId",
											params: { designId: design.id },
										})
									: navigate({ to: "/designs" }))
							}
						>
							<Icon icon={ExpandIcon} size={15} />
						</Button>
					</Tip>
				)}
				{view === "3d" && (
					<Button
						variant="ghost"
						size="icon"
						title="Open it on the whole page"
						aria-label="Open it on the whole page"
						onClick={() =>
							void (model
								? navigate({
										to: "/3d/$modelId",
										params: { modelId: model.id },
									})
								: modelGroup
									? navigate({
											to: "/3d/group/$groupId",
											params: { groupId: modelGroup },
										})
									: navigate({ to: "/3d" }))
						}
					>
						<Icon icon={ExpandIcon} size={15} />
					</Button>
				)}
				<Button
					variant="ghost"
					size="icon"
					aria-label="Close panel"
					onClick={onClose}
				>
					<Icon icon={CloseIcon} />
				</Button>
			</SidePanelHeader>
			<SidePanelCanvas
				plain={
					isConversation ||
					view === "changes" ||
					view === "design" ||
					view === "3d"
				}
				className={
					view === null ||
					view === "browser" ||
					view === "design" ||
					view === "3d"
						? "mb-2"
						: undefined
				}
			>
				{view === null && <SidePanelMenu views={views} onOpen={onOpenView} />}
				{view === "browser" && <BrowserView threadId={threadId} />}
				{view === "design" && (
					<DesignSide
						threadId={threadId}
						open={openDesign}
						found={designs}
						onOpen={onOpenDesign}
					/>
				)}
				{view === "3d" && (
					<ModelsSide
						threadId={threadId}
						open={openModel}
						onOpen={onOpenModel}
					/>
				)}
				{view === "changes" && <Changes files={files} />}
				{view === "agents" &&
					(delegate ? (
						<ThreadView key={delegate.id} threadId={delegate.id} />
					) : children.length === 0 ? (
						<DelegatesEmpty />
					) : (
						<DelegateList>
							{[
								{ title: "Working", agents: working },
								{
									title: "Done",
									agents: children.filter((child) => !isBusy(child)),
								},
							].map(({ title: group, agents }) => (
								<DelegateGroup key={group} title={group}>
									{agents.map((agent) => (
										<Delegate
											key={agent.id}
											agent={agent}
											onOpen={() => onOpenDelegate(agent.id)}
										/>
									))}
								</DelegateGroup>
							))}
						</DelegateList>
					))}
			</SidePanelCanvas>
			{view === "changes" && (
				<SidePanelFooter>
					From one turn
					<DiffStat added={added} removed={removed} />
				</SidePanelFooter>
			)}
			{view === "agents" && (
				<SidePanelFooter>
					<span className="min-w-0 text-pretty">
						{delegate
							? delegate.origin === "delegate"
								? "It works for this Thread, and you can write to it."
								: "It only talks to the agent that started it."
							: "They work in the same folder as this Thread."}
					</span>
					{delegate ? (
						<ThreadStatus
							status={delegate.status}
							since={delegate.statusSince}
							className="pr-1.5"
						/>
					) : (
						working.some(({ origin }) => origin === "delegate") && (
							<Button
								variant="secondary"
								onClick={() => {
									for (const { id, origin } of working) {
										if (origin === "delegate") stop(id);
									}
								}}
							>
								Stop all
							</Button>
						)
					)}
				</SidePanelFooter>
			)}
		</SidePanel>
	);
}

/** Designs beside the Thread that makes them. */
function DesignSide({
	threadId,
	open,
	found,
	onOpen,
}: {
	threadId: string | null;
	open: PanelState["design"];
	found: Designs | undefined;
	onOpen: (id: string | undefined) => void;
}) {
	const { threads } = useOverview();
	if (!found) return <Loading title="Looking for Designs" />;
	if (open && found.designs.some(({ id }) => id === open.id)) {
		return (
			<DesignSlot
				id={open.id}
				asked={open}
				place={{ kind: "panel", threadId }}
			/>
		);
	}
	// What a sub-agent does counts for the Thread the user started.
	const rootOf = (id: string | null): string | null => {
		const parentId = threads.find((one) => one.id === id)?.parentId;
		return parentId ? rootOf(parentId) : id;
	};
	const root = rootOf(threadId);
	const isUsed = (used: string[]) => root !== null && used.includes(root);
	// This Thread's own come first. The kit's pieces are the first thing there is to see, so they count here too.
	const designs = found.designs.toSorted(
		(a, b) =>
			Number(isUsed(b.threads)) - Number(isUsed(a.threads)) ||
			Number(a.id === PIECES) - Number(b.id === PIECES),
	);
	if (designs.length === 0) {
		return (
			<Empty>
				<EmptyMedia icon={DesignIcon} />
				<EmptyHeader>
					<EmptyTitle>No Designs yet</EmptyTitle>
					<EmptyDescription>
						Ask for a menu or a screen, and watch it here while it’s made.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}
	return (
		<div className="relative min-h-0 flex-1 overflow-y-auto p-4">
			<DesignGrid
				designs={designs}
				files={found.files}
				threadId={root}
				onOpen={onOpen}
			/>
		</div>
	);
}

function hostOf(url: string) {
	try {
		return new URL(url).host.replace(/^www\./, "");
	} catch {
		return undefined;
	}
}
