import type { Sound, SoundVariant } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { CheckIcon, PauseIcon, PlayIcon } from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import {
	formatSeconds,
	playVariant,
	shareOf,
	stopSound,
	useIsPlaying,
} from "@/lib/game-sounds";

/** The shape of a recording. What was heard already is bright. */
export function Waveform({
	bars,
	playing,
	className,
}: {
	bars: number[];
	/** The key of the variant, while it plays. */
	playing?: string | null;
	className?: string;
}) {
	const line = React.useRef<HTMLSpanElement>(null);
	React.useEffect(() => {
		if (!playing) return;
		let frame = 0;
		// Drawn without React, because it changes with every picture.
		const draw = () => {
			frame = requestAnimationFrame(draw);
			const share = shareOf(playing) ?? 0;
			const all = line.current?.children ?? [];
			for (let index = 0; index < all.length; index++) {
				(all[index] as HTMLElement).style.opacity =
					index / all.length < share ? "1" : "";
			}
		};
		draw();
		return () => {
			cancelAnimationFrame(frame);
			for (const bar of line.current?.children ?? []) {
				(bar as HTMLElement).style.opacity = "";
			}
		};
	}, [playing]);
	return (
		<span
			ref={line}
			aria-hidden="true"
			className={cn("flex h-7 items-center gap-px", className)}
		>
			{bars.map((height, index) => (
				<span
					// biome-ignore lint/suspicious/noArrayIndexKey: a bar is its place.
					key={index}
					className="bg-foreground min-w-0 flex-1 rounded-full opacity-35"
					style={{ height: `${Math.max(7, height)}%` }}
				/>
			))}
		</span>
	);
}

function VariantRow({
	sound,
	variant,
	files,
	projectId,
	isFocusable,
}: {
	sound: Sound;
	variant: SoundVariant;
	files: string;
	projectId: string;
	isFocusable: boolean;
}) {
	const key = `${sound.id}/${variant.id}`;
	const isPlaying = useIsPlaying(key);
	const isChosen = sound.chosen === variant.id;
	const play = () =>
		isPlaying ? stopSound() : void playVariant(files, sound, variant);
	return (
		<li className="hover:bg-foreground/4 flex h-13 items-center gap-3 rounded-xl px-2 transition-colors duration-100">
			<button
				type="button"
				data-variant={variant.id}
				tabIndex={isFocusable ? 0 : -1}
				aria-label={
					isPlaying ? `Stop ${variant.title}` : `Play ${variant.title}`
				}
				onClick={play}
				className={cn(
					"bg-foreground/8 hover:bg-foreground/14 grid size-8 shrink-0 cursor-pointer place-items-center rounded-full transition-colors duration-100",
					isPlaying && "bg-primary text-primary-foreground hover:bg-primary",
					focusRing,
				)}
			>
				<Icon icon={isPlaying ? PauseIcon : PlayIcon} size={14} />
			</button>
			<span className="flex w-38 min-w-0 shrink flex-col">
				<span className="truncate text-sm font-medium" title={variant.title}>
					{variant.title}
				</span>
				<span
					className="text-soft truncate text-xs"
					title={variant.about || undefined}
				>
					{variant.isPick && !isChosen
						? "The agent’s favorite"
						: variant.about || formatSeconds(variant.seconds)}
				</span>
			</span>
			<Waveform
				bars={variant.bars}
				playing={isPlaying ? key : null}
				className="min-w-16 flex-1"
			/>
			<span className="text-soft w-11 shrink-0 text-right text-xs tabular-nums">
				{formatSeconds(variant.seconds)}
			</span>
			<Button
				variant={isChosen ? "ghost" : "secondary"}
				aria-pressed={isChosen}
				title={isChosen ? "Take the choice back" : undefined}
				onClick={() =>
					void attempt(
						api.sound.choose.mutate({
							id: projectId,
							sound: sound.id,
							variant: isChosen ? null : variant.id,
						}),
					)
				}
				className="w-28 shrink-0"
			>
				{isChosen && (
					<Icon icon={CheckIcon} size={14} className="text-success" />
				)}
				{isChosen ? "Chosen" : "Use this one"}
			</Button>
		</li>
	);
}

/** All variants of a Sound, to hear one after the other. Space plays, and the arrow keys go to the next one. */
export function Variants({
	sound,
	files,
	projectId,
}: {
	sound: Sound;
	files: string;
	projectId: string;
}) {
	const [at, setAt] = React.useState(0);
	const list = React.useRef<HTMLUListElement>(null);
	const { variants } = sound;
	const move = (event: React.KeyboardEvent) => {
		const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
		const from = variants.findIndex(
			({ id }) =>
				(event.target as HTMLElement).closest<HTMLElement>("[data-variant]")
					?.dataset.variant === id,
		);
		if (!by || from < 0) return;
		event.preventDefault();
		const next = (from + by + variants.length) % variants.length;
		const variant = variants[next];
		if (!variant) return;
		setAt(next);
		list.current
			?.querySelector<HTMLElement>(`[data-variant="${variant.id}"]`)
			?.focus();
		void playVariant(files, sound, variant);
	};
	return (
		<ul
			ref={list}
			aria-label={`Variants of ${sound.title}`}
			onKeyDown={move}
			className="flex flex-col"
		>
			{variants.map((variant, index) => (
				<VariantRow
					key={variant.id}
					sound={sound}
					variant={variant}
					files={files}
					projectId={projectId}
					isFocusable={index === Math.min(at, variants.length - 1)}
				/>
			))}
		</ul>
	);
}
