import type {
	ModelGroup,
	ModelKind,
	ModelSummary,
	Models,
	ModelWay,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuTrigger,
} from "@kubyx-studio/ui/components/context-menu";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@kubyx-studio/ui/components/dropdown-menu";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptySuggestion,
	EmptySuggestions,
	EmptyTitle,
} from "@kubyx-studio/ui/components/empty";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Input } from "@kubyx-studio/ui/components/input";
import { Loading } from "@kubyx-studio/ui/components/loading";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { PixelMeter } from "@kubyx-studio/ui/components/pixel-meter";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import { Tip } from "@kubyx-studio/ui/components/tip";
import {
	ArrowRightIcon,
	AssetIcon,
	DeleteIcon,
	EditIcon,
	EntityIcon,
	FavoriteIcon,
	MapIcon,
	MoreIcon,
	MoveIcon,
	NotFavoriteIcon,
	ObjectIcon,
} from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import {
	type Dragged,
	keyOf,
	modelsIn,
	movedTo,
	pathOf,
	sorted,
	withInner,
} from "@/lib/model-groups";
import { askModelWay, wayNames } from "@/lib/model-way";
import { count, kindNames, stateOf, useModels } from "@/lib/models-3d";
import { useProject, useThreads } from "@/lib/overview";
import { usePrepareThread } from "@/lib/work";
import { WayCard } from "@/new-project/way-card";
import {
	DeleteGroupDialog,
	DeleteModelDialog,
	describeGroup,
	GroupCard,
	GroupDialog,
	GroupMark,
	MoveDialog,
	SortCard,
	useCardDrag,
} from "./model-groups";
import { BlenderStrip, MakingCanvas, progressOf } from "./model-making";
import { ModelPicture } from "./model-picture";

const starts = [
	{
		icon: EntityIcon,
		title: "A character",
		detail: "A pet, an NPC or a player, with animations",
		text: "Make a 3D character for the game with me. Show me a few ideas first: ",
	},
	{
		icon: ObjectIcon,
		title: "An object",
		detail: "A tool, a coin, a chest, anything that stands around",
		text: "Make a 3D object for the game with me. Show me a few ideas first: ",
	},
	{
		icon: MapIcon,
		title: "A map",
		detail: "A place you can walk through before it’s in the game",
		text: "Make a 3D map for the game with me. Show me a few ideas first: ",
	},
];

/** Only so many can move at once. A graphics card runs out of room for more. */
const MOVING = 3;
/** With fewer than these, everything is in view anyway. */
const WORTH_SEARCHING = 8;

