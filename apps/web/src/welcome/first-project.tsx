import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Input } from "@kubyx-studio/ui/components/input";
import { Spinner } from "@kubyx-studio/ui/components/spinner";
import {
	FolderIcon,
	NewProjectIcon,
	OpenFolderIcon,
	PlaytestIcon,
} from "@kubyx-studio/ui/lib/icons";
import * as React from "react";
import { ChooseGame } from "@/components/choose-game";
import { api, attempt } from "@/lib/api";
import { pickFolder } from "@/lib/desktop";
import { askModelWay } from "@/lib/model-way";
import { useProject } from "@/lib/overview";
import { useStudios } from "@/lib/studios";
import { Choice, Lead, MainButton, Title } from "./parts";

type Opened = Awaited<ReturnType<typeof api.project.open.mutate>>;
/** How its 3D models are made is the first question in the app, once the welcome is over. */
function askLater({ id: projectId, name, hasFiles, asksModelWay }: Opened) {
	if (asksModelWay) askModelWay({ projectId, name, way: null, hasFiles });
}

/** Opens a game the user has, or makes the folder for a new one. */
export function FirstProject({
	onDone,
	onBring,
}: {
	onDone: (isNew: boolean) => void;
	/** The app opens, and asks which game. */
	onBring: () => void;
}) {
	const project = useProject();
	const [isNew, setIsNew] = React.useState(false);
	const [name, setName] = React.useState("");
	const [folder, setFolder] = React.useState<string>();
	const [home, setHome] = React.useState("");
	const [busy, setBusy] = React.useState<"open" | "new">();
	React.useEffect(() => {
		void api.project.home.query().then(setHome, () => {});
	}, []);
	const open = async () => {
		const path = await attempt(pickFolder());
		if (!path) return;
		setBusy("open");
		const opened = await attempt(api.project.open.mutate({ path }));
		setBusy(undefined);
		if (!opened) return;
		askLater(opened);
		onDone(false);
	};
	const create = async () => {
		setBusy("new");
		const made = await attempt(api.project.create.mutate({ name, folder }));
		setBusy(undefined);
		if (!made) return;
		askLater(made);
		onDone(true);
	};
	return (
		<>
			<Title>Your first game</Title>
			<Lead>
				Every game has a folder on your PC. Everything the agents make for it
				goes in there, and it stays yours.
			</Lead>
			<div className="flex w-full max-w-108 flex-col gap-2.5">
				{project && (
					<Choice
						title={project.name}
						detail="It’s open already. Go on with it."
						media={<Icon icon={FolderIcon} size={18} />}
						onClick={() => onDone(false)}
					/>
				)}
				<Choice
					title="I have a game"
					detail="Choose its folder, such as one with a Rojo project"
					disabled={busy !== undefined}
					media={
						busy === "open" ? (
							<Spinner />
						) : (
							<Icon icon={OpenFolderIcon} size={18} />
						)
					}
					onClick={() => void open()}
				/>
				<Choice
					title="Start a new one"
					detail="An empty folder, ready for your idea"
					isChosen={isNew}
					aria-expanded={isNew}
					disabled={busy !== undefined}
					media={<Icon icon={NewProjectIcon} size={18} />}
					onClick={() => setIsNew(!isNew)}
				/>
				<Choice
					title="Bring one from Roblox"
					detail="Built in Studio until now? An agent copies it into files, and puts them in order"
					disabled={busy !== undefined}
					media={<Icon icon={PlaytestIcon} size={18} />}
					onClick={onBring}
				/>
				{isNew && (
					<form
						className="animate-in fade-in flex flex-col gap-2 px-1 pt-1 duration-200"
						onSubmit={(event) => {
							event.preventDefault();
							if (name.trim()) void create();
						}}
					>
						<div className="flex gap-2">
							<Input
								autoFocus
								aria-label="Name of the game"
								placeholder="What’s it called?"
								maxLength={60}
								value={name}
								onChange={({ target }) => setName(target.value)}
								className="h-10 flex-1"
							/>
							<MainButton
								type="submit"
								loading={busy === "new"}
								disabled={!name.trim()}
							>
								Create it
							</MainButton>
						</div>
						<p className="text-soft flex items-center gap-1.5 text-xs">
							<span className="min-w-0 truncate" title={folder ?? home}>
								{folder ?? home}
							</span>
							<Button
								type="button"
								variant="ghost"
								size="sm"
								onClick={async () => {
									const path = await attempt(pickFolder());
									if (path) setFolder(path);
								}}
							>
								Change
							</Button>
						</p>
					</form>
				)}
			</div>
		</>
	);
}

/** Whether Studio can say which games the user has. */
export const useCanChooseGame = () => {
	const studios = useStudios();
	return Boolean(studios?.isInstalled && studios.isSignedIn !== false);
};

/** Connects the folder with the game on Roblox. */
export function OnRoblox({ onDone }: { onDone: () => void }) {
	const project = useProject();
	if (!project) return null;
	return (
		<>
			<Title>Is it on Roblox already?</Title>
			<Lead>
				Then choose it, and the agents know its places. You can also do this
				later, on the Places page.
			</Lead>
			<div className="w-full max-w-108 rounded-3xl bg-[#1b1a1f]/95 p-4">
				<ChooseGame projectId={project.id} onDone={onDone} />
			</div>
		</>
	);
}
