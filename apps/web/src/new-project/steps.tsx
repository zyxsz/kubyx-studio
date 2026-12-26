import type { Preferences } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Textarea } from "@kubyx-studio/ui/components/textarea";
import {
	FolderIcon,
	OpenFolderIcon,
	PlaceIcon,
	PlaytestIcon,
	SearchIcon,
} from "@kubyx-studio/ui/lib/icons";
import { t } from "@kubyx-studio/ui/lib/language";
import { type Shape, shapes } from "@kubyx-studio/viewer/world/shapes";
import * as React from "react";
import { GameList } from "@/components/choose-game";
import { PreferencePickers } from "@/components/preference-pickers";
import { api, attempt } from "@/lib/api";
import type { Structure } from "@/lib/bring-game";
import { pickFolder, pickPlaceFile } from "@/lib/desktop";
import { useStudios } from "@/lib/studios";
import { Choice, Lead, Title } from "@/welcome/parts";
import { changeNewProject, type Draft, type Game } from "./draft";

type Show = (shape: Shape | null) => void;

/** A path, where the end says most. So the beginning is what's cut. */
function Path({
	path,
	children,
}: {
	path: string;
	children?: React.ReactNode;
}) {
	return (
		<div className="flex w-full max-w-108 flex-col gap-1.5 rounded-2xl bg-[#1f1e24]/90 px-4 py-3">
			<p className="flex min-w-0 items-center gap-3 text-sm">
				<Icon icon={FolderIcon} size={16} className="text-soft shrink-0" />
				<span className="min-w-0 truncate" dir="rtl" title={path}>
					<bdi dir="ltr">{path}</bdi>
				</span>
			</p>
			{children}
		</div>
	);
}

export function WhichGame({ onChoose }: { onChoose: (game: Game) => void }) {
	const studios = useStudios();
	const canAsk = Boolean(studios?.isInstalled && studios.isSignedIn !== false);
	return (
		<>
			<Title>Which game?</Title>
			<Lead>
				An agent copies it into files and puts them in order. Your game on
				Roblox stays as it is.
			</Lead>
			<div className="flex w-full max-w-108 flex-col gap-2 rounded-3xl bg-[#1b1a1f]/95 p-4">
				{canAsk ? (
					<GameList
						className="h-[min(320px,34vh)]"
						onChoose={({ name, universeId }) => onChoose({ name, universeId })}
					/>
				) : (
					<p className="text-muted-foreground px-1 py-4 text-pretty">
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
						onChoose({ name: name.replace(/\.rbxlx?$/i, ""), file });
					}}
				>
					<Icon icon={OpenFolderIcon} size={15} />
					Choose a place file
				</Button>
			</div>
		</>
	);
}

export type Spot = { path: string; isTaken: boolean };

export function Where({
	game,
	spot,
}: {
	game: string;
	spot: Spot | undefined;
}) {
	return (
		<>
			<Title>Where should it go?</Title>
			<Lead>
				“{game}” gets a folder of its own, with its scripts, tests and
				everything agents make for it.
			</Lead>
			<Path path={spot?.path ?? "…"}>
				{spot?.isTaken && (
					<p className="text-warning pl-7 text-xs">
						There’s something in this folder already. Choose another one.
					</p>
				)}
			</Path>
			<Button
				variant="secondary"
				size="lg"
				className="self-start"
				onClick={async () => {
					const path = await attempt(
						pickFolder(t("Where the new project goes")),
					);
					if (path) changeNewProject({ folder: path });
				}}
			>
				Choose another place
			</Button>
		</>
	);
}

