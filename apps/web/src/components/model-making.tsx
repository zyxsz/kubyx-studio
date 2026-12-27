import type { ModelSummary } from "@kubyx-studio/api/contract";
import { AnimatedValue } from "@kubyx-studio/ui/components/animated-value";
import { Button } from "@kubyx-studio/ui/components/button";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { PixelMeter } from "@kubyx-studio/ui/components/pixel-meter";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type { MakingScene } from "@kubyx-studio/viewer/making";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import {
	modelUrls,
	stateOf,
	useBlenderWork,
	useMakerStep,
} from "@/lib/models-3d";

/** Small cubes in an empty 3D space that settle into a shape as the work goes on. */
export function MakingCanvas({
	model,
	files,
	lift,
	className,
}: {
	model: ModelSummary;
	files: string;
	/** Leaves room for text below it. */
	lift?: number;
	className?: string;
}) {
	const canvas = React.useRef<HTMLCanvasElement>(null);
	const [scene, setScene] = React.useState<MakingScene>();
	const { id, kind, draft, share } = model;
	const state = stateOf(model);
	const urls = modelUrls(files, id);
	const { decoder } = urls;
	React.useEffect(() => {
		const element = canvas.current;
		if (!element) return;
		let made: MakingScene | undefined;
		let isGone = false;
		let watch: ResizeObserver | undefined;
		// Everything 3D is only loaded once it's needed.
		void import("@kubyx-studio/viewer/making").then(({ MakingScene }) => {
			if (isGone) return;
			made = new MakingScene(element, kind, decoder, lift);
			watch = new ResizeObserver(() =>
				made?.resize(
					element.clientWidth,
					element.clientHeight,
					Math.min(2, window.devicePixelRatio),
				),
			);
			watch.observe(element);
			setScene(made);
		});
		return () => {
			isGone = true;
			watch?.disconnect();
			made?.dispose();
			setScene(undefined);
		};
	}, [kind, decoder, lift]);
	React.useEffect(() => {
		scene?.setShare(share);
	}, [scene, share]);
	React.useEffect(() => {
		scene?.setState(
			state === "exporting"
				? "exporting"
				: state === "stopped"
					? "stopped"
					: "working",
		);
	}, [scene, state]);
	const url = draft && urls.draft(draft);
	React.useEffect(() => {
		if (url) void scene?.setDraft(url);
	}, [scene, url]);
	return <canvas ref={canvas} className={cn("block", className)} />;
}

/** How far the app's runs of Blender are, and what they take from the PC. Nothing while none of them belongs here. */
export function BlenderStrip({
	model,
	className,
}: {
	/** Only what runs for this one. Left out, all of them. */
	model?: Pick<ModelSummary, "id" | "threadId">;
	className?: string;
}) {
	const work = useBlenderWork(true);
	const jobs = (work?.jobs ?? []).filter(
		(job) =>
			!model ||
			(job.modelId
				? job.modelId === model.id
				: job.threadId === model.threadId),
	);
	if (!work || jobs.length === 0) return null;
	const { usage } = work;
	const percent = (share: number) => `${Math.round(share * 100)} %`;
	return (
		<div
			data-slot="blender-strip"
			className={cn("flex w-80 max-w-full flex-col gap-2 text-xs", className)}
		>
			{jobs.map(({ id, title, share, doing }) => (
				<div key={id} className="flex flex-col gap-1.5">
					<p className="flex items-baseline gap-2">
						<span className="min-w-0 truncate font-medium">{title}</span>
						<span className="text-soft ml-auto shrink-0 tabular-nums">
							{share === null ? "Working" : percent(share)}
						</span>
					</p>
					{share !== null && <PixelMeter value={share * 0.89} label={title} />}
					{doing && <p className="text-soft truncate">{doing}</p>}
				</div>
			))}
			{usage && (
				<p className="text-soft flex justify-center gap-3 tabular-nums">
					<span>Blender</span>
					<span>Processor {percent(usage.cpu)}</span>
					<span>
						Memory{" "}
						{usage.memory >= 1000
							? `${(usage.memory / 1024).toFixed(1)} GB`
							: `${usage.memory} MB`}
					</span>
					{usage.gpu !== null && <span>Graphics {percent(usage.gpu)}</span>}
				</p>
			)}
		</div>
	);
}

/** What the agent does right now, and how far it is. */
export function progressOf(
	model: ModelSummary,
	/** What its Thread does, for an agent that says nothing here. */
	doing?: string,
) {
	const { steps, share, exporting } = model;
	const state = stateOf(model);
	const step = steps.at(-1)?.text;
	if (exporting) {
		const { at, of } = exporting;
		return {
			title: of > 1 ? `Exporting, ${at} of ${of}` : "Exporting",
			detail: exporting.doing,
			share: exporting.share as number | null,
		};
	}
	return {
		title: state === "stopped" ? "Stopped before it was done" : "Generating",
		detail: step ?? doing ?? "Getting started",
		// Nobody said how far it is, and "0 %" for an hour looks like nothing happens.
		share: step || share > 0 ? share : null,
	};
}

/** The whole page, until there's something to look at. */
export function ModelMaking({
	model,
	files,
	isBeside = false,
}: {
	model: ModelSummary;
	files: string;
	/** A Thread is open beside it already. */
	isBeside?: boolean;
}) {
	const navigate = useNavigate();
	const { title, about, threadId, steps } = model;
	const state = stateOf(model);
	const {
		title: doing,
		detail,
		share,
	} = progressOf(model, useMakerStep(model));
	const before = steps.slice(-4, -1);
	return (
		<div className="absolute inset-0 flex flex-col">
			<MakingCanvas
				model={model}
				files={files}
				lift={0.95}
				className="absolute inset-0 size-full"
			/>
			<div className="pointer-events-none relative mt-auto flex flex-col items-center gap-3 bg-linear-to-t from-[#151418] via-[#151418]/70 to-transparent px-8 pt-24 pb-10 text-center">
				<div className="flex flex-col gap-1">
					<h1 className="text-xl font-medium">{title}</h1>
					{about && (
						<p className="text-muted-foreground max-w-110 text-sm text-pretty">
							{about}
						</p>
					)}
				</div>
				<div className="flex w-80 max-w-full flex-col gap-2">
					<p className="flex items-baseline justify-between text-sm">
						<AnimatedValue id={doing}>
							<span className="font-medium">{doing}</span>
						</AnimatedValue>
						{state !== "stopped" &&
							(share === null ? (
								<PixelIcon name="working" />
							) : (
								<span className="text-soft text-xs tabular-nums">
									{Math.round(share * 100)} %
								</span>
							))}
					</p>
					{/* A meter turns amber when something runs out. Here, full is good. */}
					{share !== null && <PixelMeter value={share * 0.89} label={doing} />}
					<ol className="flex h-17 flex-col justify-start gap-0.5 overflow-hidden text-left text-xs">
						<li className="text-foreground/90">
							<AnimatedValue id={detail}>{detail}</AnimatedValue>
						</li>
						{before.toReversed().map(({ at, text }, index) => (
							<li
								key={at}
								className="text-soft truncate"
								style={{ opacity: 1 - index * 0.32 }}
							>
								{text}
							</li>
						))}
					</ol>
				</div>
				{state !== "stopped" && <BlenderStrip model={model} />}
				{threadId && !isBeside && (
					<Button
						variant={state === "stopped" ? "default" : "ghost"}
						className="pointer-events-auto"
						onClick={() =>
							void navigate({ to: "/threads/$threadId", params: { threadId } })
						}
					>
						Open the Thread
					</Button>
				)}
			</div>
		</div>
	);
}
