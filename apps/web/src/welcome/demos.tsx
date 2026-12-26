import { Icon } from "@kubyx-studio/ui/components/icon";
import {
	PixelIcon,
	type PixelIconName,
} from "@kubyx-studio/ui/components/pixel-icon";
import { CommentIcon } from "@kubyx-studio/ui/lib/icons";
import { t } from "@kubyx-studio/ui/lib/language";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { prefersReducedMotion } from "@kubyx-studio/ui/lib/ticker";
import { cn } from "@kubyx-studio/ui/lib/utils";
import {
	type PetLook,
	pet,
	type Shape,
	shapes,
} from "@kubyx-studio/viewer/world/shapes";
import * as React from "react";

// Each part of the welcome shows what it talks about. What happens here changes the cubes beside it.

type Show = (shape: Shape) => void;

/** Counts up from 0, one step after the other, and stays at the last. */
function useSteps(times: number[]) {
	const [step, setStep] = React.useState(
		prefersReducedMotion() ? times.length : 0,
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: the times never change.
	React.useEffect(() => {
		if (step >= times.length) return;
		const timer = setTimeout(() => setStep(step + 1), times[step]);
		return () => clearTimeout(timer);
	}, [step]);
	return step;
}

const Row = ({
	name,
	children,
}: {
	name: PixelIconName;
	children: React.ReactNode;
}) => (
	<li className="flex h-7 items-center gap-2.5">
		<PixelIcon name={name} />
		<span
			className={cn(
				"transition-colors duration-300",
				name === "working" ? "text-foreground" : "text-muted-foreground",
			)}
		>
			{children}
		</span>
	</li>
);

/** A wish is typed, and then it's built. */
export function SayDemo({ show }: { show: Show }) {
	const wish = t(
		"Build an island with a pet shop, and two dogs that play in front of it",
	);
	const [letters, setLetters] = React.useState(
		prefersReducedMotion() ? wish.length : 0,
	);
	const isSaid = letters >= wish.length;
	React.useEffect(() => {
		if (isSaid) return;
		const timer = setTimeout(
			() => setLetters(letters + 1),
			letters === 0 ? 900 : 24,
		);
		return () => clearTimeout(timer);
	}, [letters, isSaid]);
	return (
		<div className="flex flex-col gap-4">
			<p className="min-h-16 max-w-100 self-start rounded-[18px] bg-[#2b2a31] px-4 py-2.5 text-sm">
				<span className="sr-only">{wish}</span>
				<span aria-hidden="true">
					{wish.slice(0, letters)}
					{!isSaid && (
						<span className="bg-foreground ml-px inline-block h-[1.05em] w-0.5 translate-y-[0.18em]" />
					)}
				</span>
			</p>
			<div className="h-28">{isSaid && <Building show={show} />}</div>
		</div>
	);
}

function Building({ show }: { show: Show }) {
	const step = useSteps([700, 1900, 1900, 1900]);
	const latest = React.useRef(show);
	latest.current = show;
	React.useEffect(() => {
		const stage = [shapes.land, shapes.garden, shapes.shop, shapes.pets][
			step - 1
		];
		if (stage) latest.current(stage);
		else if (step > 0) latest.current(shapes.pets);
	}, [step]);
	const stateOf = (index: number) =>
		step > index + 1 ? "done" : step === index + 1 ? "working" : "todo";
	const work = [
		t("Raise the island"),
		t("Plant trees and lay a path"),
		t("Build the shop"),
		t("Bring in the dogs"),
	];
	return (
		<ul className="text-sm">
			{work.map((one, index) => (
				<Row
					key={one}
					name={step >= 4 && index === 3 ? "done" : stateOf(index)}
				>
					{one}
				</Row>
			))}
		</ul>
	);
}

/** Three looks of the same menu, to choose one. */
export function DesignDemo({ show }: { show: Show }) {
	const looks = [
		{ name: t("Blue"), color: "#4a6da8", shape: shapes.menu },
		{ name: t("Gold"), color: "#eabf6c", shape: shapes.menuGold },
		{ name: t("Violet"), color: "#a78bda", shape: shapes.menuViolet },
	];
	const [chosen, setChosen] = React.useState(0);
	return (
		<div
			role="radiogroup"
			aria-label={t("Try one")}
			className="flex flex-col gap-2.5"
		>
			<p className="text-muted-foreground text-sm">Try one:</p>
			<div className="flex gap-2">
				{looks.map(({ name, color, shape }, index) => (
					// biome-ignore lint/a11y/useSemanticElements: a picture to choose, not a form.
					<button
						key={name}
						type="button"
						role="radio"
						aria-checked={index === chosen}
						onClick={() => {
							setChosen(index);
							show(shape);
						}}
						className={cn(
							"flex h-10 cursor-pointer items-center gap-2.5 rounded-full bg-[#1f1e24]/90 pr-4 pl-3 text-sm transition-colors duration-150 hover:bg-[#2a2930] aria-checked:bg-[#3a3842]",
							focusRing,
						)}
					>
						<span
							className="size-4 rounded-[5px]"
							style={{ background: color }}
						/>
						{name}
					</button>
				))}
			</div>
		</div>
	);
}

/** Comments that change the pet right away. */
export function ModelDemo({ show }: { show: Show }) {
	const [look, setLook] = React.useState<PetLook>({});
	const wishes: { key: keyof PetLook; text: string }[] = [
		{ key: "hasBigEars", text: t("Bigger ears") },
		{ key: "hasCollar", text: t("Give it a blue collar") },
		{ key: "isGrey", text: t("What if it was grey?") },
	];
	return (
		<div className="flex flex-col items-start gap-2.5">
			<p className="text-muted-foreground text-sm">Say something about it:</p>
			{wishes.map(({ key, text }) => (
				<button
					key={key}
					type="button"
					aria-pressed={Boolean(look[key])}
					onClick={() => {
						const next = { ...look, [key]: !look[key] };
						setLook(next);
						show(pet(next));
					}}
					className={cn(
						"flex h-10 cursor-pointer items-center gap-2.5 rounded-full bg-[#1f1e24]/90 pr-4 pl-3.5 text-sm transition-colors duration-150 hover:bg-[#2a2930] aria-pressed:bg-[#3a3842]",
						focusRing,
					)}
				>
					<Icon icon={CommentIcon} size={15} className="text-soft" />
					{text}
				</button>
			))}
		</div>
	);
}

/** An agent plays, and then the user has something to say. */
export function PlayDemo() {
	const step = useSteps([1300, 1200, 1200, 1400, 900]);
	const work = [
		t("Jump over all platforms"),
		t("Reach the flag"),
		t("Check that the coins are saved"),
	];
	return (
		<div className="flex flex-col gap-4">
			<ul className="text-sm">
				{work.map((one, index) => (
					<Row
						key={one}
						name={
							step > index + 1
								? "done"
								: step === index + 1
									? "working"
									: "todo"
						}
					>
						{one}
					</Row>
				))}
			</ul>
			<p
				className={cn(
					"flex h-10 items-center gap-2.5 self-start rounded-full bg-[#2b2a31] pr-4 pl-3.5 text-sm transition-[opacity,translate] duration-300 will-change-transform",
					step < 5 && "translate-y-2 opacity-0",
				)}
			>
				<Icon icon={CommentIcon} size={15} className="text-soft" />
				The last jump is too far
			</p>
		</div>
	);
}
