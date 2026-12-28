import type { ModelClip, Sound, SoundCue } from "@kubyx-studio/api/contract";
import { soundBegins, soundHeard, soundLead } from "@kubyx-studio/api/contract";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@kubyx-studio/ui/components/dropdown-menu";
import { Icon } from "@kubyx-studio/ui/components/icon";
import {
	AddIcon,
	CheckIcon,
	DeleteIcon,
	MinimizeIcon,
} from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { Waveform } from "./sound-parts";

/** The variant that's heard: the one the user tries out, or else the one that counts. */
export const variantFor = (sound: Sound, tried: Record<string, string>) =>
	sound.variants.find(({ id }) => id === tried[sound.id]) ?? soundHeard(sound);

/** Less than this is a click, and not a drag. */
const STILL = 3;

function CueBlock({
	cue,
	sound,
	clip,
	projectId,
	modelId,
	tried,
	onTry,
	onMove,
}: {
	cue: SoundCue;
	sound: Sound;
	clip: ModelClip;
	projectId: string;
	modelId: string;
	tried: Record<string, string>;
	onTry: (sound: string, variant: string) => void;
	/** While it's dragged, and until the server has it. */
	onMove: (cue: string, at: number) => void;
}) {
	const [isOpen, setIsOpen] = React.useState(false);
	const variant = variantFor(sound, tried);
	if (!variant) return null;
	const lead = soundLead(cue, variant, sound.kind);
	const begins = soundBegins(cue.at, lead);
	const share = (seconds: number) => `${(seconds / clip.seconds) * 100}%`;
	const from = Math.max(0, begins);
	const to = Math.min(clip.seconds, begins + variant.seconds / cue.rate);
	const frame = clip.start + Math.round(cue.at * clip.fps);
	const change = (next: Partial<Pick<SoundCue, "at" | "volume">> | null) =>
		void attempt(
			api.sound.changeCue.mutate({
				id: projectId,
				model: modelId,
				cue: cue.id,
				change: next,
			}),
		);
	const snap = (at: number) =>
		Math.round(Math.min(clip.seconds, Math.max(0, at)) * clip.fps) / clip.fps;
	const drag = (event: React.PointerEvent<HTMLElement>) => {
		if (event.button !== 0) return;
		event.preventDefault();
		const { clientX } = event;
		const width =
			event.currentTarget.parentElement?.getBoundingClientRect().width ?? 1;
		let at = cue.at;
		let isMoved = false;
		const move = ({ clientX: x }: PointerEvent) => {
			if (!isMoved && Math.abs(x - clientX) < STILL) return;
			isMoved = true;
			at = snap(cue.at + ((x - clientX) / width) * clip.seconds);
			onMove(cue.id, at);
		};
		const stop = () => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", stop);
			if (!isMoved) setIsOpen(true);
			else if (at !== cue.at) change({ at });
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", stop);
	};
	const nudge = (event: React.KeyboardEvent) => {
		const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
		if (!by) return;
		// Otherwise the animation would go to the next frame too.
		event.preventDefault();
		event.stopPropagation();
		const at = snap(cue.at + by / clip.fps);
		onMove(cue.id, at);
		change({ at });
	};
	const louder = (by: number) =>
		change({
			volume: Math.round(Math.min(2, Math.max(0, cue.volume + by)) * 10) / 10,
		});
	return (
		<DropdownMenu modal={false} open={isOpen} onOpenChange={setIsOpen}>
			<DropdownMenuTrigger
				nativeButton
				render={
					<button
						type="button"
						title={`${sound.title}, frame ${frame}. Drag it to another frame, or click for more`}
						aria-label={`${sound.title}, frame ${frame}`}
						onPointerDown={drag}
						onKeyDown={nudge}
						// The menu opens when the mouse is let go without dragging.
						onClick={(event) => event.detail > 0 && event.preventDefault()}
						className={cn(
							"bg-lavender/16 hover:bg-lavender/26 absolute inset-y-0 min-w-2 cursor-grab touch-none overflow-hidden rounded-md transition-colors duration-100 active:cursor-grabbing",
							focusRing,
						)}
						style={{ left: share(from), width: share(Math.max(0, to - from)) }}
					/>
				}
			>
				<Waveform bars={variant.bars} className="h-full px-0.5" />
				<span
					aria-hidden="true"
					className="bg-foreground/85 absolute inset-y-0 w-0.5 rounded-full"
					style={{
						left: `${((cue.at - from) / Math.max(0.001, to - from)) * 100}%`,
					}}
				/>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start" side="top">
				<DropdownMenuGroup>
					<DropdownMenuLabel>{`${sound.title}, frame ${frame}`}</DropdownMenuLabel>
					<DropdownMenuRadioGroup
						value={variant.id}
						onValueChange={(id: string) => onTry(sound.id, id)}
					>
						{sound.variants.map((one) => (
							<DropdownMenuRadioItem key={one.id} value={one.id}>
								{one.title}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				{variant.id !== sound.chosen && (
					<DropdownMenuItem
						onClick={() =>
							void attempt(
								api.sound.choose.mutate({
									id: projectId,
									sound: sound.id,
									variant: variant.id,
								}),
							)
						}
					>
						<Icon icon={CheckIcon} className="text-muted-foreground" />
						{`Choose “${variant.title}”`}
					</DropdownMenuItem>
				)}
				<DropdownMenuItem closeOnClick={false} onClick={() => louder(0.1)}>
					<Icon icon={AddIcon} className="text-muted-foreground" />
					{`Louder (now ${Math.round(cue.volume * 100)} %)`}
				</DropdownMenuItem>
				<DropdownMenuItem closeOnClick={false} onClick={() => louder(-0.1)}>
					<Icon icon={MinimizeIcon} className="text-muted-foreground" />
					Quieter
				</DropdownMenuItem>
				<DropdownMenuItem variant="destructive" onClick={() => change(null)}>
					<Icon icon={DeleteIcon} />
					Take it off here
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

/** The sounds of one animation, each at its frame. Those that overlap lie below each other. */
export function CueLane({
	cues,
	sounds,
	...props
}: {
	cues: SoundCue[];
	sounds: Sound[];
} & Omit<React.ComponentProps<typeof CueBlock>, "cue" | "sound">) {
	const lanes: { until: number; cues: { cue: SoundCue; sound: Sound }[] }[] =
		[];
	const known = cues
		.flatMap((cue) => {
			const sound = sounds.find(({ id }) => id === cue.sound);
			const variant = sound && variantFor(sound, props.tried);
			if (!sound || !variant) return [];
			const begins = soundBegins(cue.at, soundLead(cue, variant, sound.kind));
			return [
				{ cue, sound, begins, ends: begins + variant.seconds / cue.rate },
			];
		})
		.sort((a, b) => a.begins - b.begins || a.cue.id.localeCompare(b.cue.id));
	for (const { cue, sound, begins, ends } of known) {
		const free = lanes.find(({ until }) => until <= begins);
		if (free) {
			free.cues.push({ cue, sound });
			free.until = ends;
		} else lanes.push({ until: ends, cues: [{ cue, sound }] });
	}
	return lanes.map(({ cues: own }) => (
		<div key={own[0]?.cue.id} className="relative h-5">
			{own.map(({ cue, sound }) => (
				<CueBlock key={cue.id} cue={cue} sound={sound} {...props} />
			))}
		</div>
	));
}
