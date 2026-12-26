import { Button } from "@kubyx-studio/ui/components/button";
import { PixelLight } from "@kubyx-studio/ui/components/pixel-light";
import { WindowControls } from "@kubyx-studio/ui/components/window-controls";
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
import { askBringGame } from "@/lib/bring-game";
import { windowActions } from "@/lib/desktop";
import { changeDraft } from "@/lib/drafts";
import { useOverview, useProject } from "@/lib/overview";
import { DesignDemo, ModelDemo, PlayDemo, SayDemo } from "./demos";
import { FirstProject, OnRoblox, useCanChooseGame } from "./first-project";
import { Helpers, useHelpers } from "./helpers";
import { Choice, Lead, MainButton, Title } from "./parts";
import { WorldView } from "./world-view";

const steps = [
	"hello",
	"say",
	"designs",
	"models",
	"play",
	"helpers",
	"project",
	"roblox",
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
		const to = steps[at] === "roblox" ? "project" : steps[at];
		if (to) go(to);
	};
	// They can also be found a moment after a folder was opened.
	const skipRoblox = React.useEffectEvent(() => go("ready"));
	const isAsked = step === "roblox" && isOnRoblox;
	React.useEffect(() => {
		if (isAsked) skipRoblox();
	}, [isAsked]);
	const choose = (language: Language) => {
		setLanguage(language);
		setChosen(language);
		void attempt(api.settings.change.mutate({ language }));
	};
	const finish = async (wish?: string) => {
		onLeave();
		if (wish && project) changeDraft(`new-${project.id}`, { text: wish });
		await navigate({ to: "/" });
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
		const isPlain = !["project", "roblox", "ready"].includes(step);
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
				: (firstShapes[step] ?? shapes.ready);
	const show = (shape: Shape) => setShown({ step, shape });
	const chapters = steps.filter((one) => one !== "hello" && one !== "roblox");
	const at = chapters.findIndex(
		(one) => one === (step === "roblox" ? "project" : step),
	);

	return (
		<div
			key="steps"
			className="relative flex h-dvh flex-col overflow-hidden bg-[#131216]"
		>
			<PixelLight
				active
				className={cn(
					"transition-opacity duration-[1.6s]",
					isOpening && "opacity-0",
				)}
				motes={50}
				sources={[
					{ type: "horizon", x: isHello ? 0.5 : 0.66 },
					{ type: "pool", x: isHello ? 0.5 : 0.7, y: 0.4 },
					{ type: "beam", x: 0.9, width: 60 },
				]}
			/>
			<WorldView
				shape={shape}
				cell={2}
				scene={step}
				way={ways[step]}
				opening={isOpening ? sign : undefined}
				onOpen={() => setIsOpening(false)}
				right={isHello ? 0 : 0.2}
				up={isHello ? 0.13 : 0.01}
				zoom={isHello ? 1 : 0.9}
				seconds={shown?.step === step ? 1.5 : isHello ? 1.3 : 2.2}
				className="absolute inset-0"
			/>
			{/* Only the top moves the window, so nothing happens to it when someone plays with the cubes. */}
			<div
				data-tauri-drag-region
				className="absolute inset-x-0 top-0 z-10 h-11"
			/>
			<WindowControls
				{...windowActions}
				className="absolute top-0 right-0 z-10"
			/>
			<main
				className={cn(
					"relative flex min-h-0 flex-1 flex-col",
					isHello
						? "items-center justify-end pb-[12vh] text-center"
						: "w-[min(540px,46vw)] justify-center pl-[max(40px,6vw)]",
				)}
			>
				<AnimatePresence mode="popLayout" initial={false} custom={direction}>
					<motion.div
						key={`${step}-${chosen}`}
						exit={{
							opacity: 0,
							x: isHello ? 0 : direction * -40,
							transition: { duration: 0.22, ease: [0.4, 0, 1, 1] },
						}}
						className={cn(
							"welcome-step flex flex-col gap-5",
							isHello && "items-center",
						)}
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
									Shops, inventories and buttons run right here, from their real
									code. You get a few looks to choose from, and comment on
									anything you’d change.
								</Lead>
								<DesignDemo show={show} />
							</>
						)}
						{step === "models" && (
							<>
								<Title>Maps, objects and characters</Title>
								<Lead>
									Agents make them in Blender or with code, and you watch every
									step. Turn a model around, and say what you think of it.
								</Lead>
								<ModelDemo show={show} />
							</>
						)}
						{step === "play" && (
							<>
								<Title>It’s played before you play it</Title>
								<Lead>
									Agents test their work in a hidden Studio. When you play
									yourself, write down what you notice, and they turn it into
									the next piece of work.
								</Lead>
								<PlayDemo />
							</>
						)}
						{step === "helpers" && <Helpers />}
						{step === "project" && (
							<FirstProject
								onBring={() => {
									askBringGame();
									void finish();
								}}
								onDone={(isNew) =>
									go(isNew || isOnRoblox || !canChooseGame ? "ready" : "roblox")
								}
							/>
						)}
						{step === "roblox" && <OnRoblox onDone={next} />}
						{step === "ready" && (
							<Ready
								isLeaving={isLeaving}
								onFinish={(wish) => void finish(wish)}
							/>
						)}
					</motion.div>
				</AnimatePresence>
			</main>
			{!isHello && (
				<footer className="relative flex h-24 shrink-0 items-center gap-2 pr-10 pl-[max(40px,6vw)]">
					<Button variant="ghost" size="lg" className="-ml-4" onClick={back}>
						Back
					</Button>
					{at < chapters.findIndex((one) => one === "project") && (
						<MainButton onClick={next}>Continue</MainButton>
					)}
					{step === "roblox" && (
						<Button variant="secondary" size="lg" onClick={next}>
							Not yet
						</Button>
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
					<ol aria-label="How far you are" className="ml-auto flex gap-1.5">
						{chapters.map((chapter, index) => (
							<li
								key={chapter}
								aria-current={index === at ? "step" : undefined}
								className={cn(
									"size-2 rounded-[2px] transition-colors duration-300",
									index < at
										? "bg-lavender/45"
										: index === at
											? "bg-foreground"
											: "bg-foreground/12",
								)}
							/>
						))}
					</ol>
				</footer>
			)}
		</div>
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

function Ready({
	isLeaving,
	onFinish,
}: {
	isLeaving: boolean;
	onFinish: (wish?: string) => void;
}) {
	const project = useProject();
	const wishes = [
		{
			title: t("Show me around my game"),
			detail: t("An agent looks at it, and tells you what’s there"),
			text: t(
				"Look around in this game, and tell me what’s there, how it’s built, and what you’d do next.",
			),
		},
		{
			title: t("Find an idea with me"),
			detail: t("For a new game, or for the next big thing"),
			text: t(
				"Help me find an idea for this game. Ask me a few questions first, then show me three ideas.",
			),
		},
		{
			title: t("Build something small"),
			detail: t("The quickest way to see how it works"),
			text: t(
				"Build a small island with a shop and two pets in front of it, so I can see how you work.",
			),
		},
	];
	return (
		<>
			<Title>What do we build first?</Title>
			<Lead>
				Take one of these to begin with, or go straight in. You can change every
				word before you send it.
			</Lead>
			<div className="flex w-full max-w-108 flex-col gap-2.5">
				{project &&
					wishes.map(({ title, detail, text }) => (
						<Choice
							key={title}
							title={title}
							detail={detail}
							disabled={isLeaving}
							onClick={() => onFinish(text)}
						/>
					))}
				<MainButton
					className="mt-2 self-start"
					loading={isLeaving}
					onClick={() => onFinish()}
				>
					Go to the app
				</MainButton>
			</div>
		</>
	);
}
