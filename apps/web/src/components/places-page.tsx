import type { Place, PlaceDetails } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog } from "@kubyx-studio/ui/components/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@kubyx-studio/ui/components/dropdown-menu";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@kubyx-studio/ui/components/empty";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Journey, JourneyStop } from "@kubyx-studio/ui/components/journey";
import { Page, PageHeader } from "@kubyx-studio/ui/components/page";
import { PlaceImage } from "@kubyx-studio/ui/components/place-item";
import { notify } from "@kubyx-studio/ui/components/sonner";
import {
	AddIcon,
	CodeIcon,
	CopyIcon,
	DeleteIcon,
	FolderIcon,
	MoreIcon,
	OpenFolderIcon,
	OpenOutsideIcon,
	PcIcon,
	PlaceIcon,
	SaveIcon,
	StudioIcon,
	WebIcon,
} from "@kubyx-studio/ui/lib/icons";
import { locale, tr } from "@kubyx-studio/ui/lib/language";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { AppActionsContext } from "@/lib/contexts";
import { openOutside, pickPlaceFile } from "@/lib/desktop";
import { openEditor } from "@/lib/open-editor";
import {
	useOverview,
	useProject,
	useShownPlaces,
	useThreads,
} from "@/lib/overview";
import { canSave, saveStudio, useStudios } from "@/lib/studios";
import { ChooseGame } from "./choose-game";
import { PlaytestButton } from "./playtest-button";
import { StudioButton, useStudioOf } from "./studio-button";
import { usePublish } from "./use-publish";

