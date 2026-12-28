import type {
	Place,
	RojoAction,
	RojoServer,
	StudioWindow,
	Version,
	Versions,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@kubyx-studio/ui/components/dropdown-menu";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Loading } from "@kubyx-studio/ui/components/loading";
import { Page, PageHeader, PageNotice } from "@kubyx-studio/ui/components/page";
import { PixelLight } from "@kubyx-studio/ui/components/pixel-light";
import { PixelMeter } from "@kubyx-studio/ui/components/pixel-meter";
import { PlaceImage } from "@kubyx-studio/ui/components/place-item";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { Spinner } from "@kubyx-studio/ui/components/spinner";
import { StudioStatus } from "@kubyx-studio/ui/components/studio-status";
import { Switch } from "@kubyx-studio/ui/components/switch";
import { useElapsed } from "@kubyx-studio/ui/hooks/use-elapsed";
import { formatDuration } from "@kubyx-studio/ui/lib/duration";
import {
	AddIcon,
	ArrowDownIcon,
	AsleepIcon,
	CheckIcon,
	CloseIcon,
	MoreIcon,
	PluginIcon,
	RetryIcon,
	SaveIcon,
} from "@kubyx-studio/ui/lib/icons";
import { tr } from "@kubyx-studio/ui/lib/language";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import {
	useOverview,
	useProject,
	useShownPlaces,
	useThreads,
} from "@/lib/overview";
import { canSave, changeStudio, saveStudio, useStudios } from "@/lib/studios";
import { CopyButton } from "./copy-button";
import { RojoStatus } from "./rojo-status";
import { StudioButton, useStudioOf } from "./studio-button";
import { type Update, UpdateDialog } from "./update-dialog";

type Losing = { studio: StudioWindow; action: "close" | "restart" };
type OnLose = (studio: StudioWindow, action: Losing["action"]) => void;

const formatMemory = (mb: number) =>
	mb >= 1000 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;

/** Who has it, who waits for it, or what holds it up. */
function Detail({ studio }: { studio: StudioWindow }) {
	const { projects } = useOverview();
	const threads = useThreads();
	const { threadId, waiting, note, projectId, isAsking } = studio;
	const thread = threads.find(({ id }) => id === threadId);
	const others =
		waiting.length > 0 &&
		`${waiting.length} ${waiting.length === 1 ? "more waits" : "more wait"}`;
	if (isAsking) return "Studio asks something. Show it to answer";
	if (note) return tr(note);
	if (thread) {
		return (
			<>
				Used by{" "}
				<Link
					to="/threads/$threadId"
					params={{ threadId: thread.id }}
					className="text-foreground/85 hover:text-foreground underline-offset-3 hover:underline"
				>
					{thread.title}
				</Link>
				{others && `, ${others}`}
			</>
		);
	}
	const project = projects.find(({ id }) => id === projectId)?.name;
	if (!project && !studio.rojo) return null;
	return (
		<span className="flex min-w-0 items-center gap-2">
			{project}
			<RojoStatus studio={studio} />
		</span>
	);
}

function StudioActions({
	studio,
	onLose,
}: {
	studio: StudioWindow;
	/** Closing or restarting it would lose changes, so the user is asked first. */
	onLose: OnLose;
}) {
	const { id, state, isManaged, isShown, isUnsaved, wasShown } = studio;
	const isOpen = state === "ready" || state === "playing" || state === "asleep";
	const isStopped = state === "crashed";
	const run = (action: Losing["action"]) =>
		!isStopped && (isUnsaved || wasShown || studio.threadId)
			? onLose(studio, action)
			: void changeStudio(id, action);
	return (
		<>
			{isOpen && (
				<Button
					variant="secondary"
					onClick={() =>
						void changeStudio(id, isManaged && isShown ? "hide" : "show")
					}
				>
					{isManaged && isShown ? "Hide" : "Show"}
				</Button>
			)}
			{isManaged && (
				<DropdownMenu modal={false}>
					<DropdownMenuTrigger
						render={
							<Button
								variant="ghost"
								size="icon"
								aria-label={`More for ${studio.name}`}
							/>
						}
					>
						<Icon icon={MoreIcon} />
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						<DropdownMenuItem
							disabled={!canSave(studio)}
							onClick={() => void saveStudio(studio)}
						>
							<Icon icon={SaveIcon} className="text-muted-foreground" />
							Save
						</DropdownMenuItem>
						{state === "asleep" ? (
							<DropdownMenuItem onClick={() => void changeStudio(id, "wake")}>
								<Icon icon={AsleepIcon} className="text-muted-foreground" />
								Wake up
							</DropdownMenuItem>
						) : (
							<DropdownMenuItem
								disabled={state !== "ready"}
								onClick={() => void changeStudio(id, "sleep")}
							>
								<Icon icon={AsleepIcon} className="text-muted-foreground" />
								Put to sleep
							</DropdownMenuItem>
						)}
						{studio.rojo && (
							<DropdownMenuItem
								disabled={!isOpen || state === "playing" || !!studio.threadId}
								onClick={() => void changeStudio(id, "sync")}
							>
								<Icon icon={PluginIcon} className="text-muted-foreground" />
								Connect Rojo
							</DropdownMenuItem>
						)}
						<DropdownMenuItem disabled={!isOpen} onClick={() => run("restart")}>
							<Icon icon={RetryIcon} className="text-muted-foreground" />
							Restart
						</DropdownMenuItem>
						<DropdownMenuItem
							disabled={!isOpen && !isStopped}
							onClick={() => run("close")}
						>
							<Icon icon={CloseIcon} className="text-muted-foreground" />
							Close
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			)}
		</>
	);
}

const light: React.ComponentProps<typeof PixelLight>["sources"] = [
	{ type: "horizon", height: 110 },
];

/** One Studio that's awake: a little screen with its place on it. The light only moves while the game runs. */
function Desk({ studio, onLose }: { studio: StudioWindow; onLose: OnLose }) {
	const { places } = useOverview();
	const { name, state, since, memory, processor, isUnsaved } = studio;
	const elapsed = useElapsed(since, true, 1000);
	const icon = places.find(
		(place) => place.projectId === studio.projectId && place.name === name,
	)?.icon;
	return (
		<article
			aria-label={name}
			data-slot="desk"
			className="flex min-w-0 flex-col"
		>
			<div className="inset-ring-foreground/12 relative grid aspect-16/10 place-items-center overflow-hidden rounded-2xl bg-[#1f1e24] inset-ring">
				<PixelLight active={state === "playing"} sources={light} />
				<PlaceImage
					src={icon ?? undefined}
					className={cn(
						"relative size-13 rounded-2xl",
						state !== "ready" && state !== "playing" && "opacity-60",
					)}
				/>
				<StudioStatus
					state={state}
					className="text-foreground/85 absolute top-2.5 left-2.5 rounded-full bg-[#151418]/85 py-1 pr-2.5 pl-1.5"
				/>
				<span className="text-muted-foreground absolute right-3 bottom-2.5 text-xs tabular-nums">
					{formatDuration(elapsed)}
				</span>
			</div>
			<div className="flex min-w-0 flex-1 flex-col px-1 pt-3">
				<h3 className="truncate text-sm font-medium">{name}</h3>
				<div className="text-soft min-w-0 truncate pt-0.5 text-xs">
					{isUnsaved ? (
						<span className="text-warning">Has changes that aren’t saved</span>
					) : (
						<Detail studio={studio} />
					)}
				</div>
				<div className="flex items-center gap-1 pt-3">
					<StudioActions studio={studio} onLose={onLose} />
					{memory > 0 && (
						<span
							className="text-soft ml-auto text-xs tabular-nums"
							title={`Uses ${Math.round(Math.min(1, processor) * 100)}% of the processor`}
						>
							{formatMemory(memory)}
						</span>
					)}
				</div>
			</div>
		</article>
	);
}

/** Room for one more. */
function FreeDesk({ places }: { places: Place[] }) {
	const [opening, setOpening] = React.useState<string | null>(null);
	const open = async ({ id, name }: Place) => {
		setOpening(name);
		await attempt(api.place.open.mutate({ id }));
		setOpening(null);
	};
	return (
		<DropdownMenu modal={false}>
			<DropdownMenuTrigger
				disabled={places.length === 0 || opening !== null}
				className={cn(
					"group/desk text-soft hover:text-foreground outline-foreground/14 enabled:hover:outline-foreground/30 enabled:hover:bg-foreground/2 grid aspect-16/10 w-full place-items-center self-start rounded-2xl outline-1 -outline-offset-1 transition-colors duration-150 outline-dashed enabled:cursor-pointer",
					focusRing,
				)}
			>
				<span className="flex flex-col items-center gap-1.5 text-xs">
					{opening ? <Spinner /> : <Icon icon={AddIcon} size={16} />}
					{opening ? `Opening ${opening}` : "Free"}
				</span>
			</DropdownMenuTrigger>
			<DropdownMenuContent>
				{places.map((place) => (
					<DropdownMenuItem key={place.id} onClick={() => void open(place)}>
						<PlaceImage
							src={place.icon ?? undefined}
							className="-ml-0.5 size-5 rounded-md"
						/>
						Open {place.name}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

const list =
	"inset-ring-divider divide-divider flex flex-col divide-y rounded-2xl bg-[#1c1b20] inset-ring";

function Sleeping({
	studio,
	onLose,
}: {
	studio: StudioWindow;
	onLose: OnLose;
}) {
	const elapsed = useElapsed(studio.since, true, 1000);
	const isAsleep = studio.state === "asleep";
	return (
		<div className="flex min-h-13 items-center gap-3 py-2 pr-2.5 pl-4 text-sm">
			{isAsleep ? (
				<Icon icon={AsleepIcon} size={15} className="text-soft" />
			) : (
				<StudioStatus state={studio.state} />
			)}
			<span className="min-w-0 truncate">{studio.name}</span>
			<span className="text-soft min-w-0 flex-1 truncate text-xs tabular-nums">
				{isAsleep ? (
					`Asleep for ${formatDuration(elapsed)}`
				) : (
					<Detail studio={studio} />
				)}
			</span>
			<div className="flex shrink-0 items-center gap-1">
				<StudioActions studio={studio} onLose={onLose} />
			</div>
		</div>
	);
}

/** A place that could be opened next, and whether its scripts would come along. */
function PlaceLine({ place, server }: { place: Place; server?: RojoServer }) {
	const studio = useStudioOf(place);
	const [isBusy, setIsBusy] = React.useState(false);
	const isRunning = server?.state === "running";
	const run = async (action: RojoAction) => {
		if (!server) return;
		setIsBusy(true);
		await attempt(api.roblox.rojo.mutate({ id: server.id, action }));
		setIsBusy(false);
	};
	return (
		<div className="flex min-h-15 items-center gap-3.5 py-2 pr-2.5 pl-3 text-sm">
			<PlaceImage
				src={place.icon ?? undefined}
				className="size-9 rounded-[10px]"
			/>
			<div className="min-w-0 flex-1">
				<p className="truncate">{place.name}</p>
				<p
					className={cn(
						"truncate text-xs",
						server?.problem ? "text-destructive" : "text-soft",
					)}
					title={place.rojo ?? undefined}
				>
					{(server?.problem && tr(server.problem)) ??
						(!place.rojo
							? "No scripts from the Project"
							: isRunning
								? `${server.studios.length > 0 ? "Its scripts go into Studio" : "Waits for a Studio"}, port ${server.port}`
								: "Its scripts come along when it opens")}
				</p>
			</div>
			{!studio && <StudioButton place={place} />}
			{server && (
				<span
					className="text-muted-foreground flex items-center gap-2 pr-2 pl-1 text-xs"
					title={
						isRunning && !server.isOurs
							? "You started this one yourself, so the app leaves it alone"
							: "Brings scripts from the Project’s files into Studio"
					}
				>
					{isBusy || server.state === "starting" ? <Spinner /> : "Rojo"}
					<Switch
						aria-label={`Rojo for ${place.name}`}
						checked={isRunning}
						disabled={isBusy || (isRunning && !server.isOurs)}
						onCheckedChange={(isOn) => void run(isOn ? "start" : "stop")}
					/>
				</span>
			)}
		</div>
	);
}

const short = (version: string) => version.split(".").slice(0, 3).join(".");

function UpdateButton({
	update,
	onRun,
}: {
	update: Update;
	onRun: (update: Update) => void;
}) {
	return <Button onClick={() => onRun(update)}>Update</Button>;
}

/** What the app builds with. It only takes room when something newer is out. */
function VersionLine({ versions }: { versions: Versions }) {
	const { projects } = useOverview();
	const { studio, isStudioUpdating, rojoPlugin, rojo } = versions;
	const [open, setOpen] = React.useState<string | null>(null);
	const [isStarting, setIsStarting] = React.useState(false);
	const [running, setRunning] = React.useState<Update>();
	const update = async () => {
		setIsStarting(true);
		const isDone = await attempt(api.roblox.update.mutate().then(() => true));
		setIsStarting(false);
		if (isDone) notify({ kind: "success", title: "Roblox Studio is updated" });
	};
	const nameOf = (id: string | undefined) =>
		projects.find((project) => project.id === id)?.name ?? "a Project";
	const all: (Version & {
		name: string;
		about: string;
		command?: string;
		run?: Update | false;
	})[] = [
		{
			...studio,
			name: "Roblox Studio",
			about: isStudioUpdating
				? "Roblox’s installer is running. Studios open again after it."
				: "Closes the Studios Kubyx opened, then runs Roblox’s installer.",
		},
		...(rojo.length > 0 || rojoPlugin.installed
			? [
					{
						...rojoPlugin,
						name: "Rojo plugin",
						// It comes with Rojo, so an old Rojo only brings its old plugin.
						about: rojo[0]?.isOutdated
							? "Update Rojo first. The plugin comes with it."
							: "Puts the plugin of your Rojo into Roblox Studio. Studios that are open need a restart after it.",
						command: rojo[0]?.isOutdated ? undefined : "rojo plugin install",
						run: rojo[0] &&
							!rojo[0].isOutdated && {
								what: "rojo-plugin" as const,
								projectId: rojo[0].projectId,
								title: "Updating the Rojo plugin",
								command: "rojo plugin install",
								folder: nameOf(rojo[0].projectId),
							},
					},
				]
			: []),
		...rojo.map(({ projectId, ...version }) => ({
			...version,
			name: rojo.length > 1 ? `Rojo in ${nameOf(projectId)}` : "Rojo",
			about: `Writes the new version into the files of ${nameOf(projectId)}, and downloads it.`,
			command: "rokit update rojo",
			run: {
				what: "rojo" as const,
				projectId,
				title: "Updating Rojo",
				command: "rokit update rojo",
				folder: nameOf(projectId),
			},
		})),
	];
	const shown = all.find(({ name }) => name === open);
	return (
		<footer className="flex flex-col gap-3">
			<ul className="flex flex-wrap gap-x-5 gap-y-2 px-1">
				{all.map(({ name, installed, latest, isOutdated }) => (
					<li key={name} className="text-soft text-xs tabular-nums">
						{isOutdated && latest ? (
							<button
								type="button"
								aria-expanded={open === name}
								onClick={() => setOpen(open === name ? null : name)}
								className={cn(
									"hover:text-foreground flex cursor-pointer items-center gap-1.5 rounded-md transition-colors duration-100",
									focusRing,
								)}
							>
								{name} {installed && short(installed)}
								<span className="text-warning">{short(latest)} is out</span>
								<Icon
									icon={ArrowDownIcon}
									size={12}
									className={cn(
										"transition-transform duration-150",
										open === name && "rotate-180",
									)}
								/>
							</button>
						) : (
							<span className="flex items-center gap-1.5">
								{name} {installed ? short(installed) : "isn’t installed"}
								{installed && latest && (
									<Icon
										icon={CheckIcon}
										size={13}
										className="text-success"
										aria-label="Up to date"
									/>
								)}
							</span>
						)}
					</li>
				))}
			</ul>
			{shown?.isOutdated && (
				<div className="text-2sm flex items-center gap-3 rounded-2xl bg-[#1c1b20] py-2.5 pr-2.5 pl-4">
					<p className="text-muted-foreground min-w-0 flex-1 text-pretty">
						{shown.about}
						{shown.command && (
							<span className="text-soft mt-0.5 flex items-center gap-1 text-xs">
								<code className="font-mono select-text">{shown.command}</code>
								<CopyButton value={shown.command} label="command" />
							</span>
						)}
					</p>
					{shown.run ? (
						<UpdateButton update={shown.run} onRun={setRunning} />
					) : shown.name === "Roblox Studio" ? (
						<Button
							loading={isStarting || isStudioUpdating}
							onClick={() => void update()}
						>
							Update
						</Button>
					) : (
						rojo[0]?.isOutdated && (
							<Button variant="secondary" onClick={() => setOpen("Rojo")}>
								Show Rojo
							</Button>
						)
					)}
				</div>
			)}
			{running && (
				<UpdateDialog update={running} onClose={() => setRunning(undefined)} />
			)}
		</footer>
	);
}

/** Every Roblox Studio on this computer, the app's own ones and the user's. */
export function StudiosPage() {
	const state = useStudios();
	const { settings } = useOverview();
	const project = useProject();
	const { shown: places } = useShownPlaces(project?.id);
	const [losing, setLosing] = React.useState<Losing>();
	const lose = () => {
		if (losing) void changeStudio(losing.studio.id, losing.action);
		setLosing(undefined);
	};
	if (!state) return <Loading title="Looking for Studios" />;
	const { studios, isInstalled, isSignedIn, freeMemory, rojo } = state;
	const own = studios.filter(({ isManaged }) => isManaged);
	const others = studios.filter(({ isManaged }) => !isManaged);
	const awake = own.filter(
		(studio) => studio.state !== "asleep" && studio.state !== "waiting",
	);
	const resting = own.filter((studio) => !awake.includes(studio));
	const free = Math.max(0, settings.maxStudios - awake.length);
	const closed = places.filter(
		({ name }) =>
			!studios.some(
				(studio) => studio.projectId === project?.id && studio.name === name,
			),
	);
	const used = studios.reduce((sum, { memory }) => sum + memory, 0) / 1024;
	const verb = losing?.action === "close" ? "Close" : "Restart";
	const mayHaveChanges = losing?.studio.isUnsaved || losing?.studio.wasShown;
	const onLose: OnLose = (studio, action) => setLosing({ studio, action });
	const notices = (
		<>
			{!isInstalled && (
				<PageNotice
					title="Roblox Studio isn’t installed."
					detail="Install it from create.roblox.com, and agents can build in it."
				/>
			)}
			{isInstalled && isSignedIn === false && (
				<PageNotice
					title="Roblox Studio is signed out."
					detail="Open Roblox Studio yourself and sign in. Agents can’t do that for you, and none is opened until then."
				/>
			)}
		</>
	);
	return (
		<Page>
			<PageHeader
				title="Studios"
				detail="Agents open one when they need it, out of your way. It sleeps when nobody uses it."
			>
				<div className="flex w-44 flex-col gap-1.5 pb-1">
					<PixelMeter
						className="flex-none"
						value={Math.min(0.89, used / Math.max(1, used + freeMemory))}
						label="Memory that Studios use"
					/>
					<span className="text-soft text-right text-xs tabular-nums">
						{used > 0 && `${used.toFixed(1)} GB used, `}
						{freeMemory.toFixed(1)} GB free
					</span>
				</div>
			</PageHeader>
			{notices}
			<section
				aria-label="Studios that are awake"
				data-tour="desks"
				className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-x-5 gap-y-7"
			>
				{awake.map((studio) => (
					<Desk key={studio.id} studio={studio} onLose={onLose} />
				))}
				{Array.from({ length: free }, (_, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: free ones are all the same.
					<FreeDesk key={index} places={closed} />
				))}
			</section>
			{resting.length > 0 && (
				<section aria-label="Not awake" className={list}>
					{resting.map((studio) => (
						<Sleeping key={studio.id} studio={studio} onLose={onLose} />
					))}
				</section>
			)}
			{others.length > 0 && (
				<section className="flex flex-col gap-3">
					<h2 className="flex items-baseline gap-2 px-1 text-sm font-medium">
						Yours
						<span className="text-soft text-xs font-normal">
							The app never hides or closes these
						</span>
					</h2>
					<div className={list}>
						{others.map((studio) => (
							<Sleeping key={studio.id} studio={studio} onLose={onLose} />
						))}
					</div>
				</section>
			)}
			{project && places.length > 0 && (
				<section data-tour="places" className="flex flex-col gap-3">
					<h2 className="px-1 text-sm font-medium">Places of {project.name}</h2>
					<div className={list}>
						{places.map((place) => (
							<PlaceLine
								key={place.id}
								place={place}
								server={rojo?.find(
									(one) =>
										one.projectId === place.projectId &&
										one.file === place.rojo,
								)}
							/>
						))}
					</div>
				</section>
			)}
			{state.versions && isInstalled && (
				<VersionLine versions={state.versions} />
			)}
			<Dialog
				open={losing !== undefined}
				onOpenChange={() => setLosing(undefined)}
				title={losing ? `${verb} ${losing.studio.name}?` : ""}
				description={
					losing?.studio.isUnsaved
						? "It has changes that aren’t saved. They’ll be lost, except for scripts in the Project’s files."
						: losing?.studio.threadId
							? "An agent is using it right now. It gets told, and has to start that step again."
							: "You had it open, so there may be changes in it that aren’t saved."
				}
			>
				<DialogFooter>
					<Button variant="ghost" onClick={() => setLosing(undefined)}>
						Cancel
					</Button>
					<Button variant="destructive" onClick={lose}>
						{mayHaveChanges ? `${verb} without saving` : `${verb} Studio`}
					</Button>
					{losing && mayHaveChanges && canSave(losing.studio) && (
						<Button
							onClick={() => {
								const { studio, action } = losing;
								setLosing(undefined);
								// It stays open when saving didn't work.
								void saveStudio(studio).then((isSaved) => {
									if (isSaved) void changeStudio(studio.id, action);
								});
							}}
						>
							Save and {verb.toLowerCase()}
						</Button>
					)}
				</DialogFooter>
			</Dialog>
		</Page>
	);
}
