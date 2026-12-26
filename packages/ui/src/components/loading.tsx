import { AnimatedValue } from "@kubyx-studio/ui/components/animated-value";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { PixelLight } from "@kubyx-studio/ui/components/pixel-light";
import { Spinner } from "@kubyx-studio/ui/components/spinner";
import { CheckIcon } from "@kubyx-studio/ui/lib/icons";
import { spring, swift } from "@kubyx-studio/ui/lib/motion";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { AnimatePresence, motion } from "motion/react";
import type * as React from "react";

/** Fills a place while it loads. Say what's loading. With `steps`, it also shows how far along it is. */
function Loading({
	title,
	detail,
	steps,
	current = 0,
	media,
	className,
}: {
	title: string;
	detail?: string;
	steps?: string[];
	/** Which step is running. */
	current?: number;
	/** Sits inside the ring, such as the game's icon. */
	media?: React.ReactNode;
	className?: string;
}) {
	return (
		<div
			data-slot="loading"
			className={cn(
				"flex w-full min-w-0 flex-1 flex-col items-center justify-center gap-6 p-8 text-center",
				className,
			)}
		>
			<div className="relative grid h-30 w-72 max-w-full place-items-center">
				<PixelLight
					active
					className="[mask:radial-gradient(closest-side,#000_30%,transparent)]"
					sources={[{ type: "pool", x: 0.5, y: 0.5, size: 95, strength: 0.7 }]}
				/>
				<Spinner className="text-lavender absolute size-18 *:[stroke-width:1.3]" />
				<div className="bg-muted inset-ring-foreground/10 relative size-12 overflow-hidden rounded-full inset-ring *:size-full *:object-cover">
					{media}
				</div>
			</div>
			<div className="flex flex-col items-center gap-1">
				<p className="text-base font-medium">{title}</p>
				{detail && (
					<p className="text-muted-foreground text-sm">
						<AnimatedValue id={detail}>{detail}</AnimatedValue>
					</p>
				)}
			</div>
			{steps && (
				<ol className="text-2sm flex flex-col gap-2 text-left">
					{steps.map((step, index) => {
						const state =
							index < current ? "done" : index === current ? "now" : "next";
						return (
							<li
								key={step}
								className={cn(
									"text-faint flex items-center gap-2.5 transition-colors duration-300",
									state === "now" && "text-foreground",
									state === "done" && "text-muted-foreground",
								)}
							>
								<span className="grid size-4 place-items-center *:col-start-1 *:row-start-1">
									<AnimatePresence initial={false}>
										<motion.span
											key={state}
											initial={{ opacity: 0, scale: 0.6 }}
											animate={{ opacity: 1, scale: 1 }}
											exit={{ opacity: 0, scale: 0.6 }}
											transition={state === "done" ? spring : swift}
										>
											{state === "done" && (
												<Icon icon={CheckIcon} className="text-success" />
											)}
											{state === "now" && <Spinner className="size-3.5" />}
											{state === "next" && (
												<span className="bg-faint/60 m-[5px] block size-1.5 rounded-full" />
											)}
										</motion.span>
									</AnimatePresence>
								</span>
								{step}
							</li>
						);
					})}
				</ol>
			)}
		</div>
	);
}

/** One line of waiting, for lists, menus and panels. */
function LoadingLine({
	className,
	children,
	...props
}: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="loading-line"
			className={cn(
				"text-muted-foreground text-2sm flex h-8 items-center gap-2.5",
				className,
			)}
			{...props}
		>
			<Spinner className="size-3.5" />
			{children}
		</div>
	);
}

/** Dims something that's being refreshed, without hiding it. */
function LoadingOverlay({
	active,
	label,
	className,
	children,
}: {
	active: boolean;
	label: string;
	className?: string;
	children: React.ReactNode;
}) {
	return (
		<div
			data-slot="loading-overlay"
			aria-busy={active}
			className={cn("relative overflow-hidden", className)}
		>
			{children}
			<AnimatePresence>
				{active && (
					<motion.div
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0 }}
						transition={swift}
						className="absolute inset-0 grid place-items-center bg-[#0b0a0d]/60"
					>
						<motion.div
							initial={{ y: 8, scale: 0.96 }}
							animate={{ y: 0, scale: 1 }}
							exit={{ y: 4, scale: 0.98 }}
							transition={spring}
							className="bg-popover shadow-float inset-ring-border text-2sm flex items-center gap-2.5 rounded-full py-2 pr-4 pl-3 inset-ring"
						>
							<Spinner className="text-lavender" />
							{label}
						</motion.div>
					</motion.div>
				)}
			</AnimatePresence>
		</div>
	);
}

export { Loading, LoadingLine, LoadingOverlay };
