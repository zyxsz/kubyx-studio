import type {
	ModelWay,
	OldFolder,
	Preferences,
	Project,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog } from "@kubyx-studio/ui/components/dialog";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { PixelLight } from "@kubyx-studio/ui/components/pixel-light";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import { Textarea } from "@kubyx-studio/ui/components/textarea";
import { FolderIcon, OpenFolderIcon } from "@kubyx-studio/ui/lib/icons";
import { t } from "@kubyx-studio/ui/lib/language";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { shapes } from "@kubyx-studio/viewer/world/shapes";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import {
	askBringGame,
	type Structure,
	toWish,
	useAskedGame,
} from "@/lib/bring-game";
import { pickFolder, pickPlaceFile } from "@/lib/desktop";
import { useBlender, wayNames, whyNoBlender } from "@/lib/model-way";
import { useActiveModels, useOverview } from "@/lib/overview";
import { useStudios } from "@/lib/studios";
import { WorldView } from "@/welcome/world-view";
import { GameList } from "./choose-game";
import { PreferencePickers } from "./preference-pickers";

/** The best one for reading a whole game and putting it in order. */
const SUGGESTED = { model: "claude-opus-5-6", effort: "high" } as const;

type Game = { name: string; universeId?: number; file?: string };

/** Without pictures in it, because not every tool can handle those in the name of a folder. */
const toFolderName = (name: string) =>
	name
		.replace(/\p{Extended_Pictographic}|\u200d|\ufe0f/gu, "")
		.replace(/\[[^\]]*\]/g, "")
		.replace(/\s+/g, " ")
		.trim() ||
	name.trim() ||
	"game";

function Part({
	title,
	detail,
	aside,
	children,
}: {
	title: string;
	detail?: React.ReactNode;
	aside?: React.ReactNode;
	children?: React.ReactNode;
}) {
	return (
		<section className="flex flex-col gap-2.5">
			<div className="flex items-center gap-4">
				<div className="min-w-0 flex-1">
					<h3 className="font-medium">{title}</h3>
					{detail && (
						<p className="text-muted-foreground text-2sm text-pretty">
							{detail}
						</p>
					)}
				</div>
				{aside}
			</div>
			{children}
		</section>
	);
}

function Path({ path }: { path: string }) {
	return (
		<div className="bg-foreground/5 text-2sm flex h-9 items-center gap-2.5 rounded-xl px-3">
			<Icon icon={FolderIcon} size={14} className="text-soft" />
			{/* The end says most, so the beginning is what's cut. */}
			<span className="min-w-0 truncate" dir="rtl" title={path}>
				<bdi dir="ltr">{path}</bdi>
			</span>
		</div>
	);
}

/** What the app found in the old folder, so it's clear what comes along. */
function Found({ old }: { old: OldFolder }) {
	const loose = old.scratch.reduce((sum, { files }) => sum + files, 0);
	const parts = [
		old.notes > 0 &&
			`${old.notes} ${old.notes === 1 ? "note" : "notes"} from Claude`,
		old.instructions.length > 0 && "instructions for agents",
		old.scripts > 0 &&
			`${old.scripts} ${old.scripts === 1 ? "script" : "scripts"}`,
		old.skills > 0 && `${old.skills} ${old.skills === 1 ? "skill" : "skills"}`,
		old.places > 0 &&
			`${old.places} ${old.places === 1 ? "place file" : "place files"}`,
		loose > 0 && `${loose} things agents wrote for a while`,
	].filter(Boolean);
	return (
		<div className="bg-foreground/5 flex flex-col gap-1 rounded-xl px-3 py-2.5">
			<p className="text-2sm flex min-w-0 items-center gap-2.5">
				<Icon icon={FolderIcon} size={14} className="text-soft shrink-0" />
				<span className="min-w-0 truncate" dir="rtl" title={old.path}>
					<bdi dir="ltr">{old.path}</bdi>
				</span>
			</p>
			<p className="text-muted-foreground pl-6 text-xs text-pretty">
				{parts.length > 0
					? parts.join(", ")
					: "Nothing an agent could take along was found."}
			</p>
		</div>
	);
}