/** What players have right now. Roblox is asked quietly: without a key, the stop only says less. */
function usePublished({ id, placeId }: Place) {
	const { robloxKey } = useOverview();
	const [details, setDetails] = React.useState<PlaceDetails>();
	const owner = robloxKey?.userId;
	const load = React.useCallback(() => {
		if (placeId === null) return;
		api.place.details.query({ id }).then(setDetails, () => {});
	}, [id, placeId]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new key can show more.
	React.useEffect(load, [load, owner]);
	return { details, load };
}

const dayOf = (at: number) =>
	new Date(at).toLocaleDateString(locale(), { day: "numeric", month: "short" });

/** "places/game/default.project.json" is the folder "places/game". */
const folderOf = (rojo: string) =>
	rojo.replace(/\/?default\.project\.json$/, "") || "The whole Project";

const studioStates = {
	waiting: "Waiting",
	starting: "Opening",
	ready: "Open",
	playing: "Playing",
	asleep: "Asleep",
	crashed: "Stopped",
};

/** From the files, through Studio, to the players. */
export function PlaceJourney({
	place,
	onPublished,
}: {
	place: Place;
	onPublished?: () => void;
}) {
	const { placeId, rojo, file } = place;
	const threads = useThreads();
	const studio = useStudioOf(place);
	const { details, load } = usePublished(place);
	const publish = usePublish(place, () => {
		load();
		onPublished?.();
	});
	const server = useStudios()?.rojo.find(
		(one) => one.projectId === place.projectId && one.file === rojo,
	);
	const isSyncing = studio?.rojo?.state === "connected";
	const isOpen = studio && !["waiting", "crashed"].includes(studio.state);
	const user = threads.find(({ id }) => id === studio?.threadId);
	const { versions, published } = details ?? {};
	const behind =
		published && versions?.[0] ? versions[0].number - published.number : 0;
	return (
		<Journey>
			<JourneyStop
				icon={FolderIcon}
				name="Files"
				isOn={isSyncing}
				way={
					isSyncing
						? "on"
						: studio?.rojo?.state === "connecting"
							? "moving"
							: "off"
				}
				title={rojo ? <span title={rojo}>{folderOf(rojo)}</span> : "No scripts"}
				detail={
					!rojo
						? "Nothing in the Project goes into it"
						: studio?.rojo?.state === "failed"
							? "Rojo isn’t connected"
							: isSyncing
								? "Every change goes into Studio"
								: server?.state === "running"
									? "Rojo runs, no Studio is connected"
									: "Goes in when Studio opens"
				}
				tone={studio?.rojo?.state === "failed" ? "warning" : "quiet"}
			>
				{rojo && (
					<Button
						variant="ghost"
						className="-ml-2.5 gap-1.5 px-2.5"
						onClick={() => openEditor({ path: rojo })}
					>
						<Icon icon={CodeIcon} size={14} />
						Open the files
					</Button>
				)}
			</JourneyStop>
			<JourneyStop
				icon={StudioIcon}
				name="Studio"
				isOn={isOpen}
				way={
					publish.isPublishing
						? "moving"
						: behind > 0
							? "off"
							: published
								? "on"
								: "off"
				}
				title={studio ? studioStates[studio.state] : "Not open"}
				detail={
					studio?.isUnsaved
						? "Has changes that aren’t saved"
						: user
							? `Used by “${user.title}”`
							: studio
								? "Nobody uses it right now"
								: "Opens hidden when an agent needs it"
				}
				tone={studio?.isUnsaved ? "warning" : "quiet"}
			>
				<StudioButton place={place} />
			</JourneyStop>
			{placeId === null ? (
				<JourneyStop
					icon={PcIcon}
					name="This PC"
					title={file ?? "A file"}
					detail="Only a file. A copy is kept with every save"
				/>
			) : (
				<JourneyStop
					icon={WebIcon}
					name="Players"
					isOn={published !== null && published !== undefined}
					title={
						published
							? `Version ${published.number}`
							: details?.versions
								? "Never published"
								: "On Roblox"
					}
					detail={
						behind > 0
							? `${behind} newer ${behind === 1 ? "save isn’t" : "saves aren’t"} published`
							: published
								? `Since ${dayOf(published.at)}`
								: details && !details.versions
									? "Its versions need your Roblox key"
									: undefined
					}
					tone={behind > 0 ? "warning" : "quiet"}
				>
					<Button
						variant="secondary"
						loading={publish.isPublishing}
						disabled={Boolean(publish.problem)}
						title={tr(publish.problem)}
						onClick={publish.ask}
					>
						Publish
					</Button>
				</JourneyStop>
			)}
			{publish.dialog}
		</Journey>
	);
}

function PlaceBlock({
	place,
	isAlone,
}: {
	place: Place;
	/** Its game has no other place, so the game's name says it already. */
	isAlone: boolean;
}) {
	const { id, name, placeId, file, isStart, source } = place;
	const navigate = useNavigate();
	const studio = useStudioOf(place);
	return (
		<article
			data-slot="place-block"
			aria-label={name}
			className="flex flex-col gap-4 px-5 pt-4 pb-5"
		>
			<header className="flex h-7 items-center gap-2.5">
				<button
					type="button"
					title="Versions, ids and copies"
					onClick={() =>
						void navigate({ to: "/places/$placeId", params: { placeId: id } })
					}
					className={cn(
						"min-w-0 cursor-pointer truncate rounded-[5px] text-sm font-medium underline-offset-4 hover:underline",
						focusRing,
					)}
				>
					{name}
				</button>
				{!isAlone && (
					<span className="text-soft text-xs">
						{isStart ? "Players start here" : "They come here from the game"}
					</span>
				)}
				<span className="flex-1" />
				<DropdownMenu modal={false}>
					<DropdownMenuTrigger
						render={
							<Button
								variant="ghost"
								size="icon"
								aria-label={`More for ${name}`}
							/>
						}
					>
						<Icon icon={MoreIcon} />
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						{studio && canSave(studio) && (
							<DropdownMenuItem onClick={() => void saveStudio(studio)}>
								<Icon icon={SaveIcon} className="text-muted-foreground" />
								Save
							</DropdownMenuItem>
						)}
						{placeId !== null && (
							<>
								<DropdownMenuItem
									onClick={() =>
										void navigator.clipboard
											.writeText(String(placeId))
											.then(() => notify({ title: "Place id copied" }))
									}
								>
									<Icon icon={CopyIcon} className="text-muted-foreground" />
									Copy the place id
								</DropdownMenuItem>
								<DropdownMenuItem
									onClick={() =>
										openOutside(`https://www.roblox.com/games/${placeId}`)
									}
								>
									<Icon
										icon={OpenOutsideIcon}
										className="text-muted-foreground"
									/>
									See it on Roblox
								</DropdownMenuItem>
							</>
						)}
						{source === "user" && (
							<DropdownMenuItem
								onClick={() => void attempt(api.place.forget.mutate({ id }))}
							>
								<Icon icon={DeleteIcon} className="text-muted-foreground" />
								Remove from the list
							</DropdownMenuItem>
						)}
						{placeId === null && file && (
							<DropdownMenuItem
								onClick={() =>
									void navigator.clipboard
										.writeText(file)
										.then(() => notify({ title: "Path copied" }))
								}
							>
								<Icon icon={CopyIcon} className="text-muted-foreground" />
								Copy the path
							</DropdownMenuItem>
						)}
					</DropdownMenuContent>
				</DropdownMenu>
			</header>
			<PlaceJourney place={place} />
		</article>
	);
}

export const surface =
	"inset-ring-divider divide-divider flex flex-col divide-y overflow-hidden rounded-3xl bg-[#1c1b20] inset-ring";

/** One game on Roblox, with every place that belongs to it. */
function Game({
	universeId,
	places,
}: {
	universeId: number | null;
	places: Place[];
}) {
	const start = places.find(({ isStart }) => isStart) ?? places[0];
	if (!start) return null;
	const sorted = places.toSorted(
		(a, b) => Number(b.isStart) - Number(a.isStart),
	);
	return (
		<section aria-label={start.name} data-slot="game" className={surface}>
			<header className="flex items-center gap-4 p-5">
				<PlaceImage
					src={start.icon ?? undefined}
					className="size-15 rounded-2xl"
				/>
				<div className="min-w-0 flex-1">
					<h2 className="truncate text-lg font-medium tracking-tight">
						{start.name}
					</h2>
					<p className="text-soft text-xs">
						{places.length === 1
							? "One place on Roblox"
							: `${places.length} places on Roblox`}
					</p>
				</div>
				{universeId !== null && (
					<Button
						variant="ghost"
						className="gap-1.5"
						title="Its settings and statistics on Roblox"
						onClick={() =>
							openOutside(
								`https://create.roblox.com/dashboard/creations/experiences/${universeId}/overview`,
							)
						}
					>
						Dashboard
						<Icon icon={OpenOutsideIcon} size={13} />
					</Button>
				)}
				<PlaytestButton place={start} />
			</header>
			{sorted.map((place) => (
				<PlaceBlock
					key={place.id}
					place={place}
					isAlone={places.length === 1}
				/>
			))}
		</section>
	);
}

/** The Roblox places of the Project that's open. Agents can open any of them. */
export function PlacesPage() {
	const project = useProject();
	const { shown: own, hidden } = useShownPlaces(project?.id);
	const { openSettings } = React.use(AppActionsContext);
	const [isChoosing, setIsChoosing] = React.useState(false);
	const [isLooking, setIsLooking] = React.useState(false);
	if (!project) return null;
	const { id: projectId, name } = project;
	const files = own.filter(({ placeId }) => placeId === null);
	const games = Map.groupBy(
		own.filter(({ placeId }) => placeId !== null),
		({ universeId }) => universeId,
	);
	const addFile = async () => {
		const file = await attempt(pickPlaceFile(project.path));
		if (file) await attempt(api.place.add.mutate({ projectId, file }));
	};
	const look = async () => {
		setIsLooking(true);
		await attempt(api.place.find.mutate({ id: projectId }));
		setIsLooking(false);
	};
	const chooser = (
		<Dialog
			open={isChoosing}
			onOpenChange={setIsChoosing}
			title="Choose a game"
			description={`All its places are added to ${name}.`}
			className="w-120"
		>
			<ChooseGame projectId={projectId} onDone={() => setIsChoosing(false)} />
		</Dialog>
	);
	if (own.length === 0 && hidden === 0) {
		return (
			<Empty>
				<EmptyMedia icon={PlaceIcon} />
				<EmptyHeader>
					<EmptyTitle>No places found</EmptyTitle>
					<EmptyDescription>
						The files of {name} don’t say which Roblox places belong to it.
					</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					<Button onClick={() => setIsChoosing(true)}>
						Choose from Roblox
					</Button>
					<Button variant="secondary" onClick={() => void addFile()}>
						Open a place file
					</Button>
					<Button
						variant="ghost"
						loading={isLooking}
						onClick={() => void look()}
					>
						Look again
					</Button>
				</EmptyContent>
				{chooser}
			</Empty>
		);
	}
	return (
		<Page>
			<PageHeader title="Places" detail={`What agents can open in ${name}`}>
				<Button
					variant="secondary"
					loading={isLooking}
					onClick={() => void look()}
				>
					Look again
				</Button>
				<DropdownMenu modal={false}>
					<DropdownMenuTrigger render={<Button />}>
						<Icon icon={AddIcon} size={14} />
						Add
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						<DropdownMenuItem onClick={() => setIsChoosing(true)}>
							<Icon icon={WebIcon} className="text-muted-foreground" />
							Choose from Roblox
						</DropdownMenuItem>
						<DropdownMenuItem onClick={() => void addFile()}>
							<Icon icon={OpenFolderIcon} className="text-muted-foreground" />
							Open a place file
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</PageHeader>
			{[...games].map(([universeId, list]) => (
				<Game
					key={universeId ?? "unknown"}
					universeId={universeId}
					places={list}
				/>
			))}
			{files.length > 0 && (
				<section className="flex flex-col gap-3">
					<h2 className="px-1 text-sm font-medium">
						{games.size > 0 ? "Not on Roblox" : "Place files"}
					</h2>
					<div className={surface}>
						{files.map((place) => (
							<PlaceBlock key={place.id} place={place} isAlone />
						))}
					</div>
				</section>
			)}
			{hidden > 0 && (
				<p className="text-soft px-1 text-xs">
					{hidden === 1
						? "One place file is hidden."
						: `${hidden} place files are hidden.`}{" "}
					<button
						type="button"
						onClick={openSettings}
						className="text-muted-foreground hover:text-foreground cursor-pointer underline underline-offset-3"
					>
						Change that in the settings
					</button>
				</p>
			)}
			{chooser}
		</Page>
	);
}
