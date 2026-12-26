import { Button } from "@kubyx-studio/ui/components/button";
import { PixelLight } from "@kubyx-studio/ui/components/pixel-light";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { useProject } from "@/lib/overview";
import { usePrepareThread } from "@/lib/work";

const MAKE_KIT =
	"Make a design kit for this game from the interface it already has. Ask me which screens I like best first.";
const START_KIT =
	"Start a design kit for this game together with me. Ask me about the game first, and then show me three directions.";
const BRING_KIT =
	"Make a design kit for this game out of what I attach or link here: ";

const glide =
	"ease-swift absolute transition-[translate,rotate,scale] duration-300";
const swatches = ["#cfcbd8", "#8e899c", "#5b5766", "#37343f"];

/** Three screens of a game, and what they have in common below them. */
function FromGame() {
	return (
		<span className="relative block h-26 w-44">
			{[0, 1, 2].map((index) => (
				<span
					key={index}
					style={{ left: index * 60 }}
					className={cn(
						glide,
						"top-0 flex h-15 w-13 flex-col gap-1 rounded-lg bg-[#35333d] p-1.5 group-hover/way:-translate-y-1",
					)}
				>
					<span
						className="h-1.5 rounded-sm"
						style={{ background: swatches[index % 2], width: "60%" }}
					/>
					<span className="flex-1 rounded-sm bg-[#1d1c22]" />
					<span
						className="h-2.5 rounded-sm"
						style={{ background: swatches[0] }}
					/>
				</span>
			))}
			<span className={cn(glide, "bottom-0 left-0 flex w-full gap-1.5")}>
				{swatches.map((color) => (
					<span
						key={color}
						className="ease-swift h-6 flex-1 rounded-md transition-transform duration-300 group-hover/way:-translate-y-0.5"
						style={{ background: color }}
					/>
				))}
			</span>
		</span>
	);
}

/** The same button and title in three characters. */
function SomethingNew() {
	const looks = [
		{
			radius: 2,
			tone: "#7d788b",
			turn: "-rotate-9 -translate-x-13 group-hover/way:-rotate-14 group-hover/way:-translate-x-17",
			font: "monospace",
		},
		{
			radius: 16,
			tone: "#a5a0b3",
			turn: "rotate-9 translate-x-13 group-hover/way:rotate-14 group-hover/way:translate-x-17",
			font: "Georgia, serif",
		},
		{
			radius: 9,
			tone: "#cfcbd8",
			turn: "group-hover/way:-translate-y-1.5",
			font: "inherit",
		},
	];
	return (
		<span className="relative grid h-28 w-52 place-items-center">
			{looks.map(({ radius, tone, turn, font }) => (
				<span
					key={radius}
					style={{ borderRadius: radius + 6 }}
					className={cn(
						glide,
						turn,
						"inset-ring-foreground/10 flex h-26 w-19 origin-bottom flex-col justify-between bg-[#2b2932] p-2.5 shadow-[0_6px_18px_rgb(0_0_0/35%)] inset-ring",
					)}
				>
					<span className="text-lg leading-none" style={{ fontFamily: font }}>
						Aa
					</span>
					<span className="flex flex-col gap-1.5">
						<span className="bg-foreground/16 h-1 w-4/5 rounded-full" />
						<span
							className="h-4"
							style={{ background: tone, borderRadius: radius }}
						/>
					</span>
				</span>
			))}
		</span>
	);
}

/** A picture on its way into a frame. */
function FromPictures({ isOver }: { isOver: boolean }) {
	return (
		<span className="relative grid h-28 w-48 place-items-center">
			<span
				className={cn(
					"absolute inset-x-3 inset-y-1 rounded-2xl border-2 border-dashed transition-colors duration-200",
					isOver ? "border-lavender" : "border-foreground/16",
				)}
			/>
			<span
				className={cn(
					glide,
					"h-20 w-27 -rotate-5 overflow-hidden rounded-xl bg-[#6f6a7e] shadow-[0_6px_18px_rgb(0_0_0/40%)] group-hover/way:rotate-0",
					isOver && "scale-105 rotate-0",
				)}
			>
				<span className="absolute inset-x-0 bottom-0 h-9 bg-[#46424f]" />
				<span className="absolute -bottom-7 left-3 size-16 rotate-45 rounded-md bg-[#36333d]" />
				<span className="absolute -bottom-10 left-14 size-18 rotate-45 rounded-md bg-[#2a2831]" />
				<span className="bg-lavender absolute top-2.5 right-3 size-4.5 rounded-full" />
			</span>
		</span>
	);
}

