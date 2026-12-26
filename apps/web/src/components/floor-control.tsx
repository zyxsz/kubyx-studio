import type { ModelPace, ModelSize } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@kubyx-studio/ui/components/dropdown-menu";
import { Icon } from "@kubyx-studio/ui/components/icon";
import {
	ArrowDownIcon,
	CheckIcon,
	EditIcon,
	SizeIcon,
	TreadmillIcon,
} from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

/** How fast the floor and the animation go right now. Without a title, the user set it. */
export type Tuned = { title: string | null; speed: number; rate: number };

const round = (value: number, to = 10) => Math.round(value * to) / to;

/** A number to type, or to change with the arrow keys. */
function NumberField({
	label,
	value,
	step,
	most,
	digits,
	onChange,
}: {
	label: string;
	value: number;
	step: number;
	most: number;
	/** 10 keeps one digit, and 100 two. */
	digits: number;
	onChange: (value: number) => void;
}) {
	const shown = String(round(value, digits));
	const [text, setText] = React.useState(shown);
	React.useEffect(() => setText(shown), [shown]);
	const save = () => {
		const next = Number(text.replace(",", "."));
		if (text.trim() && Number.isFinite(next) && next >= 0 && next <= most) {
			// Leaving it as it was isn't a change.
			if (text !== shown) onChange(next);
		} else setText(shown);
	};
	return (
		<input
			aria-label={label}
			title={label}
			inputMode="decimal"
			value={text}
			onChange={({ target }) => setText(target.value)}
			onFocus={({ target }) => target.select()}
			onBlur={save}
			onKeyDown={(event) => {
				if (event.key === "Enter") event.currentTarget.blur();
				const by = { ArrowUp: step, ArrowDown: -step }[event.key];
				if (!by) return;
				event.preventDefault();
				onChange(Math.min(most, Math.max(0, round(value + by, digits))));
			}}
			className="bg-foreground/8 focus:bg-foreground/12 h-5.5 w-11 shrink-0 rounded-md text-center tabular-nums outline-none"
		/>
	);
}

type Mark = "good" | "changes" | undefined;

export function PaceMark({ mark }: { mark: Mark }) {
	return mark ? (
		<Icon
			icon={mark === "good" ? CheckIcon : EditIcon}
			size={12}
			className={cn(
				"shrink-0",
				mark === "good" ? "text-success" : "text-warning",
			)}
		/>
	) : null;
}