function Setup({
	game,
	onDone,
	onBusy,
}: {
	game: Game;
	onDone: () => void;
	onBusy: (isBusy: boolean) => void;
}) {
	const navigate = useNavigate();
	const { settings } = useOverview();
	const models = useActiveModels();
	const { status } = useBlender();
	const problem = status ? whyNoBlender(status) : null;
	const best = models.find(({ id }) => id === SUGGESTED.model);
	const [preferences, setPreferences] = React.useState<Preferences>({
		model: best ? SUGGESTED.model : settings.model,
		effort: best ? SUGGESTED.effort : settings.effort,
		fast: false,
		accessMode: settings.accessMode,
	});
	const isSuggested =
		preferences.model === SUGGESTED.model &&
		preferences.effort === SUGGESTED.effort;
	const [folder, setFolder] = React.useState<string>();
	const [spot, setSpot] = React.useState<{ path: string; isTaken: boolean }>();
	const [old, setOld] = React.useState<OldFolder | null>(null);
	const [isLooking, setIsLooking] = React.useState(false);
	const [structure, setStructure] = React.useState<Structure>("ask");
	const [way, setWay] = React.useState<ModelWay | "later">("later");
	const [details, setDetails] = React.useState("");
	const [isStarting, setIsStarting] = React.useState(false);
	/** Made already, if something after that went wrong. */
	const made = React.useRef<Project>(null);
	const name = toFolderName(game.name);
	React.useEffect(() => {
		let isGone = false;
		void api.project.spot.query({ name, folder }).then(
			(found) => !isGone && setSpot(found),
			() => {},
		);
		return () => {
			isGone = true;
		};
	}, [name, folder]);

	const lookAt = async () => {
		const path = await attempt(
			pickFolder(t("The folder you worked in until now")),
		);
		if (!path) return;
		setIsLooking(true);
		const found = await attempt(api.project.lookAt.query({ path }));
		setIsLooking(false);
		if (found) setOld(found);
	};
	const start = async () => {
		setIsStarting(true);
		onBusy(true);
		const thread = await attempt(
			(async () => {
				made.current ??= await api.project.create.mutate({ name, folder });
				const projectId = made.current.id;
				await api.place.add.mutate({
					projectId,
					universeId: game.universeId,
					file: game.file,
				});
				if (way !== "later") {
					await api.model.way.mutate({ id: projectId, way, learn: false });
				}
				return api.thread.start.mutate({
					projectId,
					text: toWish({
						game: game.name,
						structure,
						way: way === "later" ? null : way,
						old,
						details,
					}),
					images: [],
					agent: settings.agent,
					isOnce: true,
					...preferences,
				});
			})(),
		);
		setIsStarting(false);
		onBusy(false);
		if (!thread) return;
		onDone();
		await navigate({
			to: "/threads/$threadId",
			params: { threadId: thread.id },
		});
	};
	return (
		<div className="flex min-h-0 min-w-0 flex-1 flex-col">
			<header className="border-divider relative flex h-28 shrink-0 flex-col justify-end overflow-hidden border-b px-7 pb-5">
				<PixelLight
					active={isStarting}
					sources={[{ type: "horizon", x: 0.7, height: 110 }]}
				/>
				<h2 className="relative truncate pr-8 text-xl font-medium tracking-tight">
					{game.name}
				</h2>
				<p className="text-muted-foreground text-2sm relative text-pretty">
					An agent copies it into files and puts them in order. Your game on
					Roblox stays as it is.
				</p>
			</header>
			<div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-7 py-6">
				<Part
					title="Where it goes"
					aside={
						<Button
							variant="secondary"
							onClick={async () => {
								const path = await attempt(
									pickFolder(t("Where the new project goes")),
								);
								if (path) setFolder(path);
							}}
						>
							Change
						</Button>
					}
				>
					<Path path={spot?.path ?? "…"} />
					{spot?.isTaken && !made.current && (
						<p className="text-warning text-xs">
							There’s something in this folder already. Choose another one.
						</p>
					)}
				</Part>
				<Part
					title="Where you worked on it until now"
					detail="If agents already helped you in a folder, their notes and scripts come along, in order. The folder itself stays as it is."
					aside={
						<Button
							variant="secondary"
							loading={isLooking}
							onClick={() => (old ? setOld(null) : void lookAt())}
						>
							{old ? "Remove" : "Choose"}
						</Button>
					}
				>
					{old && <Found old={old} />}
				</Part>
				<Part
					title="Structure"
					detail={
						structure === "ask"
							? "The agent looks at the game, and suggests one to you."
							: structure === "single"
								? "One place, with all of its code in one folder."
								: "Several places in one project, such as a lobby and a dungeon. What they share is there only once."
					}
				>
					<SegmentedControl<Structure>
						value={structure}
						onValueChange={setStructure}
						aria-label={t("Structure")}
					>
						<SegmentedControlItem value="ask" className="h-7 px-3.5">
							Suggest one
						</SegmentedControlItem>
						<SegmentedControlItem value="single" className="h-7 px-3.5">
							One place
						</SegmentedControlItem>
						<SegmentedControlItem value="several" className="h-7 px-3.5">
							Several places
						</SegmentedControlItem>
					</SegmentedControl>
				</Part>
				<Part
					title="New 3D models"
					detail={
						way === "blender"
							? "Agents model in Blender. Best for animals, faces and painted textures."
							: way === "code"
								? "Agents write a script that draws the model. Best for blocky styles, props and large maps."
								: "You can decide when the first one is made. The models your game has come along either way."
					}
				>
					<SegmentedControl<ModelWay | "later">
						value={way}
						onValueChange={setWay}
						aria-label={t("New 3D models")}
					>
						<SegmentedControlItem value="later" className="h-7 px-3.5">
							Decide later
						</SegmentedControlItem>
						<SegmentedControlItem
							value="blender"
							disabled={!status || problem !== null}
							title={problem ?? undefined}
							className="h-7 px-3.5"
						>
							{wayNames.blender}
						</SegmentedControlItem>
						<SegmentedControlItem value="code" className="h-7 px-3.5">
							{wayNames.code}
						</SegmentedControlItem>
					</SegmentedControl>
				</Part>
				<Part title="Anything the agent should know">
					<Textarea
						aria-label="Anything the agent should know"
						placeholder="What’s important to you, what may go, what you always wanted to tidy up"
						maxLength={8000}
						value={details}
						onChange={({ target }) => setDetails(target.value)}
						className="min-h-20 rounded-xl"
					/>
				</Part>
			</div>
			<footer className="border-divider flex shrink-0 items-center gap-1 border-t px-5 py-3.5">
				<PreferencePickers
					value={preferences}
					onChange={(change) => setPreferences({ ...preferences, ...change })}
				/>
				{best &&
					(isSuggested ? (
						<span className="text-soft pl-1 text-xs">Suggested</span>
					) : (
						<Button
							variant="ghost"
							className="text-xs"
							onClick={() => setPreferences({ ...preferences, ...SUGGESTED })}
						>
							Use the suggested one
						</Button>
					))}
				<Button
					size="lg"
					className="ml-auto"
					loading={isStarting}
					disabled={!spot || (spot.isTaken && !made.current)}
					onClick={() => void start()}
				>
					Bring it over
				</Button>
			</footer>
		</div>
	);
}

