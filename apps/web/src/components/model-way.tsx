import type { ModelWay } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog } from "@kubyx-studio/ui/components/dialog";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { PixelLight } from "@kubyx-studio/ui/components/pixel-light";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { Switch } from "@kubyx-studio/ui/components/switch";
import {
	AddIcon,
	MinimizeIcon,
	OpenOutsideIcon,
	TickIcon,
} from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { openOutside } from "@/lib/desktop";
import {
	type AskedWay,
	askModelWay,
	useAskedWay,
	useBlender,
	wayNames,
	whyNoBlender,
} from "@/lib/model-way";

const BLENDER = "https://www.blender.org/download/";

/** A soft form with the lines it's made of. */
function BlenderPicture() {
	return (
		<svg
			viewBox="0 0 200 112"
			className="relative h-28 w-50"
			aria-hidden="true"
		>
			<defs>
				<radialGradient id="way-ball" cx="0.36" cy="0.28" r="0.85">
					<stop offset="0" stopColor="#cfcbd8" />
					<stop offset="0.55" stopColor="#7d788b" />
					<stop offset="1" stopColor="#37343f" />
				</radialGradient>
			</defs>
			<ellipse cx="100" cy="99" rx="46" ry="6" fill="#000" opacity="0.35" />
			<path d="M72 30 66 8 88 21ZM128 30l6-22-22 13Z" fill="#6f6a7e" />
			<ellipse cx="100" cy="57" rx="43" ry="40" fill="url(#way-ball)" />
			<g fill="none" stroke="#151317" strokeOpacity="0.28">
				<path d="M100 17v80M60 44q40 14 80 0M58 64q42 16 84 0M66 80q34 13 68 0M70 31q30 9 60 0" />
				<ellipse cx="100" cy="57" rx="22" ry="40" />
			</g>
			<g fill="#1a181d">
				<ellipse cx="86" cy="54" rx="4.5" ry="6" />
				<ellipse cx="114" cy="54" rx="4.5" ry="6" />
			</g>
			<g fill="#f7f5fb">
				<circle cx="87.5" cy="51.5" r="1.6" />
				<circle cx="115.5" cy="51.5" r="1.6" />
			</g>
			<path
				d="M95 66q5 5 10 0"
				fill="none"
				stroke="#1a181d"
				strokeWidth="2.4"
				strokeLinecap="round"
			/>
		</svg>
	);
}

/** One block, seen from its corner. */
function Block({
	x,
	y,
	wide,
	high,
	tones: [top, left, right],
}: {
	x: number;
	y: number;
	wide: number;
	high: number;
	tones: [string, string, string];
}) {
	const half = wide / 2;
	return (
		<g transform={`translate(${x} ${y})`}>
			<path
				d={`M0 ${-half}l${wide} ${half}L0 ${half}l${-wide} ${-half}Z`}
				fill={top}
			/>
			<path
				d={`M${-wide} 0 0 ${half}v${high}l${-wide} ${-half}Z`}
				fill={left}
			/>
			<path d={`M${wide} 0 0 ${half}v${high}l${wide} ${-half}Z`} fill={right} />
		</g>
	);
}

/** Lines of a script, and the tree they draw. */
function CodePicture() {
	const lines = [
		[0, 34, "#8e899c"],
		[8, 46, "#5b5766"],
		[8, 28, "#b9a5e8"],
		[8, 40, "#5b5766"],
		[16, 24, "#8e899c"],
		[0, 14, "#8e899c"],
	] as const;
	const leaves: [string, string, string] = ["#cfcbd8", "#7d788b", "#a5a0b3"];
	return (
		<svg
			viewBox="0 0 200 112"
			className="relative h-28 w-50"
			aria-hidden="true"
		>
			{lines.map(([x, wide, color], index) => (
				<rect
					key={`${x} ${wide}`}
					x={14 + x}
					y={27 + index * 11}
					width={wide}
					height="4.5"
					rx="2.25"
					fill={color}
				/>
			))}
			<ellipse cx="144" cy="97" rx="36" ry="7" fill="#000" opacity="0.35" />
			<Block
				x={144}
				y={76}
				wide={8}
				high={18}
				tones={["#6f6a7e", "#37343f", "#4a4654"]}
			/>
			<Block x={144} y={58} wide={32} high={14} tones={leaves} />
			<Block x={144} y={40} wide={24} high={13} tones={leaves} />
			<Block x={144} y={24} wide={14} high={11} tones={leaves} />
		</svg>
	);
}

const ways: {
	way: ModelWay;
	about: string;
	picture: React.ReactNode;
	good: string[];
	bad: string[];
}[] = [
	{
		way: "blender",
		about: "Agents model in Blender, as an artist would.",
		picture: <BlenderPicture />,
		good: [
			"Animals, faces, cloth and other soft shapes",
			"Painted textures, and skin that bends",
			"You can open the file and change it yourself",
		],
		bad: ["Slower, and takes much more of this PC"],
	},
	{
		way: "code",
		about: "Agents write a script with three.js that draws the model.",
		picture: <CodePicture />,
		good: [
			"Blocky and low-poly styles, props, buildings",
			"Whole maps with a lot repeated",
			"Nothing to install, and ready in seconds",
		],
		bad: ["Soft, natural shapes and textures are hard"],
	},
];

