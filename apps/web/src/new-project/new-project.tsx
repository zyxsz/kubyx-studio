import type { Preferences } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { t } from "@kubyx-studio/ui/lib/language";
import { type Shape, shapes, team } from "@kubyx-studio/viewer/world/shapes";
import type { Way } from "@kubyx-studio/viewer/world/world";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { toWish } from "@/lib/bring-game";
import { changeDraft } from "@/lib/drafts";
import { useModels } from "@/lib/models-3d";
import { useActiveModels, useOverview, useProject } from "@/lib/overview";
import { tellAboutNotes } from "@/lib/use-open-project";
import {
	FirstProject,
	OnRoblox,
	useCanChooseGame,
} from "@/welcome/first-project";
import { Lead, MainButton, Title } from "@/welcome/parts";
import { Wishes } from "@/welcome/ready";
import { Progress, Stage } from "@/welcome/stage";
import {
	beginNewProject,
	changeNewProject,
	decideWayLater,
	isWaySettled,
	paths,
	type Step,
	useNewProject,
	wayIsKnown,
} from "./draft";
import {
	Agent,
	Old,
	type Spot,
	Structures,
	structureShape,
	Where,
	WhichGame,
} from "./steps";
import { LearnSwitch, WayPicker, wayShape } from "./way-picker";

/** The best one for reading a whole game and putting it in order. */
const SUGGESTED = { model: "claude-opus-5-6", effort: "high" } as const;

const everyone = team({
	claude: true,
	codex: true,
	gemini: true,
	studio: true,
});
const stepShapes: Record<Step, Shape> = {
	start: shapes.project,
	roblox: shapes.places,
	game: shapes.places,
	where: shapes.folder,
	old: shapes.memory,
	structure: shapes.project,
	way: shapes.either,
	agent: everyone,
	ready: shapes.ready,
};
const flights: Record<Step, Way> = {
	start: "galaxy",
	roblox: "globe",
	game: "globe",
	where: "sea",
	old: "helix",
	structure: "warp",
	way: "tornado",
	agent: "galaxy",
	ready: "tornado",
};

/** Without pictures in it, because not every tool can handle those in the name of a folder. */
const toFolderName = (name: string) =>
	name
		.replace(/\p{Extended_Pictographic}|\u200d|\ufe0f/gu, "")
		.replace(/\[[^\]]*\]/g, "")
		.replace(/\s+/g, " ")
		.trim() ||
	name.trim() ||
	"game";

/** After the page is gone, so nobody sees it begin again. */
const forgetSoon = () =>
	setTimeout(() => {
		if (location.pathname !== "/new") beginNewProject();
	}, 600);

/** Where the folder of a new game would be. */
function useSpot(name: string | undefined, folder: string | null) {
	const [spot, setSpot] = React.useState<Spot>();
	React.useEffect(() => {
		if (!name) return;
		let isGone = false;
		void api.project.spot
			.query({ name: toFolderName(name), folder: folder ?? undefined })
			.then(
				(found) => !isGone && setSpot(found),
				() => {},
			);
		return () => {
			isGone = true;
		};
	}, [name, folder]);
	return spot;
}