/** Turns a game that was built in Roblox Studio into a Project with files, in order. */
function BringGame() {
	const studios = useStudios();
	const [game, setGame] = React.useState<Game>();
	const [isBusy, setIsBusy] = React.useState(false);
	const canAsk = Boolean(studios?.isInstalled && studios.isSignedIn !== false);
	return (
		<Dialog
			open
			onOpenChange={() => !isBusy && askBringGame(false)}
			title="Bring a game from Roblox"
			isBare
			initialFocus={false}
			className="h-172 w-240 flex-row overflow-hidden rounded-3xl"
		>
			<div
				className={cn(
					"border-divider flex w-80 shrink-0 flex-col gap-3 border-r bg-[#121115] p-4 pt-5",
					isBusy && "pointer-events-none opacity-60",
				)}
			>
				<h2 className="px-1 text-base font-medium">Which game?</h2>
				{canAsk ? (
					<GameList
						className="min-h-0 flex-1"
						chosen={game?.universeId}
						onChoose={({ name, universeId }) => setGame({ name, universeId })}
					/>
				) : (
					<p className="text-muted-foreground flex-1 px-1 text-pretty">
						{studios?.isInstalled
							? "Sign in to Roblox Studio once, and your games show up here."
							: "Install Roblox Studio and sign in, and your games show up here."}
					</p>
				)}
				<Button
					variant="ghost"
					className="h-9 w-full rounded-xl"
					onClick={async () => {
						const file = await attempt(pickPlaceFile(""));
						if (!file) return;
						const name = file.split(/[\\/]/).at(-1) ?? file;
						setGame({ name: name.replace(/\.rbxlx?$/i, ""), file });
					}}
				>
					<Icon icon={OpenFolderIcon} size={15} />
					Choose a place file
				</Button>
			</div>
			{game ? (
				<Setup
					key={game.universeId ?? game.file}
					game={game}
					onBusy={setIsBusy}
					onDone={() => askBringGame(false)}
				/>
			) : (
				<div className="relative flex min-w-0 flex-1 flex-col justify-end overflow-hidden p-8">
					<PixelLight
						active
						sources={[
							{ type: "horizon", x: 0.5 },
							{ type: "pool", x: 0.5, y: 0.4 },
						]}
					/>
					<WorldView
						shape={shapes.project}
						up={0.1}
						zoom={0.72}
						cell={2}
						className="absolute inset-0"
					/>
					<div className="relative flex flex-col gap-1.5">
						<h2 className="text-xl font-medium tracking-tight">
							From Studio into files
						</h2>
						<p className="text-muted-foreground max-w-110 text-pretty">
							An agent takes your game out of Roblox Studio and puts it in
							order: scripts you can find again, checks, tests, a history of
							every change, and a server that cheaters can’t fool.
						</p>
					</div>
				</div>
			)}
		</Dialog>
	);
}

export function BringGameDialog() {
	return useAskedGame() ? <BringGame /> : null;
}
