import { Icon } from "@kubyx-studio/ui/components/icon";
import { PlaceIcon } from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

/** The game's picture from Roblox, or the place icon until there is one. */
function PlaceImage({ src, className }: { src?: string; className?: string }) {
	const [failed, setFailed] = React.useState<string>();
	return (
		<span
			data-slot="place-image"
			className={cn(
				"bg-muted relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-[11px] after:absolute after:inset-0 after:rounded-[inherit] after:inset-ring after:inset-ring-white/12",
				className,
			)}
		>
			{src && src !== failed ? (
				<img
					src={src}
					alt=""
					className="size-full object-cover"
					onError={() => setFailed(src)}
				/>
			) : (
				<Icon icon={PlaceIcon} size={18} className="text-soft" />
			)}
		</span>
	);
}

/** One Roblox place, with where it comes from. */
function PlaceItem({
	name,
	image,
	isStart = false,
	facts,
	aside,
	onOpen,
	className,
	children,
}: {
	name: string;
	image?: string;
	/** Players start here. */
	isStart?: boolean;
	/** Short facts, such as its id and its Rojo project. */
	facts: React.ReactNode[];
	/** What its Studio does right now. */
	aside?: React.ReactNode;
	/** The whole row leads to the place's own page. */
	onOpen?: () => void;
	className?: string;
	/** Buttons. */
	children?: React.ReactNode;
}) {
	return (
		<div
			data-slot="place-item"
			className={cn(
				"hover:bg-hover relative flex items-center gap-3.5 py-3 pr-2.5 pl-3 transition-colors duration-100 first:rounded-t-2xl last:rounded-b-2xl",
				className,
			)}
		>
			<PlaceImage src={image} />
			<div className="min-w-0 flex-1">
				<p className="flex min-w-0 items-center gap-2 text-sm">
					{onOpen ? (
						<button
							type="button"
							onClick={onOpen}
							className={cn(
								// It covers the row, and the row's own buttons sit above it.
								"min-w-0 cursor-pointer truncate rounded-[5px] font-medium after:absolute after:inset-0",
								focusRing,
							)}
						>
							{name}
						</button>
					) : (
						<span className="truncate font-medium">{name}</span>
					)}
					{isStart && (
						<span className="text-muted-foreground bg-foreground/8 text-2xs shrink-0 rounded-full px-2 py-0.5">
							Players start here
						</span>
					)}
				</p>
				<p className="text-soft flex min-w-0 items-center gap-2 pt-0.5 text-xs">
					{facts.map((fact, index) => (
						<React.Fragment key={index}>
							{index > 0 && (
								<span
									aria-hidden="true"
									className="bg-foreground/25 size-[3px] shrink-0 rounded-full"
								/>
							)}
							<span className={index > 0 ? "min-w-0 truncate" : "shrink-0"}>
								{fact}
							</span>
						</React.Fragment>
					))}
				</p>
			</div>
			{aside}
			<div className="relative z-1 flex shrink-0 items-center gap-1">
				{children}
			</div>
		</div>
	);
}

export { PlaceImage, PlaceItem };