function ModelCard({
	model,
	files,
	projectId,
	isMoving,
	isFavorite,
	onFavorite,
	where,
	onOpen,
	...props
}: Omit<React.ComponentProps<"button">, "ref"> & {
	model: ModelSummary;
	files: string;
	projectId: string;
	/** It's one of the few that may be drawn live. */
	isMoving: boolean;
	isFavorite: boolean;
	onFavorite: (isOn: boolean) => void;
	/** The group it's in, when that isn't obvious. */
	where?: string;
	onOpen: () => void;
}) {
	const { title, kind, variants, openComments } = model;
	const state = stateOf(model);
	const clips = Math.max(0, ...variants.map(({ clips }) => clips.length));
	const progress =
		state === "working" || state === "exporting" || state === "stopped"
			? progressOf(model)
			: undefined;
	const label = isFavorite ? "Not a favorite anymore" : "Make it a favorite";
	return (
		// What's far outside of the view isn't laid out or painted.
		<div className="group/like relative [contain-intrinsic-size:auto_230px] [content-visibility:auto]">
			<button
				type="button"
				data-slot="model-card"
				onClick={onOpen}
				className={cn(
					"group/card flex w-full cursor-pointer flex-col gap-2.5 rounded-2xl text-left select-none",
					focusRing,
				)}
				{...props}
			>
				<span className="after:inset-ring-foreground/8 group-hover/card:after:inset-ring-foreground/22 relative grid aspect-4/3 w-full place-items-center overflow-hidden rounded-2xl bg-[#1a191d] after:absolute after:inset-0 after:rounded-[inherit] after:inset-ring after:transition-shadow after:duration-150">
					{variants.length === 0 && isMoving ? (
						<MakingCanvas model={model} files={files} className="size-full" />
					) : (
						<ModelPicture
							projectId={projectId}
							files={files}
							id={model.id}
							kind={kind}
							thumb={model.thumb}
							canBeDrawn={variants.length > 0}
						/>
					)}
					{state === "review" && (
						<span className="absolute top-2.5 left-2.5 flex h-6.5 items-center gap-1.5 rounded-full bg-[#151418]/85 pr-2.5 pl-2 text-xs font-medium">
							<PixelIcon name="needs-you" />
							Waiting for you
						</span>
					)}
				</span>
				<span className="flex w-full flex-col gap-1 px-1">
					<span className="flex items-baseline gap-2 text-sm">
						<span className="min-w-0 truncate font-medium">{title}</span>
						{progress && progress.share !== null && state !== "stopped" && (
							<span className="text-soft ml-auto shrink-0 text-xs tabular-nums">
								{Math.round(progress.share * 100)} %
							</span>
						)}
					</span>
					{progress ? (
						<>
							<span className="text-muted-foreground truncate text-xs">
								{progress.title}
								{state !== "stopped" && ` · ${progress.detail}`}
							</span>
							{state !== "stopped" && progress.share !== null && (
								<PixelMeter
									value={progress.share * 0.89}
									label={progress.title}
									className="mt-1 flex-none"
								/>
							)}
						</>
					) : (
						<span className="text-soft truncate text-xs">
							{[
								where,
								kindNames[kind],
								variants.length > 1 && count(variants.length, "variant"),
								clips > 0 && count(clips, "animation"),
								openComments > 0 && count(openComments, "open comment"),
							]
								.filter(Boolean)
								.join(" · ")}
						</span>
					)}
				</span>
			</button>
			<Tip label={label}>
				<button
					type="button"
					aria-label={label}
					aria-pressed={isFavorite}
					onPointerDown={(event) => event.stopPropagation()}
					onClick={() => onFavorite(!isFavorite)}
					className={cn(
						"text-foreground/70 hover:text-foreground aria-pressed:text-foreground absolute top-2.5 right-2.5 grid size-7 cursor-pointer place-items-center rounded-full bg-[#151418]/85 opacity-0 transition-[opacity,color] duration-150 group-focus-within/like:opacity-100 group-hover/like:opacity-100 aria-pressed:opacity-100",
						focusRing,
					)}
				>
					<Icon icon={isFavorite ? FavoriteIcon : NotFavoriteIcon} size={14} />
				</button>
			</Tip>
		</div>
	);
}

type Asking =
	| { type: "new" }
	| { type: "edit" | "delete"; group: ModelGroup }
	| { type: "move"; what: Dragged; title: string }
	| { type: "delete-model"; model: ModelSummary };

/** Groups and models at one place. The same on the 3D page and beside a Thread. */
const isMaking = (model: ModelSummary) =>
	["working", "exporting"].includes(stateOf(model));

