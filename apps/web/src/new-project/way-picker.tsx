import type { ModelWay } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Switch } from "@kubyx-studio/ui/components/switch";
import {
	AddIcon,
	MinimizeIcon,
	OpenOutsideIcon,
	TickIcon,
} from "@kubyx-studio/ui/lib/icons";
import { t } from "@kubyx-studio/ui/lib/language";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { type Shape, shapes } from "@kubyx-studio/viewer/world/shapes";
import { AnimatePresence, motion } from "motion/react";
import * as React from "react";
import { openOutside } from "@/lib/desktop";
import { useBlender, wayNames, whyNoBlender } from "@/lib/model-way";

const BLENDER = "https://www.blender.org/download/";

const looks: {
	way: ModelWay;
	about: string;
	good: string[];
	bad: string;
}[] = [
	{
		way: "blender",
		about: t("Agents model in Blender, as an artist would."),
		good: [
			t("Animals, faces, cloth and other soft shapes"),
			t("Painted textures, and skin that bends"),
			t("You can open the file and change it yourself"),
		],
		bad: t("Slower, and takes much more of this PC"),
	},
	{
		way: "code",
		about: t("Agents write a script with three.js that draws the model."),
		good: [
			t("Blocky and low-poly styles, props, buildings"),
			t("Whole maps with a lot repeated"),
			t("Nothing to install, and ready in seconds"),
		],
		bad: t("Soft, natural shapes and textures are hard"),
	},
];

/** What the cubes are for a choice, or for none yet. */
export const wayShape = (way: ModelWay | null): Shape =>
	way ? shapes[way] : shapes.either;

/** Blender or native code. What someone points at is what the cubes beside it become. */
export function WayPicker({
	value,
	onChange,
	onPoint,
}: {
	value: ModelWay | null;
	onChange: (way: ModelWay) => void;
	/** Null when the pointer is somewhere else again. */
	onPoint: (way: ModelWay | null) => void;
}) {
	const { status, isLooking, look } = useBlender();
	const problem = status ? whyNoBlender(status) : null;
	return (
		<div
			role="radiogroup"
			aria-label={t("How 3D models are made")}
			className="flex w-full flex-col gap-2.5"
		>
			{looks.map(({ way, about, good, bad }) => {
				const isChosen = value === way;
				const isBlocked = way === "blender" && problem !== null;
				return (
					<div
						key={way}
						className={cn(
							"rounded-2xl transition-colors duration-150",
							isChosen
								? "bg-[#34323b]"
								: "bg-[#1f1e24]/90 has-[button:enabled:hover]:bg-[#2a2930]",
						)}
					>
						{/* biome-ignore lint/a11y/useSemanticElements: more than a dot, it has what speaks for it inside. */}
						<button
							type="button"
							role="radio"
							aria-checked={isChosen}
							disabled={isBlocked || (way === "blender" && !status)}
							onClick={() => onChange(way)}
							onPointerEnter={() => onPoint(way)}
							onPointerLeave={() => onPoint(null)}
							onFocus={() => onPoint(way)}
							onBlur={() => onPoint(null)}
							className={cn(
								"flex w-full cursor-pointer flex-col rounded-2xl px-4 py-3 text-left disabled:cursor-default",
								isBlocked && "opacity-55",
								focusRing,
							)}
						>
							<span className="flex w-full items-center gap-3">
								<span className="min-w-0 flex-1">
									<span className="block text-base font-medium">
										{wayNames[way]}
									</span>
									<span className="text-muted-foreground text-2sm block text-pretty">
										{about}
									</span>
								</span>
								<span
									className={cn(
										"grid size-5 shrink-0 place-items-center rounded-full inset-ring transition-colors duration-150",
										isChosen
											? "bg-foreground text-background inset-ring-transparent"
											: "inset-ring-foreground/20",
									)}
								>
									{isChosen && (
										<Icon icon={TickIcon} size={12} strokeWidth={2.6} />
									)}
								</span>
							</span>
							<AnimatePresence initial={false}>
								{isChosen && (
									<motion.span
										initial={{ height: 0, opacity: 0 }}
										animate={{ height: "auto", opacity: 1 }}
										exit={{ height: 0, opacity: 0 }}
										transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
										className="block overflow-hidden"
									>
										<span className="text-2sm flex flex-col gap-1.5 pt-3 pb-0.5">
											{good.map((text) => (
												<span key={text} className="flex gap-2">
													<Icon
														icon={AddIcon}
														size={12}
														strokeWidth={2.2}
														aria-label={t("Good")}
														className="text-success mt-[0.3em] shrink-0"
													/>
													{text}
												</span>
											))}
											<span className="text-muted-foreground flex gap-2">
												<Icon
													icon={MinimizeIcon}
													size={12}
													strokeWidth={2.2}
													aria-label={t("Not so good")}
													className="mt-[0.3em] shrink-0"
												/>
												{bad}
											</span>
										</span>
									</motion.span>
								)}
							</AnimatePresence>
						</button>
						{isBlocked && (
							<div className="flex flex-wrap items-center gap-2 px-4 pb-3">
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
	);
}

/** For a game that already has models: an agent finds out how they were made. */
export function LearnSwitch({
	checked,
	onChange,
}: {
	checked: boolean;
	onChange: (isOn: boolean) => void;
}) {
	return (
		<label
			htmlFor="learn-models"
			className="flex w-full cursor-pointer items-center gap-4 px-4"
		>
			<span className="text-muted-foreground text-2sm min-w-0 flex-1 text-pretty">
				<span className="text-foreground block">
					Have an agent write down how models are made here
				</span>
				For a game that already has some. It doesn’t change them.
			</span>
			<Switch id="learn-models" checked={checked} onCheckedChange={onChange} />
		</label>
	);
}
