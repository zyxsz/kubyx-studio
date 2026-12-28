import type {
	ModelComment,
	ModelKind,
	ModelSummary,
	ModelVariant,
	Shown,
} from "@kubyx-studio/api/contract";
import { soundGain, soundLead } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@kubyx-studio/ui/components/dropdown-menu";
import {
	Empty,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@kubyx-studio/ui/components/empty";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { Kbd } from "@kubyx-studio/ui/components/kbd";
import { Loading, LoadingLine } from "@kubyx-studio/ui/components/loading";
import {
	ModelTimeline,
	type TimelineHandle,
} from "@kubyx-studio/ui/components/model-timeline";
import { PixelMeter } from "@kubyx-studio/ui/components/pixel-meter";
import { PlaytestNote } from "@kubyx-studio/ui/components/playtest";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import { Tip } from "@kubyx-studio/ui/components/tip";
import {
	AssetIcon,
	BackIcon,
	BonesIcon,
	CommentIcon,
	DeleteIcon,
	EffectsIcon,
	FavoriteIcon,
	MoreIcon,
	MoveIcon,
	NotFavoriteIcon,
	ScaleIcon,
	SidePanelIcon,
	SoundIcon,
	WalkIcon,
} from "@kubyx-studio/ui/lib/icons";
import { spring, swift } from "@kubyx-studio/ui/lib/motion";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { travels } from "@kubyx-studio/viewer/pace";
import { frameAt, type Range, timeAt } from "@kubyx-studio/viewer/playback";
import type {
	ModelStage,
	Picked,
	StageLight,
	StageLook,
	StageOptions,
	StageState,
	StageView,
} from "@kubyx-studio/viewer/stage";
import { useNavigate, useParams } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { startsBetween } from "@/lib/cue-starts";
import { CueSounds, soundUrl, useGameSounds } from "@/lib/game-sounds";
import { keepStage, leaveStage, peekStage, takeStage } from "@/lib/kept-stage";
import {
	markOfAll,
	modelUrls,
	paceKey,
	pacesIn,
	stateOf,
	toBase64,
	useMakerStep,
	useModel,
	useModelComments,
	useModels,
	useReviewDraft,
} from "@/lib/models-3d";
import { useProject, useThreads } from "@/lib/overview";
import { usePanelActions } from "@/lib/panel";
import { CueLane, variantFor } from "./cue-lane";
import { FloorControl, SizeMenu, type Tuned } from "./floor-control";
import { DeleteModelDialog, MoveDialog } from "./model-groups";
import { BlenderStrip, ModelMaking, progressOf } from "./model-making";
import { ModelSide } from "./model-side";

const views: { id: StageView; name: string }[] = [
	{ id: "corner", name: "Corner" },
	{ id: "front", name: "Front" },
	{ id: "side", name: "Side" },
	{ id: "back", name: "Back" },
	{ id: "top", name: "Top" },
];

/** Which light was chosen last, for maps and for everything else. */
function useLight(kind: ModelKind) {
	const key = kind === "map" ? "map-light" : "model-light";
	const [light, setLight] = React.useState<StageLight>(() => {
		const saved = localStorage.getItem(key);
		if (saved === "blender" || saved === "game") return saved;
		return kind === "map" ? "game" : "blender";
	});
	return [
		light,
		(next: StageLight) => {
			setLight(next);
			localStorage.setItem(key, next);
		},
	] as const;
}

type Box = { x: number; y: number; width: number; height: number };
/** A comment that's being written. */
type Note = {
	at: { x: number; y: number };
	picked: Picked | null;
	/** The part of the screen the user marked. */
	box: Box | null;
	/** It's about the whole animation, not about a part of it. */
	isWhole?: boolean;
};

const isTyping = (target: EventTarget | null) =>
	target instanceof HTMLElement &&
	(target.isContentEditable || target.matches("input, textarea"));

/** Solid enough to be read in front of any sky. */
const BAR =
	"absolute top-3 z-1 flex items-center gap-1 rounded-full bg-[#17161b]/92 p-1 shadow-[0_2px_10px_rgb(0_0_0/25%)] inset-ring inset-ring-white/8 [--muted-foreground:#c9c6d0]";

function Toggle({
	icon,
	title,
	isOn,
	onChange,
}: {
	icon: IconShape;
	title: string;
	isOn: boolean;
	onChange: (isOn: boolean) => void;
}) {
	return (
		<Tip label={title} side="bottom">
			<Button
				variant="ghost"
				size="icon"
				aria-label={title}
				aria-pressed={isOn}
				onClick={() => onChange(!isOn)}
				className="aria-pressed:bg-secondary aria-pressed:text-foreground"
			>
				<Icon icon={icon} />
			</Button>
		</Tip>
	);
}

/** One 3D model: turned around, played, walked through, and talked about. */
export function ModelPage({ id }: { id: string }) {
	const { isReady, files, model } = useModel(id);
	const navigate = useNavigate();
	const back = useBack(model);
	const project = useProject();
	if (!isReady || !project) return <Loading title="Opening the 3D model" />;
	if (!model) {
		return (
			<Empty>
				<EmptyMedia icon={AssetIcon} />
				<EmptyHeader>
					<EmptyTitle>This 3D model is gone</EmptyTitle>
				</EmptyHeader>
				<Button
					variant="secondary"
					onClick={() => void navigate({ to: "/3d" })}
				>
					All 3D models
				</Button>
			</Empty>
		);
	}
	return (
		<ModelView
			model={model}
			files={files}
			projectId={project.id}
			place="page"
			onGone={back.go}
		/>
	);
}

type Place = "page" | "panel";

/** A 3D model, on its own page or beside a Thread. */
export function ModelView({
	model,
	files,
	projectId,
	place,
	asked,
	onGone,
}: {
	model: ModelSummary;
	files: string;
	projectId: string;
	place: Place;
	/** What a link or an agent wants to be seen. */
	asked?: Partial<Shown>;
	/** It was deleted. */
	onGone: () => void;
}) {
	return (
		<div className="relative flex min-h-0 min-w-0 flex-1">
			{model.variants.length === 0 ? (
				<>
					<ModelMaking
						model={model}
						files={files}
						isBeside={place === "panel"}
					/>
					{place === "page" && <PageButtons model={model} />}
					<div className={cn(BAR, "right-3")}>
						<ModelMenu
							projectId={projectId}
							model={model}
							place={place}
							onGone={onGone}
						/>
					</div>
				</>
			) : (
				<Viewer
					model={model}
					files={files}
					projectId={projectId}
					place={place}
					asked={asked}
					onGone={onGone}
				/>
			)}
		</div>
	);
}

/** The group it's in, or all models. */
function useBack(model: ModelSummary | undefined) {
	const navigate = useNavigate();
	const group = useModels()?.groups.find(({ id }) => id === model?.group);
	return {
		label: group?.title ?? "3D models",
		go: () =>
			void (group
				? navigate({ to: "/3d/group/$groupId", params: { groupId: group.id } })
				: navigate({ to: "/3d" })),
	};
}

/** The ways out of the whole page: to the list, and to the Thread with the model beside it. */
function PageButtons({
	model,
	isTight = false,
}: {
	model: ModelSummary;
	/** There's only room for icons. */
	isTight?: boolean;
}) {
	const navigate = useNavigate();
	const back = useBack(model);
	const threads = useThreads();
	const { besideOf, openModel } = usePanelActions();
	const find = (id: string | null) => threads.find((one) => one.id === id);
	// Where the user came from. Without a Thread there, the one that made the model.
	const thread = find(besideOf()) ?? find(model.threadId);
	return (
		<div className={cn(BAR, "left-3")}>
			<Button
				variant="ghost"
				onClick={back.go}
				className="max-w-44 gap-1 pr-3 pl-2"
			>
				<Icon icon={BackIcon} size={14} />
				<span className="truncate">{back.label}</span>
			</Button>
			<Button
				variant="secondary"
				aria-label="Beside the Thread"
				title={
					thread
						? `Go back to “${thread.title}”, with this model beside it`
						: "Write a new Thread, with this model beside it"
				}
				onClick={() => {
					openModel({ id: model.id }, thread?.id ?? "new");
					void (thread
						? navigate({
								to: "/threads/$threadId",
								params: { threadId: thread.id },
							})
						: navigate({ to: "/" }));
				}}
			>
				<Icon icon={SidePanelIcon} size={14} />
				{!isTight && "Beside the Thread"}
			</Button>
		</div>
	);
}

function ModelMenu({
	projectId,
	model: { id, title, threadId },
	place,
	onGone,
}: {
	projectId: string;
	model: ModelSummary;
	place: Place;
	onGone: () => void;
}) {
	const navigate = useNavigate();
	const all = useModels();
	const [isMoving, setIsMoving] = React.useState(false);
	const [isAsking, setIsAsking] = React.useState(false);
	const isFavorite = all?.favorites.includes(id) ?? false;
	const favorite = isFavorite ? "Not a favorite anymore" : "Make it a favorite";
	return (
		<>
			<Tip label={favorite} side="bottom">
				<Button
					variant="ghost"
					size="icon"
					aria-label={favorite}
					aria-pressed={isFavorite}
					onClick={() =>
						void attempt(
							api.model.favorite.mutate({
								id: projectId,
								model: id,
								isOn: !isFavorite,
							}),
						)
					}
					className="aria-pressed:text-foreground"
				>
					<Icon icon={isFavorite ? FavoriteIcon : NotFavoriteIcon} />
				</Button>
			</Tip>
			<DropdownMenu modal={false}>
				<DropdownMenuTrigger
					render={<Button variant="ghost" size="icon" aria-label="More" />}
				>
					<Icon icon={MoreIcon} />
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end">
					<DropdownMenuItem shortcut="M" onClick={() => setIsMoving(true)}>
						<Icon icon={MoveIcon} className="text-muted-foreground" />
						Move to a group
					</DropdownMenuItem>
					{threadId && place === "page" && (
						<DropdownMenuItem
							onClick={() =>
								void navigate({
									to: "/threads/$threadId",
									params: { threadId },
								})
							}
						>
							<Icon icon={CommentIcon} className="text-muted-foreground" />
							Open its Thread
						</DropdownMenuItem>
					)}
					<DropdownMenuItem
						variant="destructive"
						onClick={() => setIsAsking(true)}
					>
						<Icon icon={DeleteIcon} />
						Delete
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			{isMoving && all && (
				<MoveDialog
					projectId={projectId}
					all={all}
					what={{ type: "model", id }}
					title={title}
					onClose={() => setIsMoving(false)}
				/>
			)}
			{isAsking && (
				<DeleteModelDialog
					projectId={projectId}
					id={id}
					title={title}
					onClose={() => setIsAsking(false)}
					onGone={onGone}
				/>
			)}
		</>
	);
}

/** Something goes on with the model while the version before can still be looked at. */
function Banner({ model }: { model: ModelSummary }) {
	const { title, detail, share } = progressOf(model, useMakerStep(model));
	const isStopped = stateOf(model) === "stopped";
	return (
		<motion.div
			initial={{ opacity: 0, y: -8 }}
			animate={{ opacity: 1, y: 0 }}
			exit={{ opacity: 0, y: -8 }}
			transition={swift}
			role="status"
			className="shadow-float inset-ring-border absolute top-14 left-1/2 flex w-84 -translate-x-1/2 flex-col gap-2 rounded-2xl bg-[#1c1b20] px-4 py-3 text-xs inset-ring"
		>
			<p className="flex items-baseline gap-2">
				<span className="shrink-0 text-sm font-medium">
					{title === "Generating" ? "Working on a new version" : title}
				</span>
				{!isStopped && share !== null && (
					<span className="text-soft ml-auto tabular-nums">
						{Math.round(share * 100)} %
					</span>
				)}
			</p>
			{share !== null && (
				<PixelMeter value={share * 0.89} label={title} className="flex-none" />
			)}
			<p className="text-soft truncate">{detail}</p>
			{!isStopped && <BlenderStrip model={model} className="w-full" />}
		</motion.div>
	);
}

/** Below this, the details don't fit beside the model. */
const NARROW = 760;
const DETAILS = "model-details";

function Viewer({
	model,
	files,
	projectId,
	place,
	asked,
	onGone,
}: {
	model: ModelSummary;
	files: string;
	projectId: string;
	place: Place;
	asked?: Partial<Shown>;
	onGone: () => void;
}) {
	const { threadId: openThreadId = null } = useParams({ strict: false });
	const root = React.useRef<HTMLDivElement>(null);
	const [isNarrow, setIsNarrow] = React.useState(place === "panel");
	const [showsDetails, setShowsDetails] = React.useState(
		() => model.review !== null || localStorage.getItem(DETAILS) !== "no",
	);
	React.useLayoutEffect(() => {
		const element = root.current;
		if (!element) return;
		const watch = new ResizeObserver(() =>
			setIsNarrow(element.clientWidth < NARROW),
		);
		watch.observe(element);
		return () => watch.disconnect();
	}, []);
	/** How wide the view itself is. */
	const [room, setRoom] = React.useState(1200);
	/** Without room, the light and the look are in the menu. */
	const isFull = !isNarrow && room >= 740;
	/** Beside a Thread, keys only count while the mouse is on the model. */
	const isPointed = React.useRef(false);
	const { id, kind, variants, review, chosen } = model;
	const holder = React.useRef<HTMLDivElement>(null);
	/** It may have been open somewhere else a moment ago. */
	const [before3d] = React.useState(() => peekStage(id)?.view ?? null);
	const [owner] = React.useState(() => Symbol(id));
	const frame = React.useRef<HTMLDivElement>(null);
	const timeline = React.useRef<TimelineHandle>(null);
	const pins = React.useRef(new Map<string, HTMLElement>());
	const [stage, setStage] = React.useState<ModelStage>();
	const [variantId, setVariantId] = React.useState(
		before3d?.variant ?? review?.variant ?? chosen ?? variants[0]?.id ?? "",
	);
	const variant = (variants.find((one) => one.id === variantId) ??
		variants[0]) as ModelVariant;
	const [loading, setLoading] = React.useState<number | null>(0);
	const [problem, setProblem] = React.useState<string>();
	const [look, setLook] = React.useState<StageLook>("real");
	const [light, setLight] = useLight(kind);
	const [hasBones, setHasBones] = React.useState(false);
	const [hasEffects, setHasEffects] = React.useState(false);
	const [showsBones, setShowsBones] = React.useState(false);
	const [showsEffects, setShowsEffects] = React.useState(true);
	const [showsPlayer, setShowsPlayer] = React.useState(false);
	const [isPlaying, setIsPlaying] = React.useState(before3d?.isPlaying ?? true);
	const [speed, setSpeed] = React.useState(before3d?.speed ?? 1);
	const [playing, setPlaying] = React.useState("");
	const [showsFloor, setShowsFloor] = React.useState(true);
	/** How fast the feet of each clip go, and what the user set instead. */
	const [feet, setFeet] = React.useState<Record<string, number | null>>({});
	const [sizeTitle, setSizeTitle] = React.useState<string | null>(
		before3d?.size ?? null,
	);
	const { sizes } = model;
	const size =
		sizes.find(({ title }) => title === sizeTitle) ?? sizes[0] ?? null;
	const scale = size?.scale ?? 1;
	const [tunings, setTunings] = React.useState<Record<string, Tuned>>({});
	const [lock, setLock] = React.useState<string[]>(
		before3d?.lock ?? review?.clips ?? [],
	);
	const [range, setRange] = React.useState<Range | null>(null);
	const [walk, setWalk] = React.useState<"off" | "on" | "paused">("off");
	/** What the next click or box is for: a part to comment on, or a photo of the view. */
	const [marking, setMarking] = React.useState<"part" | "photo" | null>(null);
	const isMarking = marking !== null;
	const [box, setBox] = React.useState<Box | null>(null);
	const [note, setNote] = React.useState<Note | null>(null);
	const [shownComment, setShownComment] = React.useState<string | null>(null);
	const comments = useModelComments(projectId, id);
	const { draft, change, clear } = useReviewDraft(id, review);
	const { clips } = variant;
	const urls = modelUrls(files, id);
	const url = urls.variant(variant);
	const open = comments.filter(
		(comment) => !comment.isDone && comment.variant === variant.id,
	);

	// Its sounds
	const gameSounds = useGameSounds();
	const [isHeard, setIsHeard] = React.useState(false);
	const [tried, setTried] = React.useState<Record<string, string>>({});
	/** Where the user dragged one to, until the server says the same. */
	const [moved, setMoved] = React.useState<Record<string, number>>({});
	const { cues: savedCues } = model;
	// biome-ignore lint/correctness/useExhaustiveDependencies: whatever comes from the server counts.
	React.useEffect(() => setMoved({}), [savedCues]);
	const cues = savedCues.map((cue) => ({
		...cue,
		at: moved[cue.id] ?? cue.at,
	}));
	const [player] = React.useState(() => new CueSounds());
	const heardCues = cues.flatMap((cue) => {
		const sound = gameSounds?.sounds.find(({ id }) => id === cue.sound);
		const variant = sound && variantFor(sound, tried);
		if (!gameSounds || !sound || !variant) return [];
		return {
			id: cue.id,
			clip: cue.clip,
			at: cue.at,
			lead: soundLead(cue, variant, sound.kind),
			url: soundUrl(gameSounds.files, sound.id, variant),
			how: {
				gain: cue.volume * soundGain(variant, sound.kind),
				rate: cue.rate,
				loops: variant.loops,
			},
		};
	});
	const urlsOfSounds = heardCues.map(({ url }) => url).join("\n");
	React.useEffect(() => {
		if (isHeard && urlsOfSounds) player.prepare(urlsOfSounds.split("\n"));
	}, [player, isHeard, urlsOfSounds]);
	React.useEffect(() => () => player.stop(), [player]);
	/** Where the last picture was that sounds were started for. */
	const heardAt = React.useRef<{ clip: string; time: number } | null>(null);
	const hear = ({ clip, time, isPlaying: isMoving, isWalking }: StageState) => {
		const before = heardAt.current;
		const isOn = isHeard && isMoving && !isWalking;
		const isAnew = !before || before.clip !== clip || time < before.time;
		heardAt.current = isOn ? { clip, time } : null;
		if ((!isOn && before) || (isAnew && before?.clip !== clip)) player.stop();
		if (!isOn) return;
		const pace = speed * (tunedFor(clip)?.rate ?? 1);
		const own = heardCues.filter((cue) => cue.clip === clip);
		for (const start of startsBetween(
			own,
			isAnew ? null : before.time,
			time,
			pace,
		)) {
			const cue = own.find(({ id }) => id === start.id);
			if (cue) player.start(cue.url, start, cue.how);
		}
	};
	const hearing = React.useRef(hear);
	hearing.current = hear;

	const latest = React.useRef({ clips, open, showsPlayer });
	latest.current = { clips, open, showsPlayer };
	const clipOf = (name: string) =>
		latest.current.clips.find((clip) => clip.name === name);

	// The stage, once
	const { decoder } = urls;
	React.useEffect(() => {
		const box = holder.current;
		const around = frame.current;
		if (!box || !around) return;
		let made: ModelStage | undefined;
		let isGone = false;
		let watch: ResizeObserver | undefined;
		void import("@kubyx-studio/viewer/stage").then(
			({ ModelStage }) => {
				if (isGone) return;
				const place = () => {
					const now = (made as ModelStage).state;
					const { clip, time, isWalking } = now;
					hearing.current(now);
					const found = latest.current.clips.find(({ name }) => name === clip);
					if (found) timeline.current?.show(clip, time, frameAt(time, found));
					setPlaying(clip);
					// Pins follow their point, without React.
					for (const comment of latest.current.open) {
						const pin = pins.current.get(comment.id);
						if (!pin) continue;
						const at = comment.point && made?.project(comment.point);
						const isThere =
							at && !isWalking && (!comment.clip || comment.clip === clip);
						pin.style.opacity = isThere ? "1" : "0";
						pin.style.pointerEvents = isThere ? "" : "none";
						if (at) pin.style.transform = `translate(${at.x}px, ${at.y}px)`;
					}
				};
				try {
					let kept = takeStage(id, owner);
					if (!kept) {
						const canvas = document.createElement("canvas");
						canvas.className = "absolute inset-0 size-full outline-none";
						const options: StageOptions = { decoder };
						kept = {
							stage: new ModelStage(canvas, options),
							canvas,
							options,
							url: null,
							view: null,
							owner,
						};
						keepStage(id, kept);
					}
					kept.options.onFrame = place;
					kept.options.onRelease = () => setWalk("paused");
					box.append(kept.canvas);
					made = kept.stage;
				} catch {
					setProblem("This PC couldn’t start a 3D view.");
					return;
				}
				watch = new ResizeObserver(() => {
					setRoom(around.clientWidth);
					made?.resize(
						around.clientWidth,
						around.clientHeight,
						Math.min(2, window.devicePixelRatio),
					);
				});
				watch.observe(around);
				setStage(made);
			},
			() => setProblem("The 3D view couldn’t be loaded."),
		);
		return () => {
			isGone = true;
			watch?.disconnect();
			leaveStage(id, owner);
			setStage(undefined);
		};
	}, [decoder, id, owner]);
	React.useEffect(() => {
		const kept = peekStage(id);
		if (!stage || kept?.stage !== stage) return;
		kept.view = {
			variant: variant.id,
			lock,
			speed,
			isPlaying,
			size: sizeTitle,
		};
	}, [stage, id, variant.id, lock, speed, isPlaying, sizeTitle]);

	// The model in it. The camera stays when only the variant changes.
	const before = React.useRef<string>(null);
	const isFresh = React.useRef(Date.now() - variant.madeAt < 15_000);
	React.useEffect(() => {
		if (!stage) return;
		let isCurrent = true;
		const kept = peekStage(id);
		const isThere = kept?.stage === stage && kept.url === url;
		if (!isThere) setLoading(0);
		setProblem(undefined);
		(isThere
			? Promise.resolve(true)
			: stage.load(url, {
					kind,
					clips: latest.current.clips,
					keepsView: before.current !== null,
					reveals: isFresh.current && before.current === null,
					onProgress: (share) => isCurrent && setLoading(share),
				})
		).then(
			(isShown) => {
				if (!isShown || !isCurrent) return;
				before.current = url;
				if (kept?.stage === stage) kept.url = url;
				setLoading(null);
				setHasBones(stage.hasBones);
				setHasEffects(stage.hasEffects);
				stage.setEffects(true);
				setFeet(
					Object.fromEntries(
						latest.current.clips
							.filter(({ name, speed }) => speed || travels(name))
							.map(({ name }) => [name, stage.paceOf(name)]),
					),
				);
			},
			() => {
				if (!isCurrent) return;
				setLoading(null);
				setProblem("This model’s file can’t be opened.");
			},
		);
		return () => {
			isCurrent = false;
		};
	}, [stage, url, kind, id]);

	const isLoaded = loading === null;
	React.useEffect(() => stage?.setLook(look), [stage, look]);
	const game = useModels()?.light ?? null;
	const gameKey = JSON.stringify(game);
	// biome-ignore lint/correctness/useExhaustiveDependencies: it's a new object each time, with the same numbers in it.
	React.useEffect(() => stage?.setLight(light, game), [stage, light, gameKey]);
	React.useEffect(() => {
		if (isLoaded) stage?.setBones(showsBones);
	}, [stage, showsBones, isLoaded]);
	React.useEffect(() => {
		if (isLoaded) stage?.setEffects(showsEffects);
	}, [stage, showsEffects, isLoaded]);
	React.useEffect(() => {
		if (!isLoaded) return;
		stage?.setPlayer(showsPlayer);
		if (showsPlayer) stage?.goTo("corner");
	}, [stage, showsPlayer, isLoaded]);
	React.useEffect(
		() => stage?.play(isPlaying && !note),
		[stage, isPlaying, note],
	);
	React.useEffect(() => stage?.setSpeed(speed), [stage, speed]);
	React.useEffect(() => stage?.setLock(lock, range), [stage, lock, range]);
	React.useEffect(() => {
		if (!isLoaded) return;
		stage?.setScale(scale);
		if (latest.current.showsPlayer) stage?.goTo("corner");
	}, [stage, scale, isLoaded]);
	const changeSize = (next: string) => {
		setSizeTitle(next);
		// Only something beside it says how large it is.
		setShowsPlayer(true);
	};
	/** How fast the floor and the animation go. Nothing for one that stays in place. */
	const tunedFor = (name: string): Tuned | undefined => {
		const clip = clipOf(name);
		const paces = pacesIn(clip?.paces ?? [], size?.title ?? null);
		if (!clip || (!(name in feet) && paces.length === 0)) return undefined;
		const own = tunings[name];
		// The agent may have renamed or changed a pace meanwhile.
		const offered = own?.title
			? paces.find(({ title }) => title === own.title)
			: own;
		return (
			offered ??
			paces[0] ?? {
				title: null,
				speed: (clip.speed ?? feet[name] ?? 0) * scale,
				rate: 1,
			}
		);
	};
	const tuned = tunedFor(playing);
	const hasFloor =
		kind !== "map" &&
		(sizes.length > 1 || clips.some(({ name }) => tunedFor(name)));
	const paces = pacesIn(clipOf(playing)?.paces ?? [], size?.title ?? null);
	const footSpeed = feet[playing];
	const sizeMenu = size && sizes.length > 1 && (
		<SizeMenu
			sizes={sizes}
			size={size}
			height={variant.facts.size?.[2] ?? null}
			markOf={(title) =>
				markOfAll(
					clips
						.filter(({ name }) => review?.clips.includes(name))
						.flatMap(({ name, paces }) =>
							paces
								.filter((pace) => pace.size === title)
								.map((pace) => draft.clips[paceKey(name, pace)]),
						),
				)
			}
			onChoose={changeSize}
		/>
	);
	const floor = tuned ? (
		<FloorControl
			key={playing}
			size={sizeMenu || undefined}
			isNarrow={isNarrow}
			isOn={showsFloor}
			paces={paces}
			tuned={tuned}
			feet={footSpeed ? footSpeed * scale : null}
			markOf={(title) => {
				const pace = paces.find((one) => one.title === title);
				return pace && draft.clips[paceKey(playing, pace)];
			}}
			onToggle={setShowsFloor}
			onTune={(next) => setTunings((all) => ({ ...all, [playing]: next }))}
		/>
	) : (
		sizeMenu && (
			<div className="inset-ring-border flex h-8 items-center rounded-2xl bg-[#1c1b20] px-1 text-xs inset-ring">
				{sizeMenu}
			</div>
		)
	);
	const pace = tuned?.speed;
	const rate = tuned?.rate ?? 1;
	React.useEffect(
		() => stage?.setRates({ [playing]: rate }),
		[stage, playing, rate],
	);
	React.useEffect(
		() =>
			stage?.setPaces(
				showsFloor && pace && kind !== "map" ? { [playing]: pace } : {},
			),
		[stage, showsFloor, playing, pace, kind],
	);

	// A review sets the timeline to what it's about. After that, it's the user's.
	const reviewId = review?.id;
	// biome-ignore lint/correctness/useExhaustiveDependencies: only when another review begins.
	React.useEffect(() => {
		if (!review) return;
		setShowsDetails(true);
		if (review.variant) setVariantId(review.variant);
		setLock(review.clips);
		const { focus } = review;
		const clip = focus && clips.find(({ name }) => name === focus.clip);
		if (focus && clip) {
			setLock([focus.clip]);
			setRange({
				clip: focus.clip,
				from: Math.max(0, timeAt(focus.from, clip)),
				to: Math.min(clip.seconds, timeAt(focus.to, clip)),
			});
		}
	}, [reviewId]);

	// A link sets it to what it's about. Coming back from somewhere else isn't asking again.
	const answered = React.useRef<Partial<Shown>>(undefined);
	React.useEffect(() => {
		if (!asked || !stage || !isLoaded || answered.current === asked) return;
		const wanted = variants.find((one) => one.id === asked.variant);
		if (wanted && wanted.id !== variant.id) {
			// Its file has to be there first.
			setVariantId(wanted.id);
			return;
		}
		answered.current = asked;
		if (sizes.some(({ title }) => title === asked.size)) {
			setSizeTitle(asked.size ?? null);
		}
		const clip = clips.find(({ name }) => name === asked.animation);
		if (clip) {
			setLock([clip.name]);
			setRange(null);
			// Whoever wants to see one that has sounds wants to hear them too.
			setIsHeard(true);
			if (asked.frame === undefined) setIsPlaying(true);
			else {
				setIsPlaying(false);
				stage.seek(
					clip.name,
					Math.min(clip.seconds, Math.max(0, timeAt(asked.frame, clip))),
				);
			}
		}
		if (asked.view) stage.goTo(asked.view);
	}, [asked, stage, isLoaded, variants, variant.id, clips, sizes]);

	const changeLock = (next: string[]) => {
		setLock(next);
		setRange(null);
	};
	const seek = (clip: string, time: number) => {
		setIsPlaying(false);
		stage?.seek(clip, time);
	};

	const startNote = (at: { x: number; y: number }, box: Box | null) => {
		if (!stage) return;
		if (walk === "on") {
			stage.pauseWalk();
			setWalk("paused");
		}
		const middle = box
			? { x: box.x + box.width / 2, y: box.y + box.height / 2 }
			: at;
		setNote({ at, box, picked: stage.pick(middle.x, middle.y) });
		setMarking(null);
		setBox(null);
	};
	const wholeView = (): Box => ({
		x: 0,
		y: 0,
		width: frame.current?.clientWidth ?? 0,
		height: frame.current?.clientHeight ?? 0,
	});
	/** Everything stands still, and the user chooses how much of the view belongs to the picture. */
	const takePhoto = () => {
		if (!stage || !isLoaded) return;
		if (walk === "on") {
			stage.pauseWalk();
			setWalk("paused");
		}
		setMarking((now) => (now === "photo" ? null : "photo"));
		setBox(null);
	};
	/** The user wants something changed about an animation. It stops there, and waits for the words. */
	const writeAbout = (name: string, paceTitle?: string) => {
		if (!stage) return;
		const pace = pacesIn(clipOf(name)?.paces ?? [], size?.title ?? null).find(
			({ title }) => title === paceTitle,
		);
		if (pace) setTunings((all) => ({ ...all, [name]: pace }));
		if (stage.state.clip !== name) {
			changeLock([name]);
			stage.seek(name, 0);
		}
		setIsPlaying(false);
		setMarking(null);
		setNote({
			at: {
				x: (frame.current?.clientWidth ?? 400) / 2 - 144,
				y: (frame.current?.clientHeight ?? 300) - 170,
			},
			box: null,
			picked: null,
			isWhole: true,
		});
	};
	const saveNote = async (text: string) => {
		if (!stage || !note) return;
		const { clip, time } = stage.state;
		const found = clipOf(clip);
		const picture = await stage.picture(
			note.isWhole ? {} : (note.box ?? { mark: note.at }),
		);
		const saved = await attempt(
			api.model.comment.mutate({
				id: projectId,
				model: id,
				text,
				variant: variant.id,
				clip: found?.name ?? null,
				frame: found ? frameAt(time, found) : null,
				pace: found ? (tunedFor(found.name) ?? null) : null,
				size: size?.title ?? null,
				point: note.picked?.point ?? null,
				part: note.picked?.part ?? null,
				bone: note.picked?.bone ?? null,
				camera: stage.camera,
				picture: await toBase64(picture),
			}),
		);
		if (!saved) return;
		setNote(null);
		// Whoever writes something about an animation wants it changed.
		if (found && review?.clips.includes(found.name)) {
			const title = tunedFor(found.name)?.title;
			// It's about the pace that was on, and maybe not about the others.
			const pace = pacesIn(found.paces, size?.title ?? null).find(
				(one) => one.title === title,
			);
			const key = pace ? paceKey(found.name, pace) : found.name;
			change({ clips: { ...draft.clips, [key]: "changes" } });
		} else if (review && review.clips.length === 0) {
			change({ verdict: "changes" });
		}
	};

	const goToComment = (comment: ModelComment) => {
		setShownComment(comment.id);
		if (comment.variant !== variant.id) setVariantId(comment.variant);
		if (comment.size) setSizeTitle(comment.size);
		stage?.goTo(comment.camera);
		const clip = comment.clip && clipOf(comment.clip);
		if (clip) {
			if (lock.length > 0 && !lock.includes(clip.name)) changeLock([]);
			const { pace } = comment;
			if (pace) setTunings((all) => ({ ...all, [clip.name]: pace }));
			seek(clip.name, timeAt(comment.frame ?? clip.start, clip));
		}
	};

	const leaveWalk = () => {
		stage?.endWalk();
		setWalk("off");
	};
	const startWalk = () => {
		setNote(null);
		setMarking(null);
		setWalk("on");
		stage?.startWalk();
	};

	const keys = React.useRef<(event: KeyboardEvent) => void>(() => {});
	keys.current = (event) => {
		const { key, code, ctrlKey, altKey, metaKey, repeat } = event;
		if (ctrlKey || altKey || metaKey || isTyping(event.target)) return;
		if (
			place === "panel" &&
			walk === "off" &&
			!isPointed.current &&
			!root.current?.contains(document.activeElement)
		) {
			return;
		}
		const middle = {
			x: (frame.current?.clientWidth ?? 0) / 2,
			y: (frame.current?.clientHeight ?? 0) / 2,
		};
		if (key === "F2") {
			event.preventDefault();
			// While walking, there's no mouse to click with.
			if (walk === "on") startNote(middle, null);
			else if (!note) setMarking((now) => (now === "part" ? null : "part"));
			return;
		}
		if (key === "F3") {
			event.preventDefault();
			if (!note && !repeat) takePhoto();
			return;
		}
		if (key === "Enter" && marking === "photo") {
			event.preventDefault();
			startNote(middle, wholeView());
			return;
		}
		if (walk === "on") return;
		if (key === "Escape") {
			if (note) setNote(null);
			else if (isMarking) setMarking(null);
			else if (walk === "paused") leaveWalk();
			else if (lock.length > 0) changeLock([]);
			else return;
			event.preventDefault();
			return;
		}
		if (clips.length === 0 || !stage) return;
		if (code === "Space" && !repeat) {
			event.preventDefault();
			if (!isPlaying) setIsHeard(true);
			setIsPlaying(!isPlaying);
		} else if (key === "ArrowLeft" || key === "ArrowRight") {
			event.preventDefault();
			const { clip, time } = stage.state;
			const found = clipOf(clip);
			if (!found) return;
			const next = time + (key === "ArrowLeft" ? -1 : 1) / found.fps;
			seek(clip, Math.min(found.seconds, Math.max(0, next)));
		}
	};
	React.useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => keys.current(event);
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, []);

	const placeOf = ({ clientX, clientY }: React.PointerEvent) => {
		const { left, top } = (
			frame.current as HTMLDivElement
		).getBoundingClientRect();
		return { x: clientX - left, y: clientY - top };
	};
	const from = React.useRef<{ x: number; y: number }>(null);
	const boxTo = (event: React.PointerEvent): Box | null => {
		if (!from.current) return null;
		const { x, y } = placeOf(event);
		return {
			x: Math.min(x, from.current.x),
			y: Math.min(y, from.current.y),
			width: Math.abs(x - from.current.x),
			height: Math.abs(y - from.current.y),
		};
	};

	const state = stateOf(model);
	const isWalking = walk !== "off";
	const markOf = (name: string) =>
		draft.clips[name] ??
		(clipOf(name)?.isApproved ? ("good" as const) : undefined);
	return (
		<div
			ref={root}
			onPointerEnter={() => {
				isPointed.current = true;
			}}
			onPointerLeave={() => {
				isPointed.current = false;
			}}
			className={cn("flex min-h-0 min-w-0 flex-1", isNarrow && "flex-col")}
		>
			<div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
				<div ref={frame} className="relative min-h-0 flex-1 overflow-hidden">
					<div
						ref={holder}
						role="img"
						aria-label={`${model.title}, ${variant.title}`}
						className={cn(
							"absolute inset-0",
							!isWalking && "cursor-grab active:cursor-grabbing",
						)}
					/>
					{isMarking && (
						<div
							className="absolute inset-0 cursor-crosshair touch-none"
							onPointerDown={(event) => {
								if (event.button !== 0) return;
								event.currentTarget.setPointerCapture(event.pointerId);
								from.current = placeOf(event);
							}}
							onPointerMove={(event) => setBox(boxTo(event))}
							onPointerUp={(event) => {
								const drawn = boxTo(event);
								const at = placeOf(event);
								from.current = null;
								const isBox = drawn && drawn.width > 12 && drawn.height > 12;
								// Without a box, a photo has all of it.
								startNote(
									at,
									isBox ? drawn : marking === "photo" ? wholeView() : null,
								);
							}}
						>
							{box && (
								<span
									className="absolute rounded-md bg-white/6 inset-ring-2 inset-ring-white/80"
									style={{
										left: box.x,
										top: box.y,
										width: box.width,
										height: box.height,
									}}
								/>
							)}
						</div>
					)}
					{open.map((comment, index) =>
						comment.point ? (
							<button
								key={comment.id}
								type="button"
								title={comment.text}
								ref={(element) => {
									if (element) pins.current.set(comment.id, element);
									stage?.redraw();
									return () => {
										pins.current.delete(comment.id);
									};
								}}
								onClick={() => goToComment(comment)}
								className="absolute top-0 left-0 -mt-2.5 -ml-2.5 grid size-5 cursor-pointer place-items-center rounded-full opacity-0 transition-opacity duration-150"
							>
								<span
									className={cn(
										"bg-foreground text-2xs text-background grid size-5 place-items-center rounded-full font-medium tabular-nums shadow-[0_0_0_2px_rgb(21_20_24/70%)]",
										shownComment === comment.id && "bg-warning",
									)}
								>
									{index + 1}
								</span>
							</button>
						) : null,
					)}
					{note?.box && (
						<span
							className="pointer-events-none absolute rounded-md inset-ring-2 inset-ring-white/80"
							style={{
								left: note.box.x,
								top: note.box.y,
								width: note.box.width,
								height: note.box.height,
							}}
						/>
					)}
					{note && !note.box && !note.isWhole && (
						<span
							className="pointer-events-none absolute -mt-2.5 -ml-2.5 size-5 rounded-full inset-ring-2 inset-ring-white"
							style={{ left: note.at.x, top: note.at.y }}
						/>
					)}
					{note && (
						<PlaytestNote
							placeholder={
								note.isWhole
									? `What should change about “${clipOf(playing)?.title ?? model.title}”?`
									: "What should change?"
							}
							canBeEmpty={note.box !== null}
							onSave={saveNote}
							onCancel={() => setNote(null)}
							className="shadow-float absolute h-32 w-72"
							style={{
								left: Math.min(
									note.at.x + 16,
									Math.max(8, (frame.current?.clientWidth ?? 400) - 300),
								),
								top: Math.min(
									note.at.y + 16,
									Math.max(8, (frame.current?.clientHeight ?? 300) - 140),
								),
							}}
						/>
					)}
					{!isWalking && (
						<>
							{place === "page" && (
								<PageButtons model={model} isTight={room < 900} />
							)}
							<div className={cn(BAR, "right-3")}>
								{hasEffects && (
									<Toggle
										icon={EffectsIcon}
										title={
											showsEffects ? "Hide the effects" : "Show the effects"
										}
										isOn={showsEffects}
										onChange={setShowsEffects}
									/>
								)}
								{hasBones && (
									<Toggle
										icon={BonesIcon}
										title={showsBones ? "Hide the bones" : "Show the bones"}
										isOn={showsBones}
										onChange={setShowsBones}
									/>
								)}
								{kind !== "map" && (
									<Toggle
										icon={ScaleIcon}
										title="A player beside it, for the scale"
										isOn={showsPlayer}
										onChange={setShowsPlayer}
									/>
								)}
								{isFull && (
									<>
										<SegmentedControl
											value={light}
											onValueChange={setLight}
											aria-label="Light"
											className="ml-1"
										>
											<SegmentedControlItem
												value="blender"
												title="Soft, even light"
											>
												Studio
											</SegmentedControlItem>
											<SegmentedControlItem
												value="game"
												title={
													game
														? "The sun, sky and haze from your game’s own Lighting"
														: "The sun and sky of a new Roblox place"
												}
											>
												In game
											</SegmentedControlItem>
										</SegmentedControl>
										<SegmentedControl
											value={look}
											onValueChange={setLook}
											aria-label="Look"
											className="mx-1"
										>
											<SegmentedControlItem value="real">
												Real
											</SegmentedControlItem>
											<SegmentedControlItem value="plain">
												Shape
											</SegmentedControlItem>
											<SegmentedControlItem value="lines">
												Mesh
											</SegmentedControlItem>
										</SegmentedControl>
									</>
								)}
								<DropdownMenu modal={false}>
									<DropdownMenuTrigger render={<Button variant="ghost" />}>
										View
									</DropdownMenuTrigger>
									<DropdownMenuContent align="end">
										{!isFull && (
											<>
												<DropdownMenuGroup>
													<DropdownMenuLabel>Light</DropdownMenuLabel>
													<DropdownMenuRadioGroup
														value={light}
														onValueChange={setLight}
													>
														<DropdownMenuRadioItem value="blender">
															Studio light
														</DropdownMenuRadioItem>
														<DropdownMenuRadioItem value="game">
															In game
														</DropdownMenuRadioItem>
													</DropdownMenuRadioGroup>
												</DropdownMenuGroup>
												<DropdownMenuSeparator />
												<DropdownMenuGroup>
													<DropdownMenuLabel>Look</DropdownMenuLabel>
													<DropdownMenuRadioGroup
														value={look}
														onValueChange={setLook}
													>
														<DropdownMenuRadioItem value="real">
															Real
														</DropdownMenuRadioItem>
														<DropdownMenuRadioItem value="plain">
															Shape
														</DropdownMenuRadioItem>
														<DropdownMenuRadioItem value="lines">
															Mesh
														</DropdownMenuRadioItem>
													</DropdownMenuRadioGroup>
												</DropdownMenuGroup>
												<DropdownMenuSeparator />
											</>
										)}
										{views.map(({ id, name }) => (
											<DropdownMenuItem
												key={id}
												onClick={() => stage?.goTo(id)}
											>
												{name}
											</DropdownMenuItem>
										))}
									</DropdownMenuContent>
								</DropdownMenu>
								<ModelMenu
									projectId={projectId}
									model={model}
									place={place}
									onGone={onGone}
								/>
							</div>
						</>
					)}
					<AnimatePresence>
						{(state === "exporting" ||
							state === "working" ||
							state === "stopped") && <Banner key="banner" model={model} />}
						{loading !== null && (
							<motion.div
								key="loading"
								initial={{ opacity: 0 }}
								animate={{ opacity: 1 }}
								exit={{ opacity: 0 }}
								transition={{ ...swift, delay: 0.15 }}
								className="pointer-events-none absolute inset-0 grid place-items-center"
							>
								<LoadingLine>
									Loading{loading > 0 && ` ${Math.round(loading * 100)} %`}
								</LoadingLine>
							</motion.div>
						)}
						{problem && (
							<motion.p
								key="problem"
								initial={{ opacity: 0 }}
								animate={{ opacity: 1 }}
								className="text-muted-foreground absolute inset-0 grid place-items-center text-sm"
							>
								{problem}
							</motion.p>
						)}
						{marking === "part" && !box && (
							<Hint key="marking">Click a part, or drag a box around it</Hint>
						)}
						{marking === "photo" && !box && (
							<Hint key="photo">
								Drag a box for a part of it <Kbd>Enter</Kbd> all of it{" "}
								<Kbd>Esc</Kbd> cancel
							</Hint>
						)}
						{walk === "on" && (
							<Hint key="walking" isQuiet>
								<Kbd>W</Kbd>
								<Kbd>A</Kbd>
								<Kbd>S</Kbd>
								<Kbd>D</Kbd> walk <Kbd>Space</Kbd> jump <Kbd>Shift</Kbd> faster{" "}
								<Kbd>F2</Kbd> comment <Kbd>F3</Kbd> photo and comment{" "}
								<Kbd>Esc</Kbd> mouse
							</Hint>
						)}
					</AnimatePresence>
					{walk === "on" && (
						<span className="pointer-events-none absolute top-1/2 left-1/2 size-1.5 -translate-1/2 rounded-full bg-white/80 shadow-[0_0_0_1px_rgb(0_0_0/40%)]" />
					)}
					{walk === "paused" && !note && !isMarking && (
						<div className="absolute inset-0 grid place-items-center bg-black/35">
							<motion.div
								initial={{ opacity: 0, scale: 0.97 }}
								animate={{ opacity: 1, scale: 1 }}
								transition={spring}
								className="shadow-dialog inset-ring-border bg-dialog flex items-center gap-2 rounded-full p-2 inset-ring"
							>
								<Button variant="ghost" onClick={leaveWalk}>
									Stop walking
								</Button>
								<Button
									variant="secondary"
									onClick={() => {
										const { clientWidth = 0, clientHeight = 0 } =
											frame.current ?? {};
										startNote(
											{ x: clientWidth / 2, y: clientHeight / 2 },
											null,
										);
									}}
								>
									Comment
								</Button>
								<Button variant="secondary" onClick={takePhoto}>
									Photo
								</Button>
								<Button onClick={startWalk}>Go on</Button>
							</motion.div>
						</div>
					)}
					{!isWalking && !isNarrow && hasFloor && floor && (
						<div className="pointer-events-none absolute right-3 bottom-3 left-3 flex *:pointer-events-auto">
							{floor}
						</div>
					)}
					{!isWalking && clips.length === 0 && (
						<div className="absolute inset-x-0 bottom-5 flex justify-center gap-2">
							<CommentButton
								isOn={marking === "part"}
								onChange={(isOn) => setMarking(isOn ? "part" : null)}
							/>
							{kind === "map" && (
								<Button size="lg" disabled={!isLoaded} onClick={startWalk}>
									<Icon icon={WalkIcon} />
									Walk around
								</Button>
							)}
						</div>
					)}
				</div>
				{!isWalking && isNarrow && hasFloor && (
					// Its room stays while another animation plays, so the model doesn't jump.
					<div className="mx-3 my-2 flex h-8 shrink-0 items-center">
						{floor}
					</div>
				)}
				{clips.length > 0 && !isWalking && (
					<ModelTimeline
						ref={timeline}
						className="mx-3 mb-3"
						clips={clips.map((clip) => ({
							...clip,
							mark: markOf(clip.name),
							comments: open
								.filter((comment) => comment.clip === clip.name)
								.map(({ id, frame }) => ({
									id,
									time: Math.max(0, timeAt(frame ?? clip.start, clip)),
								})),
						}))}
						lock={lock}
						range={range}
						isPlaying={isPlaying && !note}
						speed={speed}
						isNarrow={isNarrow}
						onPlay={(isOn) => {
							setIsPlaying(isOn);
							if (isOn) setIsHeard(true);
						}}
						onSeek={(clip, time) => stage?.seek(clip, time)}
						onLock={changeLock}
						onSpeed={setSpeed}
						below={
							gameSounds && cues.length > 0
								? (name) => {
										const clip = clipOf(name);
										const own = cues.filter((cue) => cue.clip === name);
										return (
											clip &&
											own.length > 0 && (
												<CueLane
													cues={own}
													sounds={gameSounds.sounds}
													clip={clip}
													projectId={projectId}
													modelId={id}
													tried={tried}
													onTry={(sound, variant) => {
														setTried((all) => ({ ...all, [sound]: variant }));
														setIsHeard(true);
													}}
													onMove={(cue, at) =>
														setMoved((all) => ({ ...all, [cue]: at }))
													}
												/>
											)
										);
									}
								: undefined
						}
					>
						{cues.length > 0 && (
							<Button
								variant="ghost"
								aria-pressed={isHeard}
								title={isHeard ? "Turn its sounds off" : "Hear its sounds"}
								onClick={() => setIsHeard(!isHeard)}
								className="aria-pressed:bg-secondary aria-pressed:text-foreground"
							>
								<Icon icon={SoundIcon} size={14} />
								{!isNarrow && (isHeard ? "Sound on" : "Sound off")}
							</Button>
						)}
						<CommentButton
							isOn={marking === "part"}
							onChange={(isOn) => setMarking(isOn ? "part" : null)}
						/>
						{kind === "map" && (
							<Button disabled={!isLoaded} onClick={startWalk}>
								<Icon icon={WalkIcon} size={14} />
								Walk around
							</Button>
						)}
					</ModelTimeline>
				)}
			</div>
			<ModelSide
				model={model}
				files={files}
				projectId={projectId}
				variant={variant}
				comments={comments}
				shownComment={shownComment}
				draft={draft}
				lock={lock}
				onDraft={change}
				onSent={clear}
				onVariant={setVariantId}
				onComment={goToComment}
				onWrite={writeAbout}
				shownPace={tuned?.title ?? null}
				size={size}
				onSize={changeSize}
				onClip={(name, pace) => {
					const found = pacesIn(
						clipOf(name)?.paces ?? [],
						size?.title ?? null,
					).find(({ title }) => title === pace);
					if (found) setTunings((all) => ({ ...all, [name]: found }));
					changeLock([name]);
					stage?.seek(name, 0);
					setIsPlaying(true);
				}}
				isNarrow={isNarrow}
				isBeside={place === "panel"}
				openThreadId={place === "panel" ? openThreadId : null}
				isOpen={showsDetails}
				onOpenChange={(isOpen) => {
					setShowsDetails(isOpen);
					localStorage.setItem(DETAILS, isOpen ? "yes" : "no");
				}}
			/>
		</div>
	);
}

function CommentButton({
	isOn,
	onChange,
}: {
	isOn: boolean;
	onChange: (isOn: boolean) => void;
}) {
	return (
		<Button
			variant="secondary"
			title="Comment on a part (F2)"
			aria-pressed={isOn}
			onClick={() => onChange(!isOn)}
			className="aria-pressed:bg-foreground aria-pressed:text-background"
		>
			<Icon icon={CommentIcon} size={14} />
			Comment
		</Button>
	);
}

function Hint({
	isQuiet = false,
	children,
}: {
	isQuiet?: boolean;
	children: React.ReactNode;
}) {
	return (
		<motion.p
			initial={{ opacity: 0, y: 6 }}
			animate={{ opacity: isQuiet ? 0.75 : 1, y: 0 }}
			exit={{ opacity: 0, y: 6 }}
			transition={swift}
			className="shadow-float pointer-events-none absolute bottom-5 left-1/2 flex h-9 -translate-x-1/2 items-center gap-1.5 rounded-full bg-[#151418]/85 px-4 text-xs whitespace-nowrap"
		>
			{children}
		</motion.p>
	);
}
