import type { ModelWay } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import {
	language as currentLanguage,
	type Language,
	languageNames,
	languageOfPc,
	openedWith,
	setLanguage,
	t,
} from "@kubyx-studio/ui/lib/language";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { prefersReducedMotion } from "@kubyx-studio/ui/lib/ticker";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { greetings, sign } from "@kubyx-studio/viewer/world/greeting";
import { type Shape, shapes, team } from "@kubyx-studio/viewer/world/shapes";
import type { Way } from "@kubyx-studio/viewer/world/world";
import { useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { changeDraft } from "@/lib/drafts";
import { useModels } from "@/lib/models-3d";
import { useOverview, useProject } from "@/lib/overview";
import {
	beginNewProject,
	decideWayLater,
	wayIsKnown,
} from "@/new-project/draft";
import { WayPicker, wayShape } from "@/new-project/way-picker";
import { DesignDemo, ModelDemo, PlayDemo, SayDemo } from "./demos";
import { FirstProject, OnRoblox, useCanChooseGame } from "./first-project";
import { Helpers, useHelpers } from "./helpers";
import { Lead, MainButton, Title } from "./parts";
import { Wishes } from "./ready";
import { Progress, Stage } from "./stage";

const steps = [
	"hello",
	"say",
	"designs",
	"models",
	"play",
	"helpers",
	"project",
	"roblox",
	"way",
	"ready",
] as const;
type Step = (typeof steps)[number];
const STEP = "welcome-step";

/** What the cubes form on the way to each step. */
const ways: Record<Step, Way> = {
	hello: "galaxy",
	say: "tornado",
	designs: "sea",
	models: "globe",
	play: "warp",
	helpers: "helix",
	project: "galaxy",
	roblox: "globe",
	way: "sea",
	ready: "tornado",
};

/** What the cubes are when a step begins. */
const firstShapes: Partial<Record<Step, Shape>> = {
	say: shapes.land,
	designs: shapes.menu,
	models: shapes.model,
	play: shapes.play,
	project: shapes.project,
	roblox: shapes.places,
	ready: shapes.ready,
};

/** The first thing a new user sees: a greeting, what the app can do, and the way to their first game. */
export function Welcome({ children }: { children: React.ReactNode }) {
	const { settings } = useOverview();
	const [isLeaving, setIsLeaving] = React.useState(false);
	const isOpen = !settings.isWelcomed;
	return (
		<>
			{!isOpen && children}
			<AnimatePresence>
				{isOpen && (
					<motion.div
						key="welcome"
						exit={{ opacity: 0, scale: 1.03 }}
						transition={{ duration: 0.45, ease: [0.4, 0, 0.2, 1] }}
						className="fixed inset-0 z-60"
					>
						<Steps isLeaving={isLeaving} onLeave={() => setIsLeaving(true)} />
					</motion.div>
				)}
			</AnimatePresence>
		</>
	);
}

function Steps({
	isLeaving,
	onLeave,
}: {
	isLeaving: boolean;
	onLeave: () => void;
}) {
	const [step, setStep] = React.useState<Step>(() => {
		const saved = sessionStorage.getItem(STEP);
		return steps.find((one) => one === saved) ?? "hello";
	});
	const [direction, setDirection] = React.useState(1);
	const [chosen, setChosen] = React.useState<Language>(currentLanguage);
	const [shown, setShown] = React.useState<{ step: Step; shape: Shape }>();
	const helpers = useHelpers();
	const [hasClaude, hasCodex, hasStudio] = helpers;
	const crew = React.useMemo(
		() => team([hasClaude, hasCodex, hasStudio]),
		[hasClaude, hasCodex, hasStudio],
	);
	const canChooseGame = useCanChooseGame();
	const project = useProject();
	const { places } = useOverview();
	/** The open game's places on Roblox are known, so there's nothing to ask about them. */
	const isOnRoblox = places.some(
		({ projectId, placeId }) => projectId === project?.id && placeId !== null,
	);
	const navigate = useNavigate();
	const isHello = step === "hello";
	// The app's sign comes together, bursts, and becomes the greeting. Only then there are words.
	const [isOpening, setIsOpening] = React.useState(
		() => isHello && !prefersReducedMotion(),
	);

	const go = (to: Step) => {
		setDirection(steps.indexOf(to) > steps.indexOf(step) ? 1 : -1);
		sessionStorage.setItem(STEP, to);
		setStep(to);
	};
	const next = () => {
		const to = steps[steps.indexOf(step) + 1];
		if (to) go(to);
	};
	const back = () => {
		const at = steps.indexOf(step) - 1;
		const to =
			steps[at] === "roblox" || steps[at] === "way" ? "project" : steps[at];
		if (to) go(to);
	};
	// They can also be found a moment after a folder was opened.
	const models = useModels();
	const [asksWay, setAsksWay] = React.useState(false);
	const [modelWay, setModelWay] = React.useState<ModelWay | null>(null);
	const [isSaving, setIsSaving] = React.useState(false);
	const afterRoblox = () => go(asksWay ? "way" : "ready");
	const saveWay = async () => {
		if (!modelWay || !project) return go("ready");
		setIsSaving(true);
		const isDone = await attempt(
			api.model.way
				.mutate({ id: project.id, way: modelWay, learn: false })
				.then(() => true),
		);
		setIsSaving(false);
		if (!isDone) return;
		wayIsKnown(project.id);
		go("ready");
	};
	const skipRoblox = React.useEffectEvent(afterRoblox);
	const isAsked = step === "roblox" && isOnRoblox;
	React.useEffect(() => {
		if (isAsked) skipRoblox();
	}, [isAsked]);
	const choose = (language: Language) => {
		setLanguage(language);
		setChosen(language);
		void attempt(api.settings.change.mutate({ language }));
	};
	const finish = async (wish?: string, to: "/" | "/new" = "/") => {
		onLeave();
		if (wish && project) changeDraft(`new-${project.id}`, { text: wish });
		await navigate({ to });
		const isDone = await attempt(
			api.settings.change
				.mutate({ language: chosen, isWelcomed: true })
				.then(() => true),
		);
		if (!isDone) return;
		sessionStorage.removeItem(STEP);
		// Some texts of the app are only read when it opens.
		if (chosen !== openedWith) setTimeout(() => location.reload(), 400);
	};

	// Enter goes on wherever there's only one way.
	const enter = React.useEffectEvent((event: KeyboardEvent) => {
		const { target, key } = event;
		if (target instanceof HTMLElement && target.closest("button, input, a"))
			return;
		const isPlain = !["project", "roblox", "way", "ready"].includes(step);
		if (key === "Enter" || key === "ArrowRight") {
			if (isPlain) (isHello ? begin : next)();
		} else if (key === "ArrowLeft" && !isHello) back();
	});
	React.useEffect(() => {
		const onKey = (event: KeyboardEvent) => enter(event);
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);
	const begin = () => {
		// Also when it was right from the start.
		choose(chosen);
		next();
	};

	const shape = isHello
		? greetings[chosen]
		: shown?.step === step
			? shown.shape
			: step === "helpers"
				? crew
				: step === "way"
					? wayShape(modelWay)
					: (firstShapes[step] ?? shapes.ready);
	const show = (shape: Shape) => setShown({ step, shape });
	const chapters = steps.filter(
		(one) => one !== "hello" && one !== "roblox" && one !== "way",
	);
	const at = chapters.findIndex(
		(one) => one === (step === "roblox" || step === "way" ? "project" : step),
	);

	return (
		<Stage
			step={step}
			stepKey={`${step}-${chosen}`}
			direction={direction}
			shape={shape}
			way={ways[step]}
			seconds={shown?.step === step ? 1.3 : isHello ? 1.3 : 2.2}
			isCenter={isHello}
			isWide={step === "way"}
			opening={isOpening ? sign : undefined}
			onOpen={() => setIsOpening(false)}
			footer={
				!isHello && (
					<>
						<Button variant="ghost" size="lg" className="-ml-4" onClick={back}>
							Back
						</Button>
						{at < chapters.findIndex((one) => one === "project") && (
							<MainButton onClick={next}>Continue</MainButton>
						)}
						{step === "roblox" && (
							<Button variant="secondary" size="lg" onClick={afterRoblox}>
								Not yet
							</Button>
						)}
						{step === "way" && (
							<>
								<MainButton
									disabled={!modelWay}
									loading={isSaving}
									onClick={() => void saveWay()}
								>
									Continue
								</MainButton>
								<Button
									variant="ghost"
									size="lg"
									onClick={() => {
										if (project) decideWayLater(project.id);
										go("ready");
									}}
								>
									Decide later
								</Button>
							</>
						)}
						{step === "project" && (
							<Button
								variant={project ? "secondary" : "ghost"}
								size="lg"
								onClick={() => go("ready")}
							>
								{project ? "Keep my games and go on" : "Later"}
							</Button>
						)}
						<Progress parts={chapters} at={at} label={t("How far you are")} />
					</>
				)
			}
		>
			{step === "hello" && !isOpening && (
				<Hello chosen={chosen} onChoose={choose} onBegin={begin} />
			)}
			{step === "say" && (
				<>
					<Title>Say it, and it gets built</Title>
					<Lead>
						Write what you want in plain words. Agents plan it, write the
						scripts, and build it in Roblox Studio while you watch.
					</Lead>
					<SayDemo show={show} />
				</>
			)}
			{step === "designs" && (
				<>
					<Title>See menus before they’re in the game</Title>
					<Lead>
						Shops, inventories and buttons run right here, from their real code.
						You get a few looks to choose from, and comment on anything you’d
						change.
					</Lead>
					<DesignDemo show={show} />
				</>
			)}
			{step === "models" && (
				<>
					<Title>Maps, objects and characters</Title>
					<Lead>
						Agents make them in Blender or with code, and you watch every step.
						Turn a model around, and say what you think of it.
					</Lead>
					<ModelDemo show={show} />
				</>
			)}
			{step === "play" && (
				<>
					<Title>It’s played before you play it</Title>
					<Lead>
						Agents test their work in a hidden Studio. When you play yourself,
						write down what you notice, and they turn it into the next piece of
						work.
					</Lead>
					<PlayDemo />
				</>
			)}
			{step === "helpers" && <Helpers />}
			{step === "project" && (
				<FirstProject
					title={t("Your first game")}
					canStay
					onPoint={(shape) => setShown(shape ? { step, shape } : undefined)}
					onBring={() => {
						beginNewProject({ kind: "game", step: "game" });
						void finish(undefined, "/new");
					}}
					onDone={(opened, isNew) => {
						const asks = opened?.asksModelWay ?? models?.way === null;
						setAsksWay(asks);
						go(
							!isNew && !isOnRoblox && canChooseGame
								? "roblox"
								: asks
									? "way"
									: "ready",
						);
					}}
				/>
			)}
			{step === "roblox" && <OnRoblox onDone={afterRoblox} />}
			{step === "way" && (
				<>
					<Title>How should 3D models be made?</Title>
					<Lead>
						Every agent follows this for new models in this game. You can change
						it at any time.
					</Lead>
					<div className="w-full max-w-124">
						<WayPicker
							value={modelWay}
							onChange={setModelWay}
							onPoint={(way) =>
								setShown(way ? { step, shape: wayShape(way) } : undefined)
							}
						/>
					</div>
				</>
			)}
			{step === "ready" && (
				<Wishes isLeaving={isLeaving} onFinish={(wish) => void finish(wish)} />
			)}
		</Stage>
	);
}

function Hello({
	chosen,
	onChoose,
	onBegin,
}: {
	chosen: Language;
	onChoose: (language: Language) => void;
	onBegin: () => void;
}) {
	const own = languageOfPc();
	const all = (Object.keys(languageNames) as Language[]).sort(
		(a, b) => Number(b === own) - Number(a === own),
	);
	return (
		<>
			<div className="welcome-hello flex flex-col items-center gap-3">
				<Title className="text-[calc(46px*var(--text-scale))]">
					Welcome to Kubyx Studio
				</Title>
				<p className="text-muted-foreground text-base">
					Make Roblox games by saying what you want.
				</p>
			</div>
			<div
				role="radiogroup"
				aria-label={t("Language")}
				className="flex rounded-full bg-[#1f1e24]/90 p-1"
			>
				{all.map((language) => (
					// biome-ignore lint/a11y/useSemanticElements: two pills, not a form.
					<button
						key={language}
						type="button"
						role="radio"
						lang={language}
						aria-checked={language === chosen}
						onClick={() => onChoose(language)}
						className={cn(
							"text-muted-foreground aria-checked:text-foreground hover:text-foreground h-9 cursor-pointer rounded-full px-5 text-sm transition-colors duration-150 aria-checked:bg-[#3a3842]",
							focusRing,
						)}
					>
						{languageNames[language]}
					</button>
				))}
			</div>
			<MainButton autoFocus onClick={onBegin} className="mt-1 h-11 px-8">
				Let’s go
			</MainButton>
		</>
	);
}