/** All paces in one button, so they never cover the model. */
function PaceMenu({
	paces,
	title,
	markOf,
	onChoose,
}: {
	paces: ModelPace[];
	title: string | null;
	markOf: (pace: string) => Mark;
	onChoose: (pace: ModelPace) => void;
}) {
	return (
		<DropdownMenu modal={false}>
			<DropdownMenuTrigger
				render={
					<Button
						variant="ghost"
						aria-label="Pace"
						className="h-6 min-w-0 shrink gap-1.5 px-2 text-xs"
					/>
				}
			>
				<PaceMark mark={title === null ? undefined : markOf(title)} />
				<span className="max-w-52 min-w-0 truncate">
					{title ?? "Your own pace"}
				</span>
				<Icon icon={ArrowDownIcon} size={12} className="text-soft shrink-0" />
			</DropdownMenuTrigger>
			<DropdownMenuContent side="top" className="max-w-80">
				<DropdownMenuRadioGroup
					value={title ?? ""}
					onValueChange={(next) => {
						const pace = paces.find((one) => one.title === next);
						if (pace) onChoose(pace);
					}}
				>
					{paces.map((pace) => (
						<DropdownMenuRadioItem
							key={pace.title}
							value={pace.title}
							detail={`${round(pace.speed)} studs/s · animation ${round(pace.rate, 100)}×`}
						>
							<span className="flex items-center gap-1.5">
								{pace.title}
								<PaceMark mark={markOf(pace.title)} />
							</span>
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

/** How large the game shows it. Its paces follow. */
export function SizeMenu({
	sizes,
	size,
	height,
	markOf,
	onChoose,
}: {
	sizes: ModelSize[];
	size: ModelSize;
	/** In studs, the way it was made. */
	height: number | null;
	markOf: (size: string) => Mark;
	onChoose: (size: string) => void;
}) {
	return (
		<DropdownMenu modal={false}>
			<DropdownMenuTrigger
				render={
					<Button
						variant="ghost"
						aria-label="Size"
						title="How large the game shows it"
						className="h-6 shrink-0 gap-1.5 px-2 text-xs"
					/>
				}
			>
				<Icon icon={SizeIcon} size={13} className="text-soft shrink-0" />
				<span className="max-w-24 truncate">{size.title}</span>
				<Icon icon={ArrowDownIcon} size={12} className="text-soft shrink-0" />
			</DropdownMenuTrigger>
			<DropdownMenuContent side="top">
				<DropdownMenuRadioGroup value={size.title} onValueChange={onChoose}>
					{sizes.map(({ title, scale }) => (
						<DropdownMenuRadioItem
							key={title}
							value={title}
							detail={`${round(scale, 100)}×${height ? ` · ${round(height * scale)} studs tall` : ""}`}
						>
							<span className="flex items-center gap-1.5">
								{title}
								<PaceMark mark={markOf(title)} />
							</span>
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

/** Up to this many letters fit side by side. */
const SIDE_BY_SIDE = 36;

/**
 * Lets the floor move under an animation as fast as the character does in the game, so a foot that slides shows. An agent can
 * offer several paces, each with its own speed of the floor and of the animation.
 */
export function FloorControl({
	isOn,
	paces,
	tuned: { title, speed, rate },
	feet,
	markOf,
	isNarrow = false,
	size,
	onToggle,
	onTune,
}: {
	/** Everything on one line, beside a Thread. */
	isNarrow?: boolean;
	isOn: boolean;
	paces: ModelPace[];
	tuned: Tuned;
	/** How fast the feet go while the animation plays normally, or null when that can't be told. */
	feet: number | null;
	markOf: (pace: string) => Mark;
	/** Chooses the size, when it has several. */
	size?: React.ReactNode;
	onToggle: (isOn: boolean) => void;
	onTune: (tuned: Tuned) => void;
}) {
	const fits = feet === null ? null : feet * rate;
	const isApart =
		fits !== null && speed > 0 && Math.abs(speed - fits) > fits * 0.1;
	const isMenu =
		isNarrow ||
		paces.reduce((sum, { title }) => sum + title.length, 0) > SIDE_BY_SIDE;
	const link = cn(
		"text-warning hover:bg-hover cursor-pointer rounded-full px-1.5 py-0.5 whitespace-nowrap tabular-nums transition-colors duration-100",
		focusRing,
	);
	return (
		<div
			data-slot="floor-control"
			className="flex max-w-full flex-col items-start gap-1.5 text-xs"
		>
			{paces.length > 0 && !isMenu && (
				<div
					role="radiogroup"
					aria-label="Pace"
					className="inset-ring-border flex max-w-full flex-wrap gap-0.5 rounded-2xl bg-[#1c1b20] p-1 inset-ring"
				>
					{paces.map((pace) => {
						const mark = markOf(pace.title);
						return (
							// biome-ignore lint/a11y/useSemanticElements: it's a button that looks like a tab.
							<button
								key={pace.title}
								type="button"
								role="radio"
								aria-checked={title === pace.title}
								title={`Floor ${round(pace.speed)} studs/s, animation ${round(pace.rate, 100)}×`}
								onClick={() => onTune(pace)}
								className={cn(
									"text-muted-foreground hover:text-foreground aria-checked:bg-secondary aria-checked:text-foreground flex h-6.5 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 font-medium transition-colors duration-100",
									focusRing,
								)}
							>
								<PaceMark mark={mark} />
								{pace.title}
								<span className="text-soft font-normal tabular-nums">
									{round(pace.speed)}
								</span>
							</button>
						);
					})}
				</div>
			)}
			<div
				className={cn(
					"inset-ring-border flex min-h-8 max-w-full items-center gap-x-1.5 rounded-2xl bg-[#1c1b20] py-1 pr-3 pl-1 inset-ring",
					!isNarrow && "flex-wrap",
				)}
			>
				<button
					type="button"
					aria-pressed={isOn}
					title={
						isOn
							? "Stop the floor"
							: "Move the floor as fast as the character moves in the game"
					}
					onClick={() => onToggle(!isOn)}
					className={cn(
						"text-soft hover:text-foreground aria-pressed:bg-secondary aria-pressed:text-foreground flex h-6 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2 font-medium transition-colors duration-100",
						focusRing,
					)}
				>
					<Icon icon={TreadmillIcon} size={14} />
					{isNarrow ? <span className="sr-only">Floor</span> : "Floor"}
				</button>
				{size}
				{paces.length > 0 && isMenu && (
					<PaceMenu
						paces={paces}
						title={title}
						markOf={markOf}
						onChoose={onTune}
					/>
				)}
				{isOn && (
					<>
						<NumberField
							label="Speed of the floor, in studs a second"
							value={speed}
							step={0.5}
							most={300}
							digits={10}
							onChange={(next) => onTune({ title: null, speed: next, rate })}
						/>
						{!(isNarrow && size) && <span className="text-soft">studs/s</span>}
						{!isNarrow && <span className="text-soft pl-1.5">Animation</span>}
						<NumberField
							label="How fast the animation plays. 1 is normal"
							value={rate}
							step={0.05}
							most={20}
							digits={100}
							onChange={(next) => onTune({ title: null, speed, rate: next })}
						/>
						<span className="text-soft">×</span>
						{isApart && fits !== null && feet !== null && (
							<span className="-mr-1.5 flex items-center">
								<button
									type="button"
									title="At this speed of the floor, the feet stay where they touch the ground. Click to set it."
									onClick={() =>
										onTune({ title: null, speed: round(fits), rate })
									}
									className={link}
								>
									Feet fit {round(fits)}
								</button>
								{!isNarrow && (
									<button
										type="button"
										title="Play the animation as fast as this floor needs it"
										onClick={() =>
											onTune({
												title: null,
												speed,
												rate: Math.min(20, round(speed / feet, 100)),
											})
										}
										className={link}
									>
										Match
									</button>
								)}
							</span>
						)}
					</>
				)}
			</div>
		</div>
	);
}