/** Adds a game to the app, one question after the other. It's a page of its own, and stays where it was when the app closes. */
export function NewProject() {
	const draft = useNewProject();
	const { kind, step, project, game, folder, old, structure, way } = draft;
	const navigate = useNavigate();
	const { settings, places, projects } = useOverview();
	const models = useActiveModels();
	const canChooseGame = useCanChooseGame();
	const [direction, setDirection] = React.useState(1);
	const [pointed, setPointed] = React.useState<{ step: Step; shape: Shape }>();
	const [isBusy, setIsBusy] = React.useState(false);
	const [learns, setLearns] = React.useState<boolean>();
	const spot = useSpot(game?.name, folder);

	const best = models.some(({ id }) => id === SUGGESTED.model)
		? SUGGESTED
		: null;
	const [chosen, setChosen] = React.useState<Partial<Preferences>>({});
	const preferences: Preferences = {
		model: best?.model ?? settings.model,
		effort: best?.effort ?? settings.effort,
		accessMode: settings.accessMode,
		fast: false,
		...chosen,
	};

	// Only a game that already has something in its folder can teach an agent how its models are made.
	const path = project?.path;
	const [hasScripts, setHasScripts] = React.useState(false);
	React.useEffect(() => {
		if (step !== "way" || kind === "new" || kind === "game" || !path) return;
		let isGone = false;
		void api.project.lookAt.query({ path }).then(
			({ scripts, files }) =>
				!isGone && setHasScripts(scripts > 0 || files > 20),
			() => {},
		);
		return () => {
			isGone = true;
		};
	}, [step, kind, path]);
	const isLearning = learns ?? hasScripts;

	/** Its places on Roblox are known, so there's nothing to ask about them. */
	const isOnRoblox = places.some(
		({ projectId, placeId }) => projectId === project?.id && placeId !== null,
	);
	const steps = paths[kind].filter(
		(one) =>
			(one !== "roblox" || (canChooseGame && !isOnRoblox)) &&
			(one !== "way" || kind === "game" || !draft.hasWay),
	);
	const at = Math.max(0, steps.indexOf(step));
	const show = (shape: Shape | null) =>
		setPointed(shape ? { step, shape } : undefined);
	const go = (to: Step) => {
		setDirection(paths[kind].indexOf(to) >= paths[kind].indexOf(step) ? 1 : -1);
		setPointed(undefined);
		changeNewProject({ step: to });
	};
	const hasLeft = React.useRef(false);
	const leave = async (wish?: string) => {
		if (hasLeft.current) return;
		hasLeft.current = true;
		if (wish && project) changeDraft(`new-${project.id}`, { text: wish });
		await navigate({ to: (draft.back ?? "/") as "/" });
		if (project && draft.newNotes > 0) {
			tellAboutNotes({ name: project.name, newNotes: draft.newNotes }, () =>
				navigate({ to: "/memory" }),
			);
		}
		forgetSoon();
	};
	const next = () => {
		const to = steps[at + 1];
		if (to) go(to);
		else void leave();
	};
	const back = () => {
		const to = steps[at - 1];
		if (to) go(to);
	};
	// They can also be found a moment after a folder was opened.
	const skipRoblox = React.useEffectEvent(() =>
		go(draft.hasWay ? "ready" : "way"),
	);
	const isKnown = step === "roblox" && (isOnRoblox || !canChooseGame);
	React.useEffect(() => {
		if (isKnown) skipRoblox();
	}, [isKnown]);

	// Someone answered meanwhile, such as this page right before the app closed.
	const open = useProject();
	const all = useModels();
	const isAnswered =
		kind === "way" &&
		open?.id === project?.id &&
		all !== null &&
		all.way !== null;
	const goHome = React.useEffectEvent(() => void leave());
	React.useEffect(() => {
		if (isAnswered) goHome();
	}, [isAnswered]);

	const saveWay = async () => {
		if (kind === "game" || !project) return next();
		if (!way) return;
		setIsBusy(true);
		const done = await attempt(
			api.model.way.mutate({ id: project.id, way, learn: isLearning }),
		);
		setIsBusy(false);
		if (!done) return;
		wayIsKnown(project.id);
		if (done.threadId) {
			const { threadId } = done;
			notify({
				title: "An agent looks at how models are made here",
				description: "It writes down what the next one needs to know.",
				action: {
					label: "Watch it",
					onClick: () =>
						void navigate({ to: "/threads/$threadId", params: { threadId } }),
				},
			});
		}
		next();
	};
	const decideLater = () => {
		if (project) decideWayLater(project.id);
		changeNewProject({ way: null });
		next();
	};
	const bring = async () => {
		if (!game) return;
		setIsBusy(true);
		const thread = await attempt(
			(async () => {
				// If something went wrong after it was made, it's still there.
				const made =
					project ??
					(await api.project.create.mutate({
						name: toFolderName(game.name),
						folder: folder ?? undefined,
					}));
				changeNewProject({
					project: { id: made.id, name: made.name, path: made.path },
				});
				await api.place.add.mutate({
					projectId: made.id,
					universeId: game.universeId,
					file: game.file,
				});
				if (way) {
					await api.model.way.mutate({ id: made.id, way, learn: false });
					wayIsKnown(made.id);
				} else decideWayLater(made.id);
				return api.thread.start.mutate({
					projectId: made.id,
					text: toWish({
						game: game.name,
						structure,
						way,
						old,
						details: draft.details,
					}),
					images: [],
					agent: settings.agent,
					isOnce: true,
					...preferences,
				});
			})(),
		);
		setIsBusy(false);
		if (!thread) return;
		await navigate({
			to: "/threads/$threadId",
			params: { threadId: thread.id },
		});
		forgetSoon();
	};

	const shape =
		pointed?.step === step
			? pointed.shape
			: step === "way"
				? wayShape(way)
				: step === "structure"
					? structureShape(structure)
					: stepShapes[step];
	const isTaken = Boolean(spot?.isTaken && !project);
	return (
		<Stage
			step={step}
			direction={direction}
			shape={shape}
			way={flights[step]}
			seconds={pointed || (step === "way" && way) ? 1.1 : 2}
			isWide={step === "way"}
			footer={
				<>
					{at > 0 && (
						<Button
							variant="ghost"
							size="lg"
							className="-ml-4"
							disabled={isBusy}
							onClick={back}
						>
							Back
						</Button>
					)}
					{step === "start" && projects.length > 0 && (
						<Button
							variant="ghost"
							size="lg"
							className="-ml-4"
							onClick={() => void leave()}
						>
							Cancel
						</Button>
					)}
					{step === "where" && (
						<MainButton disabled={!spot || isTaken} onClick={next}>
							Continue
						</MainButton>
					)}
					{step === "structure" && (
						<MainButton onClick={next}>Continue</MainButton>
					)}
					{step === "old" &&
						(old ? (
							<MainButton onClick={next}>Continue</MainButton>
						) : (
							<Button variant="secondary" size="lg" onClick={next}>
								No, there’s none
							</Button>
						))}
					{step === "roblox" && (
						<Button variant="secondary" size="lg" onClick={next}>
							Not yet
						</Button>
					)}
					{step === "way" && (
						<>
							<MainButton
								disabled={!way}
								loading={isBusy}
								onClick={() => void saveWay()}
							>
								Continue
							</MainButton>
							<Button
								variant="ghost"
								size="lg"
								disabled={isBusy}
								onClick={decideLater}
							>
								Decide later
							</Button>
						</>
					)}
					{step === "agent" && (
						<MainButton
							loading={isBusy}
							disabled={isTaken}
							onClick={() => void bring()}
						>
							Bring it over
						</MainButton>
					)}
					{steps.length > 1 && (
						<Progress parts={steps} at={at} label={t("How far you are")} />
					)}
				</>
			}
		>
			{step === "start" && (
				<FirstProject
					title={t("Add a game")}
					onPoint={show}
					onDone={(opened, isNew) => {
						if (!opened) return;
						// One the app knows already has nothing left to ask.
						if (opened.isBack || projects.some(({ id }) => id === opened.id)) {
							if (opened.isBack) {
								notify({
									kind: "success",
									title: `“${opened.name}” is back`,
									description: "With its Threads, issues and playtests.",
								});
							}
							void navigate({ to: "/" });
							forgetSoon();
							return;
						}
						const { id, name, path, asksModelWay, newNotes } = opened;
						setDirection(1);
						setPointed(undefined);
						changeNewProject({
							kind: isNew ? "new" : "folder",
							project: { id, name, path },
							hasWay: !asksModelWay,
							newNotes,
							way: null,
							step: isNew ? (asksModelWay ? "way" : "ready") : "roblox",
						});
					}}
					onBring={() => {
						setPointed(undefined);
						changeNewProject({ kind: "game", step: "game", project: null });
					}}
				/>
			)}
			{step === "roblox" && <OnRoblox onDone={next} />}
			{step === "game" && (
				<WhichGame
					onChoose={(game) => {
						changeNewProject({ game, project: null });
						go("where");
					}}
				/>
			)}
			{step === "where" && <Where game={game?.name ?? ""} spot={spot} />}
			{step === "old" && <Old old={old} />}
			{step === "structure" && <Structures structure={structure} show={show} />}
			{step === "way" && (
				<>
					<Title>How should 3D models be made?</Title>
					<Lead>
						{kind === "way"
							? `“${project?.name ?? ""}” has no answer yet. Every agent follows it for new models, and you can change it at any time.`
							: "Every agent follows this for new models in this game. You can change it at any time."}
					</Lead>
					<div className="flex w-full max-w-124 flex-col gap-4">
						<WayPicker
							value={way}
							onChange={(way) => changeNewProject({ way })}
							onPoint={(way) => show(way && wayShape(way))}
						/>
						{hasScripts && (
							<LearnSwitch checked={isLearning} onChange={setLearns} />
						)}
					</div>
				</>
			)}
			{step === "agent" && (
				<Agent
					details={draft.details}
					preferences={preferences}
					onChange={(change) => setChosen({ ...chosen, ...change })}
					suggestion={best}
				/>
			)}
			{step === "ready" && (
				<Wishes isLeaving={isBusy} onFinish={(wish) => void leave(wish)} />
			)}
		</Stage>
	);
}

/** Asks how the open Project makes its 3D models, for as long as nobody answered: also after the app was closed. */
export function AskForWay({ isOff }: { isOff: boolean }) {
	const project = useProject();
	const all = useModels();
	const navigate = useNavigate();
	const isOpen =
		!isOff &&
		project !== undefined &&
		all !== null &&
		all.way === null &&
		!isWaySettled(project.id);
	const ask = React.useEffectEvent(() => {
		if (!project) return;
		const { id, name, path } = project;
		beginNewProject({ kind: "way", step: "way", project: { id, name, path } });
		void navigate({ to: "/new" });
	});
	React.useEffect(() => {
		if (isOpen) ask();
	}, [isOpen]);
	return null;
}
