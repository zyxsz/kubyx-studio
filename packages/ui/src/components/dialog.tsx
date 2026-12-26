import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { CloseIcon } from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

/** A question or a small form in front of everything. Esc, the X and a click outside close it. */
function Dialog({
	open,
	onOpenChange,
	title,
	description,
	initialFocus,
	isBare = false,
	className,
	children,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	description?: string;
	/** `false` for something to read, so no button looks chosen. */
	initialFocus?: DialogPrimitive.Popup.Props["initialFocus"];
	/** It lays out everything itself, also its title. This one is only read out loud. */
	isBare?: boolean;
	className?: string;
	children?: React.ReactNode;
}) {
	return (
		<DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-[#0b0a0d]/55 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
				<DialogPrimitive.Popup
					data-slot="dialog"
					initialFocus={initialFocus}
					className={cn(
						"bg-dialog text-popover-foreground shadow-dialog inset-ring-border ease-swift fixed top-[round(50%,1px)] left-[round(50%,1px)] z-50 flex max-h-[calc(100vh-64px)] w-110 max-w-[calc(100vw-48px)] [translate:round(-50%,1px)_round(-50%,1px)] flex-col gap-4 overflow-y-auto rounded-[20px] p-5 text-sm inset-ring transition-[opacity,scale] duration-200 will-change-[opacity,scale] outline-none data-ending-style:scale-98 data-ending-style:opacity-0 data-ending-style:duration-100 data-starting-style:scale-98 data-starting-style:opacity-0",
						isBare && "gap-0 p-0",
						className,
					)}
				>
					<header className={isBare ? "sr-only" : "pr-8"}>
						<DialogPrimitive.Title className="text-base font-medium">
							{title}
						</DialogPrimitive.Title>
						{description && (
							<DialogPrimitive.Description className="text-muted-foreground pt-0.5 text-pretty">
								{description}
							</DialogPrimitive.Description>
						)}
					</header>
					{children}
					<DialogPrimitive.Close
						render={
							<Button
								variant="ghost"
								size="icon"
								aria-label="Close"
								className="absolute top-3.5 right-3.5"
							/>
						}
					>
						<Icon icon={CloseIcon} size={15} />
					</DialogPrimitive.Close>
				</DialogPrimitive.Popup>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="dialog-footer"
			className={cn("flex justify-end gap-2 pt-1", className)}
			{...props}
		/>
	);
}

export { Dialog, DialogFooter };