export function Old({ old }: Pick<Draft, "old">) {
	const [isLooking, setIsLooking] = React.useState(false);
	const choose = async () => {
		const path = await attempt(
			pickFolder(t("The folder you worked in until now")),
		);
		if (!path) return;
		setIsLooking(true);
		const found = await attempt(api.project.lookAt.query({ path }));
		setIsLooking(false);
		if (found) changeNewProject({ old: found });
	};
	const loose = old?.scratch.reduce((sum, { files }) => sum + files, 0) ?? 0;
	const found =
		old &&
		[
			old.notes > 0 &&
				`${old.notes} ${old.notes === 1 ? "note" : "notes"} from Claude`,
			old.instructions.length > 0 && t("instructions for agents"),
			old.scripts > 0 &&
				`${old.scripts} ${old.scripts === 1 ? "script" : "scripts"}`,
			old.skills > 0 &&
				`${old.skills} ${old.skills === 1 ? "skill" : "skills"}`,
			old.places > 0 &&
				`${old.places} ${old.places === 1 ? "place file" : "place files"}`,
			loose > 0 && `${loose} things agents wrote for a while`,
		].filter((part) => typeof part === "string");
	return (
		<>
			<Title>Did agents already help you?</Title>
			<Lead>
				If you worked on it in a folder until now, their notes and scripts come
				along, in order. The folder itself stays as it is.
			</Lead>
			{old && found ? (
				<>
					<Path path={old.path}>
						{found.length > 0 ? (
							<ul className="flex flex-wrap gap-1.5 pt-1 pl-7">
								{found.map((part) => (
									<li
										key={part}
										className="bg-foreground/8 rounded-lg px-2.5 py-1 text-xs"
									>
										{part}
									</li>
								))}
							</ul>
						) : (
							<p className="text-muted-foreground pl-7 text-xs">
								Nothing an agent could take along was found.
							</p>
						)}
					</Path>
					<div className="flex gap-2">
						<Button
							variant="secondary"
							size="lg"
							loading={isLooking}
							onClick={() => void choose()}
						>
							Choose another one
						</Button>
						<Button
							variant="ghost"
							size="lg"
							onClick={() => changeNewProject({ old: null })}
						>
							Remove
						</Button>
					</div>
				</>
			) : (
				<div className="w-full max-w-108">
					<Choice
						title="Choose the folder"
						detail="Notes, scripts for the map, instructions, and what agents wrote on the way"
						disabled={isLooking}
						media={<Icon icon={OpenFolderIcon} size={18} />}
						onClick={() => void choose()}
					/>
				</div>
			)}
		</>
	);
}

const structures: {
	value: Structure;
	title: string;
	detail: string;
	icon: typeof FolderIcon;
	shape: Shape;
}[] = [
	{
		value: "ask",
		title: t("Suggest one to me"),
		detail: t("The agent looks at the game first"),
		icon: SearchIcon,
		shape: shapes.project,
	},
	{
		value: "single",
		title: t("One place"),
		detail: t("All of its code in one folder"),
		icon: PlaytestIcon,
		shape: shapes.pets,
	},
	{
		value: "several",
		title: t("Several places"),
		detail: t(
			"Such as a lobby and a dungeon. What they share is there only once",
		),
		icon: PlaceIcon,
		shape: shapes.places,
	},
];

export const structureShape = (structure: Structure) =>
	structures.find(({ value }) => value === structure)?.shape ?? shapes.project;

export function Structures({
	structure,
	show,
}: Pick<Draft, "structure"> & { show: Show }) {
	return (
		<>
			<Title>How is the game built up?</Title>
			<Lead>
				A game on Roblox can be one place, or several that players travel
				between.
			</Lead>
			<div
				role="radiogroup"
				aria-label={t("Structure")}
				className="flex w-full max-w-108 flex-col gap-2.5"
			>
				{structures.map(({ value, title, detail, icon, shape }) => (
					<Choice
						key={value}
						role="radio"
						aria-checked={structure === value}
						title={title}
						detail={detail}
						isChosen={structure === value}
						media={<Icon icon={icon} size={18} />}
						onPointerEnter={() => show(shape)}
						onPointerLeave={() => show(null)}
						onClick={() => changeNewProject({ structure: value })}
					/>
				))}
			</div>
		</>
	);
}

export function Agent({
	details,
	preferences,
	onChange,
	suggestion,
}: Pick<Draft, "details"> & {
	preferences: Preferences;
	onChange: (change: Partial<Preferences>) => void;
	/** The one that's best for this, if the user has it. */
	suggestion: Pick<Preferences, "model" | "effort"> | null;
}) {
	const isSuggested =
		preferences.model === suggestion?.model &&
		preferences.effort === suggestion.effort;
	return (
		<>
			<Title>Who does it?</Title>
			<Lead>
				It reads the whole game, asks you a few things once, and then moves it
				piece by piece. You can watch, and stop it at any time.
			</Lead>
			<div className="flex w-full max-w-108 flex-col gap-3 rounded-3xl bg-[#1b1a1f]/95 p-4">
				<Textarea
					aria-label="Anything the agent should know"
					placeholder="Anything it should know? What’s important to you, what may go, what you always wanted to tidy up"
					maxLength={8000}
					value={details}
					onChange={({ target }) => changeNewProject({ details: target.value })}
					className="max-h-[28vh] min-h-28 rounded-xl"
				/>
				<div className="flex flex-wrap items-center gap-1">
					<PreferencePickers value={preferences} onChange={onChange} />
					{suggestion &&
						(isSuggested ? (
							<span className="text-soft pl-1 text-xs">Suggested</span>
						) : (
							<Button
								variant="ghost"
								className="text-xs"
								onClick={() => onChange(suggestion)}
							>
								Use the suggested one
							</Button>
						))}
				</div>
			</div>
		</>
	);
}