function Points({ good, bad }: { good: string[]; bad: string[] }) {
	const point = (text: string, isGood: boolean) => (
		<li key={text} className="flex gap-2">
			<Icon
				icon={isGood ? AddIcon : MinimizeIcon}
				size={12}
				strokeWidth={2.2}
				aria-label={isGood ? "Good" : "Not so good"}
				className={cn(
					"mt-[0.25em] shrink-0",
					isGood ? "text-success" : "text-soft",
				)}
			/>
			<span className={cn("text-pretty", !isGood && "text-soft")}>{text}</span>
		</li>
	);
	return (
		<ul className="text-muted-foreground flex flex-col gap-1.5 text-xs">
			{good.map((text) => point(text, true))}
			{bad.map((text) => point(text, false))}
		</ul>
	);
}

function WayDialog({ asked }: { asked: AskedWay }) {
	const { projectId, name, way: before, hasFiles } = asked;
	const navigate = useNavigate();
	const { status, isLooking, look } = useBlender();
	const [chosen, setChosen] = React.useState(before);
	const [learn, setLearn] = React.useState(hasFiles && before === null);
	const [isSaving, setIsSaving] = React.useState(false);
	const problem = status ? whyNoBlender(status) : null;
	const close = () => askModelWay(null);
	const isOff = (way: ModelWay) =>
		way === "blender" && (!status || problem !== null);
	const canSave = chosen && !isOff(chosen) && (chosen !== before || learn);
	const save = async () => {
		if (!chosen) return;
		setIsSaving(true);
		const done = await attempt(
			api.model.way.mutate({ id: projectId, way: chosen, learn }),
		);
		setIsSaving(false);
		if (!done) return;
		close();
		if (!done.threadId) return;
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
	};
	return (
		<Dialog
			open
			onOpenChange={close}
			title="How should 3D models be made?"
			description={`Every agent follows this for new models in ${name}. You can change it at any time, also by telling an agent.`}
			initialFocus={false}
			className="w-180 gap-5"
		>
			<div
				role="radiogroup"
				aria-label="How 3D models are made"
				className="grid grid-cols-2 gap-4"
			>
				{ways.map(({ way, about, picture, good, bad }) => {
					const isChosen = chosen === way;
					const isBlocked = way === "blender" && problem !== null;
					return (
						<div key={way} className="flex min-w-0 flex-col gap-3">
							{/* biome-ignore lint/a11y/useSemanticElements: it is a button with a picture in it. */}
							<button
								type="button"
								role="radio"
								aria-checked={isChosen}
								disabled={isOff(way)}
								onClick={() => setChosen(way)}
								className={cn(
									"flex flex-1 cursor-pointer flex-col overflow-hidden rounded-2xl text-left inset-ring transition-[background-color,box-shadow] duration-150 disabled:cursor-default",
									isChosen
										? "inset-ring-foreground/30 bg-[#2a2930]"
										: "inset-ring-divider enabled:hover:inset-ring-foreground/16 bg-[#1c1b20]",
									focusRing,
								)}
							>
								<span className="relative grid h-36 w-full place-items-center overflow-hidden bg-[#141317]">
									<PixelLight
										active={isChosen}
										sources={[{ type: "horizon", height: 110 }]}
									/>
									<span className={cn("relative", isBlocked && "opacity-35")}>
										{picture}
									</span>
									{isChosen && (
										<span className="bg-foreground text-background absolute top-3 right-3 grid size-5 place-items-center rounded-full">
											<Icon icon={TickIcon} size={12} strokeWidth={2.6} />
										</span>
									)}
								</span>
								<span
									className={cn(
										"flex flex-col gap-3 px-4 pt-3.5 pb-4",
										isBlocked && "opacity-55",
									)}
								>
									<span className="flex flex-col gap-0.5">
										<span className="text-base font-medium">
											{wayNames[way]}
										</span>
										<span className="text-2sm text-pretty">{about}</span>
									</span>
									<Points good={good} bad={bad} />
								</span>
							</button>
							{isBlocked && (
								<div className="flex flex-wrap items-center gap-2">
									<p className="text-warning min-w-0 flex-1 text-xs text-pretty">
										{problem}
									</p>
									<Button
										variant="ghost"
										className="gap-1.5"
										onClick={() => openOutside(BLENDER)}
									>
										Get Blender
										<Icon icon={OpenOutsideIcon} size={13} />
									</Button>
									<Button
										variant="secondary"
										loading={isLooking}
										onClick={() => void look()}
									>
										Look again
									</Button>
								</div>
							)}
						</div>
					);
				})}
			</div>
			<label
				htmlFor="learn-models"
				className="bg-foreground/4 flex cursor-pointer items-center gap-4 rounded-2xl px-4 py-3"
			>
				<span className="min-w-0 flex-1">
					<span className="block">
						Have an agent write down how models are made here
					</span>
					<span className="text-soft block text-xs text-pretty">
						For a game that already has models or scripts for them. It looks
						through them and saves how to go on in the app. It doesn’t change
						them.
					</span>
				</span>
				<Switch id="learn-models" checked={learn} onCheckedChange={setLearn} />
			</label>
			<footer className="flex justify-end gap-2">
				<Button variant="ghost" onClick={close}>
					{before ? "Cancel" : "Decide later"}
				</Button>
				<Button
					disabled={!canSave}
					loading={isSaving}
					onClick={() => void save()}
				>
					{chosen ? `Use ${wayNames[chosen]}` : "Pick one"}
				</Button>
			</footer>
		</Dialog>
	);
}

/** Asks how a Project makes its 3D models, whenever something in the app wants to know. */
export function ModelWayDialog() {
	const asked = useAskedWay();
	return asked && <WayDialog key={asked.projectId} asked={asked} />;
}