/** Smaller than the ways to begin: what one gets in the end. */
const contents = [
	{
		name: "Colors",
		about: "What each one is for",
		picture: (
			<span className="flex gap-1">
				{swatches.map((color) => (
					<span
						key={color}
						className="size-5 rounded-[5px]"
						style={{ background: color }}
					/>
				))}
			</span>
		),
	},
	{
		name: "Fonts",
		about: "For titles, numbers and text",
		picture: (
			<span className="flex items-baseline gap-2 leading-none">
				<span className="text-xl font-medium">Aa</span>
				<span className="text-soft text-sm">Aa</span>
			</span>
		),
	},
	{
		name: "Pieces",
		about: "Buttons, bars and cards in Luau",
		picture: (
			<span className="flex items-center gap-1.5">
				<span className="bg-lavender h-5 w-10 rounded-md" />
				<span className="bg-foreground/12 flex h-2 w-12 overflow-hidden rounded-full">
					<span className="bg-foreground/45 w-3/5" />
				</span>
			</span>
		),
	},
	{
		name: "Rules",
		about: "What you like, and what never to do",
		picture: (
			<span className="flex w-20 flex-col gap-1.5">
				<span className="bg-foreground/40 h-1 w-full rounded-full" />
				<span className="bg-foreground/22 h-1 w-4/5 rounded-full" />
				<span className="bg-foreground/22 h-1 w-3/5 rounded-full" />
			</span>
		),
	},
];

/** The ways to get a design kit. */
export function KitStart({
	kits,
}: {
	kits: { projectId: string; name: string }[];
}) {
	const project = useProject();
	const prepare = usePrepareThread();
	const [isOver, setIsOver] = React.useState(false);
	const [importing, setImporting] = React.useState<string>();
	const bring = (files: File[]) =>
		void prepare({
			text: BRING_KIT,
			images: files
				.filter(({ type }) => type.startsWith("image/"))
				.map((file, index) => ({
					id: crypto.randomUUID(),
					name: file.name || `Picture ${index + 1}`,
					url: URL.createObjectURL(file),
				})),
		});
	const ways = [
		{
			title: "From this game",
			about:
				"An agent looks at the interface you already have, and writes down what it has in common.",
			picture: <FromGame />,
			run: () => void prepare({ text: MAKE_KIT }),
		},
		{
			title: "Something new",
			about:
				"Talk about your game with an agent, then choose between three directions.",
			picture: <SomethingNew />,
			run: () => void prepare({ text: START_KIT }),
		},
		{
			title: "From pictures",
			about: "Drop screenshots here, or click to add a link or a style guide.",
			picture: <FromPictures isOver={isOver} />,
			run: () => bring([]),
			takesFiles: true,
		},
	];
	return (
		<>
			<div className="grid grid-cols-3 gap-4 max-[1100px]:grid-cols-1">
				{ways.map(({ title, about, picture, run, takesFiles }) => (
					<button
						key={title}
						type="button"
						onClick={run}
						{...(takesFiles && {
							onDragOver: (event: React.DragEvent) => {
								event.preventDefault();
								setIsOver(true);
							},
							onDragLeave: () => setIsOver(false),
							onDrop: (event: React.DragEvent) => {
								event.preventDefault();
								setIsOver(false);
								bring([...event.dataTransfer.files]);
							},
						})}
						className={cn(
							"group/way hover:inset-ring-foreground/16 inset-ring-divider flex cursor-pointer flex-col overflow-hidden rounded-3xl bg-[#1c1b20] text-left inset-ring transition-shadow duration-150",
							focusRing,
						)}
					>
						<span className="relative grid h-44 w-full place-items-center overflow-hidden bg-[#141317]">
							<PixelLight sources={[{ type: "horizon", height: 130 }]} />
							{picture}
						</span>
						<span className="flex flex-col gap-1 px-5 pt-4 pb-5">
							<span className="text-base font-medium">{title}</span>
							<span className="text-muted-foreground text-2sm text-pretty">
								{about}
							</span>
						</span>
					</button>
				))}
			</div>
			<section aria-label="What a design kit has">
				<ul className="divide-divider grid grid-cols-4 divide-x">
					{contents.map(({ name, about, picture }) => (
						<li key={name} className="flex flex-col px-5 first:pl-1">
							<span className="flex h-9 items-center">{picture}</span>
							<span className="text-2sm pt-2 font-medium">{name}</span>
							<span className="text-soft text-xs text-pretty">{about}</span>
						</li>
					))}
				</ul>
			</section>
			{kits.length > 0 && (
				<section className="flex flex-col gap-2.5">
					<h2 className="px-1 text-sm font-medium">
						Or take the one of another game
					</h2>
					<ul className="flex flex-wrap gap-2">
						{kits.map(({ projectId, name }) => (
							<li key={projectId}>
								<Button
									variant="secondary"
									className="h-9 rounded-xl"
									title="Copies it. After that, both go their own way."
									loading={importing === projectId}
									onClick={async () => {
										if (!project) return;
										setImporting(projectId);
										await attempt(
											api.design.importKit.mutate({
												id: project.id,
												from: projectId,
											}),
										);
										setImporting(undefined);
									}}
								>
									{name}
								</Button>
							</li>
						))}
					</ul>
				</section>
			)}
		</>
	);
}