export function ModelBrowser({
	all,
	projectId,
	group: open,
	threadId,
	isCompact = false,
	onGroup,
	onModel,
}: {
	all: Models;
	projectId: string;
	/** The group that's open. */
	group: string | null;
	/** Its own models come first. */
	threadId?: string | null;
	/** Beside a Thread, where the panel already says what this is. */
	isCompact?: boolean;
	onGroup: (id: string | null) => void;
	onModel: (id: string) => void;
}) {
	const { models, groups, files, favorites } = all;
	const [onlyFavorites, setOnlyFavorites] = React.useState(false);
	/** Right away, before the server says the same. */
	const [liked, setLiked] = React.useState<Record<string, boolean>>({});
	// biome-ignore lint/correctness/useExhaustiveDependencies: whatever comes from the server counts.
	React.useEffect(() => setLiked({}), [favorites]);
	const isFavorite = (id: string) => liked[id] ?? favorites.includes(id);
	const favor = (id: string, isOn: boolean) => {
		setLiked((before) => ({ ...before, [id]: isOn }));
		void attempt(api.model.favorite.mutate({ id: projectId, model: id, isOn }));
	};
	const prepare = usePrepareThread();
	const [kind, setKind] = React.useState<ModelKind | "all">("all");
	const [search, setSearch] = React.useState("");
	const [asking, setAsking] = React.useState<Asking>();
	const path = pathOf(groups, open);
	const group = path.at(-1);
	const here = group?.id ?? null;
	const below = here === null ? models : modelsIn(models, groups, here);
	const words = search.trim().toLowerCase();
	const fits = (model: ModelSummary) =>
		(kind === "all" || model.kind === kind) &&
		(!onlyFavorites || isFavorite(model.id)) &&
		(!words || `${model.title} ${model.about}`.toLowerCase().includes(words));
	// A search looks into every group below. Otherwise, each place shows only its own.
	const isFlat = words !== "" || kind !== "all" || onlyFavorites;
	/** Until the server says the same. */
	const [wanted, setWanted] = React.useState<{ at: string; order: string[] }>();
	const at = here ?? "";
	const saved = all.order[at];
	const order = wanted?.at === at ? wanted.order : saved;
	// biome-ignore lint/correctness/useExhaustiveDependencies: whatever comes from the server counts.
	React.useEffect(() => setWanted(undefined), [all.order]);
	const shown = isFlat
		? below.filter(fits)
		: sorted(
				models.filter((model) => model.group === here),
				"model",
				order,
			);
	const inner =
		here === null
			? groups
			: groups.filter(
					({ id }) => withInner(groups, here).has(id) && id !== here,
				);
	const shownGroups = isFlat
		? words
			? inner.filter(({ title, about }) =>
					`${title} ${about}`.toLowerCase().includes(words),
				)
			: []
		: sorted(
				groups.filter(({ parent }) => parent === here),
				"group",
				order,
			);
	const sort = (
		what: Dragged,
		{ key, side }: { key: string; side: "before" | "after" },
	) => {
		const keys = [
			...shownGroups.map(({ id }) => keyOf({ type: "group", id })),
			...shown.map(({ id }) => keyOf({ type: "model", id })),
		];
		const next = movedTo(keys, keyOf(what), key, side);
		setWanted({ at, order: next });
		void attempt(
			api.model.sort.mutate({ id: projectId, group: here, order: next }),
		);
	};
	// What a search found has no order of its own.
	const drag = useCardDrag(projectId, all, isFlat ? undefined : sort);
	const isHeld = (type: Dragged["type"], id: string) =>
		drag.held?.what.type === type && drag.held.what.id === id;
	const threads = useThreads();
	// What a sub-agent makes counts for the Thread the user started.
	const rootOf = (id: string | null): string | null => {
		const parentId = threads.find((one) => one.id === id)?.parentId;
		return parentId ? rootOf(parentId) : id;
	};
	const root = threadId ? rootOf(threadId) : null;
	const own =
		root && !isFlat && here === null
			? models
					.filter((model) => rootOf(model.threadId) === root)
					// What waits for the user first, then what's being made, then what changed last.
					.sort(
						(a, b) =>
							Number(b.review !== null) - Number(a.review !== null) ||
							Number(isMaking(b)) - Number(isMaking(a)) ||
							b.updatedAt - a.updatedAt,
					)
			: [];
	const making = own.filter(isMaking).length;
	const kinds = [...new Set(below.map((model) => model.kind))];
	const moving = [...own, ...shown]
		.filter(({ variants }) => variants.length === 0)
		.slice(0, MOVING);
	const isBusy = models.some(isMaking);
	const close = () => setAsking(undefined);
	const grid = cn(
		"grid gap-x-5 gap-y-7",
		isCompact
			? "grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-x-4 gap-y-6"
			: "grid-cols-[repeat(auto-fill,minmax(230px,1fr))]",
	);

	const modelCard = (model: ModelSummary) => (
		<ContextMenu>
			<ContextMenuTrigger className="min-w-0 data-popup-open:bg-transparent">
				<ModelCard
					model={model}
					files={files}
					projectId={projectId}
					isMoving={moving.includes(model)}
					isFavorite={isFavorite(model.id)}
					onFavorite={(isOn) => favor(model.id, isOn)}
					where={
						isFlat && model.group !== here
							? groups.find(({ id }) => id === model.group)?.title
							: undefined
					}
					onOpen={() => onModel(model.id)}
					onPointerDown={(event) =>
						drag.start(event, { type: "model", id: model.id }, model.title)
					}
				/>
			</ContextMenuTrigger>
			<ContextMenuContent>
				<DropdownMenuItem
					shortcut="F"
					onClick={() => favor(model.id, !isFavorite(model.id))}
				>
					<Icon
						icon={isFavorite(model.id) ? FavoriteIcon : NotFavoriteIcon}
						className="text-muted-foreground"
					/>
					{isFavorite(model.id) ? "Not a favorite" : "Favorite"}
				</DropdownMenuItem>
				<DropdownMenuItem
					shortcut="M"
					onClick={() =>
						setAsking({
							type: "move",
							what: { type: "model", id: model.id },
							title: model.title,
						})
					}
				>
					<Icon icon={MoveIcon} className="text-muted-foreground" />
					Move to a group
				</DropdownMenuItem>
				<DropdownMenuItem
					variant="destructive"
					shortcut="D"
					onClick={() => setAsking({ type: "delete-model", model })}
				>
					<Icon icon={DeleteIcon} />
					Delete
				</DropdownMenuItem>
			</ContextMenuContent>
		</ContextMenu>
	);
	const groupItems = (one: ModelGroup) => (
		<>
			<DropdownMenuItem
				shortcut="E"
				onClick={() => setAsking({ type: "edit", group: one })}
			>
				<Icon icon={EditIcon} className="text-muted-foreground" />
				Edit
			</DropdownMenuItem>
			<DropdownMenuItem
				shortcut="M"
				onClick={() =>
					setAsking({
						type: "move",
						what: { type: "group", id: one.id },
						title: one.title,
					})
				}
			>
				<Icon icon={MoveIcon} className="text-muted-foreground" />
				Move to another group
			</DropdownMenuItem>
			<DropdownMenuItem
				variant="destructive"
				shortcut="D"
				onClick={() => setAsking({ type: "delete", group: one })}
			>
				<Icon icon={DeleteIcon} />
				Delete
			</DropdownMenuItem>
		</>
	);

	return (
		<div className={cn("flex w-full flex-col", isCompact ? "gap-5" : "gap-6")}>
			{(path.length > 0 || !isCompact) && (
				<header
					className={cn(
						"flex flex-wrap items-center gap-x-4 gap-y-3",
						isCompact && "-mt-1",
					)}
				>
					{group && <GroupMark group={group} all={all} />}
					<div className="flex min-w-48 flex-1 flex-col gap-1">
						{path.length > 0 && (
							<nav
								aria-label="Where this group is"
								className="-ml-1.5 flex flex-wrap items-center text-xs"
							>
								{[null, ...path.slice(0, -1)].map((one) => (
									<React.Fragment key={one?.id ?? ""}>
										<button
											type="button"
											data-drop-group={one?.id ?? ""}
											onClick={() => onGroup(one?.id ?? null)}
											className={cn(
												"text-muted-foreground hover:text-foreground cursor-pointer rounded-md px-1.5 py-0.5 transition-colors duration-100",
												drag.isOver(one?.id ?? null) &&
													"bg-lavender/20 text-foreground",
												focusRing,
											)}
										>
											{one?.title ?? "3D models"}
										</button>
										<Icon
											icon={ArrowRightIcon}
											size={12}
											className="text-faint"
										/>
									</React.Fragment>
								))}
							</nav>
						)}
						<h1
							className={cn(
								"font-medium tracking-tight text-pretty",
								isCompact ? "text-base" : "text-2xl",
							)}
						>
							{group?.title ?? "3D models"}
						</h1>
						{group?.about && (
							<p className="text-muted-foreground max-w-150 text-sm text-pretty">
								{group.about}
							</p>
						)}
						{group && (
							<p className="text-soft text-xs">
								{describeGroup(group.id, all)}
							</p>
						)}
					</div>
					{isBusy && !isCompact && <BlenderStrip className="w-auto" />}
				</header>
			)}
			<div className="flex flex-wrap items-center gap-2">
				{below.length >= WORTH_SEARCHING && (
					<Input
						aria-label="Search the 3D models"
						placeholder="Search"
						value={search}
						onChange={({ target }) => setSearch(target.value)}
						onKeyDown={(event) => {
							if (event.key !== "Escape" || !search) return;
							event.stopPropagation();
							setSearch("");
						}}
						className="w-44"
					/>
				)}
				{(onlyFavorites || below.some(({ id }) => isFavorite(id))) && (
					<Button
						variant="ghost"
						aria-pressed={onlyFavorites}
						onClick={() => setOnlyFavorites(!onlyFavorites)}
						className="aria-pressed:bg-secondary aria-pressed:text-foreground gap-1.5"
					>
						<Icon
							icon={onlyFavorites ? FavoriteIcon : NotFavoriteIcon}
							size={14}
						/>
						Favorites
					</Button>
				)}
				{kinds.length > 1 && (
					<SegmentedControl
						value={kind}
						onValueChange={setKind}
						aria-label="Kind"
					>
						<SegmentedControlItem value="all">All</SegmentedControlItem>
						{kinds.map((one) => (
							<SegmentedControlItem key={one} value={one}>
								{kindNames[one]}s
							</SegmentedControlItem>
						))}
					</SegmentedControl>
				)}
				<div className="ml-auto flex items-center gap-2">
					{group && (
						<DropdownMenu modal={false}>
							<DropdownMenuTrigger
								render={
									<Button
										variant="ghost"
										size="icon"
										aria-label="More about this group"
									/>
								}
							>
								<Icon icon={MoreIcon} />
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end">
								{groupItems(group)}
							</DropdownMenuContent>
						</DropdownMenu>
					)}
					{!isCompact && <WayButton way={all.way} />}
					<Button
						variant="secondary"
						data-tour="group"
						onClick={() => setAsking({ type: "new" })}
					>
						New group
					</Button>
					{!isCompact && (
						<Button
							data-tour="new-model"
							onClick={() =>
								void prepare({
									text: `Make a 3D model for the game with me${group ? `, in the group “${path.map(({ title }) => title).join(" / ")}”` : ""}. Show me a few ideas first: `,
								})
							}
						>
							New model
						</Button>
					)}
				</div>
			</div>
			{own.length > 0 && (
				<section className="flex flex-col gap-3">
					<h2 className="text-2sm flex gap-2 font-medium">
						From this Thread
						{making > 0 && (
							<span className="text-soft font-normal tabular-nums">
								{making === 1 ? "1 being made" : `${making} being made`}
							</span>
						)}
					</h2>
					<div className={grid}>
						{own.map((model) => (
							<React.Fragment key={model.id}>{modelCard(model)}</React.Fragment>
						))}
					</div>
				</section>
			)}
			{shownGroups.length + shown.length > 0 && (
				<section className="flex flex-col gap-3">
					{own.length > 0 && (
						<h2 className="text-2sm font-medium">All of them</h2>
					)}
					<div className={grid}>
						{shownGroups.map((one) => (
							<SortCard
								key={one.id}
								id={keyOf({ type: "group", id: one.id })}
								isHeld={isHeld("group", one.id)}
								gap={drag.gapAt(keyOf({ type: "group", id: one.id }))}
							>
								<ContextMenu>
									<ContextMenuTrigger className="min-w-0 data-popup-open:bg-transparent">
										<GroupCard
											group={one}
											all={all}
											isOver={drag.isOver(one.id)}
											onOpen={() => {
												setSearch("");
												onGroup(one.id);
											}}
											onPointerDown={(event) =>
												drag.start(
													event,
													{ type: "group", id: one.id },
													one.title,
												)
											}
										/>
									</ContextMenuTrigger>
									<ContextMenuContent>{groupItems(one)}</ContextMenuContent>
								</ContextMenu>
							</SortCard>
						))}
						{shown.map((model) => {
							const key = keyOf({ type: "model", id: model.id });
							return (
								<SortCard
									key={model.id}
									id={key}
									isHeld={isHeld("model", model.id)}
									gap={drag.gapAt(key)}
								>
									{modelCard(model)}
								</SortCard>
							);
						})}
					</div>
				</section>
			)}
			{shown.length + shownGroups.length === 0 && (
				<p className="text-muted-foreground py-10 text-center text-sm text-pretty">
					{isFlat
						? "Nothing here fits that."
						: "This group is empty. Drag models onto it, or right-click one to move it here."}
				</p>
			)}
			{drag.ghost}
			{asking?.type === "new" && (
				<GroupDialog projectId={projectId} parent={here} onClose={close} />
			)}
			{asking?.type === "edit" && (
				<GroupDialog
					projectId={projectId}
					group={asking.group}
					parent={asking.group.parent}
					onClose={close}
				/>
			)}
			{asking?.type === "move" && (
				<MoveDialog
					projectId={projectId}
					all={all}
					what={asking.what}
					title={asking.title}
					onClose={close}
				/>
			)}
			{asking?.type === "delete-model" && (
				<DeleteModelDialog
					projectId={projectId}
					id={asking.model.id}
					title={asking.model.title}
					onClose={close}
				/>
			)}
			{asking?.type === "delete" && (
				<DeleteGroupDialog
					projectId={projectId}
					group={asking.group}
					onClose={close}
					onGone={() => {
						if (asking.group.id === here) onGroup(asking.group.parent);
					}}
				/>
			)}
		</div>
	);
}

