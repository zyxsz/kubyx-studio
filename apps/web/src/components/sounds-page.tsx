import type { Sound, SoundKind } from "@kubyx-studio/api/contract";
import { soundKinds } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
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
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import {
	AssetIcon,
	CheckIcon,
	CommentIcon,
	DeleteIcon,
	EntityIcon,
	MapIcon,
	MoreIcon,
	ObjectIcon,
	SoundIcon,
} from "@kubyx-studio/ui/lib/icons";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import {
	kindNames,
	makerNames,
	stopSound,
	useGameSounds,
} from "@/lib/game-sounds";
import { useModels } from "@/lib/models-3d";
import { useProject, useThreads } from "@/lib/overview";
import { formatWhen } from "@/lib/time";
import { usePrepareThread } from "@/lib/work";
import { Variants } from "./sound-parts";

const starts = [
	{
		icon: EntityIcon,
		title: "Sounds for an animation",
		detail: "On the right frames, with variants to choose from",
		text: "Make the sounds for an animation of one of our 3D models. It’s this one: ",
	},
	{
		icon: ObjectIcon,
		title: "Sounds for the interface",
		detail: "Clicks, rewards and warnings that fit together",
		text: "Make a small set of sounds for the game’s buttons and rewards that belong together. ",
	},
	{
		icon: MapIcon,
		title: "Music for a place",
		detail: "A loop that nobody gets tired of",
		text: "Make music that loops for this place of the game: ",
	},
];

/** With fewer than these, everything is in view anyway. */
const WORTH_SEARCHING = 6;

function SoundEntry({
	sound,
	files,
	projectId,
	onDelete,
}: {
	sound: Sound;
	files: string;
	projectId: string;
	onDelete: () => void;
}) {
	const navigate = useNavigate();
	const threads = useThreads();
	const users = (useModels()?.models ?? []).filter((model) =>
		model.cues.some((cue) => cue.sound === sound.id),
	);
	const thread = threads.find(({ id }) => id === sound.threadId);
	const isInGame = sound.variants.some(
		({ id, asset }) => id === sound.chosen && asset,
	);
	const by = [...new Set(sound.variants.map((one) => makerNames[one.by]))];
	return (
		<article
			data-slot="sound-entry"
			className="inset-ring-divider flex flex-col gap-1 rounded-[20px] bg-[#1c1b20] p-2 inset-ring"
		>
			<header className="flex min-h-10 items-center gap-3 pr-1 pl-3">
				<span className="flex min-w-0 flex-1 flex-col">
					<span className="flex min-w-0 items-center gap-2.5">
						<h2 className="truncate text-sm font-medium">{sound.title}</h2>
						{sound.ask && (
							<span className="flex shrink-0 items-center gap-1.5 text-xs">
								<PixelIcon name="needs-you" />
								Waiting for you
							</span>
						)}
						{isInGame && (
							<span className="text-muted-foreground flex shrink-0 items-center gap-1 text-xs">
								<Icon icon={CheckIcon} size={13} className="text-success" />
								In the game
							</span>
						)}
					</span>
					<span className="text-soft truncate text-xs">
						{[
							kindNames[sound.kind],
							sound.about,
							by.join(", "),
							formatWhen(sound.updatedAt),
						]
							.filter(Boolean)
							.join(" · ")}
					</span>
				</span>
				{users.map((model) => (
					<Button
						key={model.id}
						variant="ghost"
						title={`Hear it on “${model.title}”`}
						onClick={() =>
							void navigate({
								to: "/3d/$modelId",
								params: { modelId: model.id },
							})
						}
						className="max-w-44"
					>
						<Icon icon={AssetIcon} size={14} />
						<span className="truncate">{model.title}</span>
					</Button>
				))}
				<DropdownMenu modal={false}>
					<DropdownMenuTrigger
						render={<Button variant="ghost" size="icon" aria-label="More" />}
					>
						<Icon icon={MoreIcon} />
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						{thread && (
							<DropdownMenuItem
								onClick={() =>
									void navigate({
										to: "/threads/$threadId",
										params: { threadId: thread.id },
									})
								}
							>
								<Icon icon={CommentIcon} className="text-muted-foreground" />
								Open its Thread
							</DropdownMenuItem>
						)}
						<DropdownMenuItem variant="destructive" onClick={onDelete}>
							<Icon icon={DeleteIcon} />
							Delete
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</header>
			<Variants sound={sound} files={files} projectId={projectId} />
		</article>
	);
}

