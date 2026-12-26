import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@kubyx-studio/ui/components/tooltip";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

/** A button with a card. Point at it to see the card, or click to keep it open. */
function Peek({
	label,
	card,
	onOpen,
	side = "bottom",
	align = "end",
	className,
	cardClassName,
	children,
}: {
	label: string;
	card: React.ReactNode;
	/** Each time the card shows up. */
	onOpen?: () => void;
	side?: "bottom" | "right";
	align?: "center" | "end";
	className?: string;
	cardClassName?: string;
	children: React.ReactNode;
}) {
	const [isPointed, setIsPointed] = React.useState(false);
	/** A click keeps it open, until the next one. */
	const [isKept, setIsKept] = React.useState(false);
	const button = React.useRef<HTMLButtonElement>(null);
	const content = React.useRef<HTMLDivElement>(null);
	const isOpen = isPointed || isKept;
	const latest = React.useRef(onOpen);
	latest.current = onOpen;
	React.useEffect(() => {
		if (isOpen) latest.current?.();
	}, [isOpen]);
	React.useEffect(() => {
		if (!isKept) return;
		const close = (event: Event) => {
			const { target } = event;
			if (event instanceof KeyboardEvent && event.key !== "Escape") return;
			if (
				target instanceof Node &&
				event.type === "pointerdown" &&
				(button.current?.contains(target) || content.current?.contains(target))
			) {
				return;
			}
			setIsKept(false);
			setIsPointed(false);
		};
		window.addEventListener("pointerdown", close, true);
		// Before the tooltip, which would keep it to itself.
		window.addEventListener("keydown", close, true);
		return () => {
			window.removeEventListener("pointerdown", close, true);
			window.removeEventListener("keydown", close, true);
		};
	}, [isKept]);
	return (
		<Tooltip open={isOpen} onOpenChange={setIsPointed}>
			<TooltipTrigger
				delay={150}
				closeOnClick={false}
				render={
					<button
						ref={button}
						type="button"
						aria-expanded={isOpen}
						onClick={() => {
							setIsKept(!isKept);
							setIsPointed(!isKept);
						}}
						aria-label={label}
						className={cn(
							"hover:bg-hover data-popup-open:bg-hover focus-visible:outline-ring flex h-8 cursor-pointer items-center rounded-[9px] px-2 transition-colors duration-100 focus-visible:outline-2",
							className,
						)}
					/>
				}
			>
				{children}
			</TooltipTrigger>
			<TooltipContent
				ref={content}
				side={side}
				align={align}
				className={cn("w-76 max-w-none rounded-2xl p-3.5", cardClassName)}
			>
				{card}
			</TooltipContent>
		</Tooltip>
	);
}

export { Peek };
