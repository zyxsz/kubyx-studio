import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Input } from "@kubyx-studio/ui/components/input";
import { AssetIcon, SoundIcon } from "@kubyx-studio/ui/lib/icons";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { kindNames, useAreGone, useGameSounds } from "@/lib/game-sounds";
import { useModels } from "@/lib/models-3d";
import { useProject } from "@/lib/overview";
import { usePanelActions } from "@/lib/panel";
import { Variants } from "./sound-parts";

/** Something doesn't fit, and the agent should know why. */
function Answer({ projectId, ask }: { projectId: string; ask: string }) {
	const [isWriting, setIsWriting] = React.useState(false);
	const [isSending, setIsSending] = React.useState(false);
	if (!isWriting) {
		return (
			<Button variant="ghost" onClick={() => setIsWriting(true)}>
				None of these…
			</Button>
		);
	}
	return (
		<form
			className="flex min-w-0 flex-1 gap-2"
			onSubmit={async (event) => {
				event.preventDefault();
				const text = String(
					new FormData(event.currentTarget).get("text"),
				).trim();
				setIsSending(true);
				await attempt(api.sound.answer.mutate({ id: projectId, ask, text }));
				setIsSending(false);
				setIsWriting(false);
			}}
		>
			<Input
				name="text"
				autoFocus
				autoComplete="off"
				aria-label="What should be different"
				placeholder="What should be different? Such as “softer, less metal”"
				className="min-w-0 flex-1"
				onKeyDown={({ key }) => key === "Escape" && setIsWriting(false)}
			/>
			<Button type="submit" className="h-8" loading={isSending}>
				Send
			</Button>
		</form>
	);
}

/** Sounds an agent put into the conversation, to hear and to choose from. */
export function SoundCard({
	id,
	soundIds,
}: {
	id: string;
	soundIds: string[];
}) {
	const all = useGameSounds();
	const areGone = useAreGone(soundIds);
	const project = useProject();
	const models = useModels()?.models ?? [];
	const { openShown } = usePanelActions();
	if (!all || !project) return null;
	const shown = soundIds.flatMap(
		(one) => all.sounds.find((sound) => sound.id === one) ?? [],
	);
	if (shown.length === 0 && !areGone) return null;
	const ask = shown.find((sound) => sound.ask)?.ask;
	const used = models
		.flatMap((model) => model.cues.map((cue) => ({ model, cue })))
		.find(({ cue }) => soundIds.includes(cue.sound));
	return (
		<section
			id={id}
			data-slot="sound-card"
			aria-label="Sounds to choose from"
			className="bg-card my-1 flex w-full max-w-[84%] flex-col gap-3 rounded-2xl p-2"
		>
			{shown.length === 0 && (
				<p className="text-soft px-2 py-1.5 text-sm">
					These sounds were deleted.
				</p>
			)}
			{shown.map((sound) => (
				<div key={sound.id} className="flex flex-col gap-1">
					<header className="flex h-8 items-center gap-2.5 px-2 select-none">
						<Icon
							icon={SoundIcon}
							size={15}
							className="text-muted-foreground"
						/>
						<h3 className="max-w-1/2 shrink-0 truncate text-sm font-medium">
							{sound.title}
						</h3>
						<span
							className="text-soft truncate text-xs"
							title={sound.about || undefined}
						>
							{sound.about || kindNames[sound.kind]}
						</span>
					</header>
					<Variants sound={sound} files={all.files} projectId={project.id} />
				</div>
			))}
			{(used || ask) && (
				<footer className="flex flex-wrap items-center gap-2 px-2 pb-1">
					{used && (
						<Button
							variant="secondary"
							onClick={() =>
								openShown("model", {
									id: used.model.id,
									animation: used.cue.clip,
								})
							}
						>
							<Icon icon={AssetIcon} size={14} />
							Hear them on the animation
						</Button>
					)}
					{ask && <Answer projectId={project.id} ask={ask.id} />}
				</footer>
			)}
		</section>
	);
}