/** How new models are made, and the way to change it. */
function WayButton({ way }: { way: ModelWay | null }) {
	const project = useProject();
	// Until there's an answer, a card asks for it.
	if (!project || !way) return null;
	return (
		<Button
			variant="ghost"
			title="How new models are made"
			onClick={() =>
				askModelWay({
					projectId: project.id,
					name: project.name,
					way,
					hasFiles: true,
				})
			}
		>
			{`Made with ${wayNames[way]}`}
		</Button>
	);
}

/** What the 3D page and the panel show before there's any model. */
export function NoModels({ canStart = true }: { canStart?: boolean }) {
	const prepare = usePrepareThread();
	const all = useModels();
	return (
		<Empty>
			<EmptyMedia
				icon={AssetIcon}
				// The question below has to fit into a small window.
				className={cn(
					canStart && all?.way === null && "[@media(max-height:800px)]:hidden",
				)}
			/>
			<EmptyHeader>
				<EmptyTitle>No 3D models yet</EmptyTitle>
				<EmptyDescription>
					{canStart
						? "Agents build them in Blender or with code. You watch them come together here, turn them around, and say what should change."
						: "Ask for a character, an object or a map, and watch it here while it’s made."}
				</EmptyDescription>
			</EmptyHeader>
			{canStart && (
				<EmptySuggestions>
					{starts.map(({ icon, title, detail, text }) => (
						<EmptySuggestion
							key={title}
							icon={icon}
							detail={detail}
							onClick={() => void prepare({ text })}
						>
							{title}
						</EmptySuggestion>
					))}
				</EmptySuggestions>
			)}
			{canStart && all && <WayButton way={all.way} />}
			{canStart && <WayCard className="mt-2 max-w-124" />}
		</Empty>
	);
}

/** Every 3D model of the Project, or the ones in one group. */
export function ModelsPage({ groupId = null }: { groupId?: string | null }) {
	const all = useModels();
	const project = useProject();
	const navigate = useNavigate();
	if (!all || !project) return <Loading title="Opening the 3D models" />;
	if (all.models.length === 0 && all.groups.length === 0) return <NoModels />;
	return (
		<div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto">
			<div className="mx-auto flex w-full max-w-280 flex-col gap-7 px-8 pt-8 pb-14">
				<WayCard />
				<ModelBrowser
					key={groupId ?? ""}
					all={all}
					projectId={project.id}
					group={groupId}
					onGroup={(id) =>
						void (id
							? navigate({ to: "/3d/group/$groupId", params: { groupId: id } })
							: navigate({ to: "/3d" }))
					}
					onModel={(id) =>
						void navigate({ to: "/3d/$modelId", params: { modelId: id } })
					}
				/>
			</div>
		</div>
	);
}