/** Every sound and all music of the game. */
export function SoundsPage() {
	const all = useGameSounds();
	const project = useProject();
	const prepare = usePrepareThread();
	const [kind, setKind] = React.useState<SoundKind | "all">("all");
	const [search, setSearch] = React.useState("");
	const [asked, setAsked] = React.useState<Sound>();
	// Nobody could find out anymore where it comes from.
	React.useEffect(() => stopSound, []);
	if (!all || !project) return <Loading title="Looking for the sounds" />;
	const { sounds, jobs, files } = all;
	const words = search.trim().toLowerCase();
	const shown = sounds.filter(
		(sound) =>
			(kind === "all" || sound.kind === kind) &&
			`${sound.title} ${sound.about}`.toLowerCase().includes(words),
	);
	const kinds = soundKinds.filter((one) =>
		sounds.some((sound) => sound.kind === one),
	);
	if (sounds.length === 0 && jobs.length === 0) {
		return (
			<Empty>
				<EmptyMedia icon={SoundIcon} />
				<EmptyHeader>
					<EmptyTitle>What does your game sound like?</EmptyTitle>
					<EmptyDescription>
						Agents make sound effects and music. You hear every variant, also on
						the animations of your 3D models, and choose the best one.
					</EmptyDescription>
				</EmptyHeader>
				<EmptySuggestions>
					{starts.map(({ text, ...start }) => (
						<EmptySuggestion
							key={start.title}
							{...start}
							onClick={() => void prepare({ text })}
						/>
					))}
				</EmptySuggestions>
			</Empty>
		);
	}
	return (
		<div className="min-h-0 flex-1 overflow-y-auto">
			<div className="mx-auto flex w-full max-w-230 flex-col gap-5 px-8 pt-8 pb-16">
				<header className="flex flex-wrap items-center gap-3">
					<h1 className="mr-auto text-2xl font-medium tracking-tight">
						Sounds
					</h1>
					{kinds.length > 1 && (
						<SegmentedControl
							aria-label="Which sounds"
							value={kind}
							onValueChange={(next: SoundKind | "all") => setKind(next)}
						>
							<SegmentedControlItem value="all">All</SegmentedControlItem>
							{kinds.map((one) => (
								<SegmentedControlItem key={one} value={one}>
									{one === "effect" ? "Effects" : kindNames[one]}
								</SegmentedControlItem>
							))}
						</SegmentedControl>
					)}
					{sounds.length >= WORTH_SEARCHING && (
						<Input
							aria-label="Search the sounds"
							placeholder="Search"
							value={search}
							onChange={({ target }) => setSearch(target.value)}
							className="w-44"
						/>
					)}
					<Button
						onClick={() =>
							void prepare({ text: "Make a sound for the game: " })
						}
					>
						New sound
					</Button>
				</header>
				{jobs.map((job) => (
					<p
						key={job.id}
						className="bg-card flex h-11 items-center gap-3 rounded-2xl px-4 text-sm"
					>
						<PixelIcon name="working" />
						<span className="truncate font-medium">{job.title}</span>
						<span className="text-soft truncate text-xs">{job.doing}</span>
					</p>
				))}
				{shown.map((sound) => (
					<SoundEntry
						key={sound.id}
						sound={sound}
						files={files}
						projectId={project.id}
						onDelete={() => setAsked(sound)}
					/>
				))}
				{shown.length === 0 && sounds.length > 0 && (
					<p className="text-soft py-10 text-center text-sm">
						No sound fits that.
					</p>
				)}
			</div>
			<Dialog
				open={asked !== undefined}
				onOpenChange={() => setAsked(undefined)}
				title={`Delete “${asked?.title ?? ""}”?`}
				description="All of its variants are deleted, and it’s taken off the animations. What’s on Roblox already stays there."
				className="w-110"
			>
				<DialogFooter>
					<Button variant="ghost" onClick={() => setAsked(undefined)}>
						Keep it
					</Button>
					<Button
						variant="destructive"
						onClick={() => {
							if (!asked) return;
							stopSound();
							void attempt(
								api.sound.delete.mutate({ id: project.id, sound: asked.id }),
							);
							setAsked(undefined);
						}}
					>
						Delete Sound
					</Button>
				</DialogFooter>
			</Dialog>
		</div>
	);
}
