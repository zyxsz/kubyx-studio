import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import type * as React from "react";

/**
 * Something as large as the window, such as the code editor, in front of everything. Esc belongs to what's inside: it
 * closes a list or a search there, and never all of it by accident.
 */
function WindowDialog({
	open,
	onClose,
	label,
	children,
}: {
	open: boolean;
	onClose: () => void;
	/** What it is, for people who can't see it. */
	label: string;
	children: React.ReactNode;
}) {
	return (
		<DialogPrimitive.Root
			open={open}
			onOpenChange={(isOpen, details) => {
				if (isOpen) return;
				if (details.reason === "escape-key") details.cancel();
				else onClose();
			}}
		>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-[#0b0a0d]/65 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
				<DialogPrimitive.Popup
					data-slot="window-dialog"
					initialFocus={false}
					className="shadow-dialog ease-swift text-foreground after:inset-ring-foreground/10 fixed inset-x-[max(20px,2.5vw)] top-7 bottom-7 z-50 overflow-hidden rounded-[20px] bg-[#131216] text-sm transition-[opacity,scale] duration-200 outline-none after:pointer-events-none after:absolute after:inset-0 after:z-30 after:rounded-[inherit] after:inset-ring data-ending-style:scale-98 data-ending-style:opacity-0 data-ending-style:duration-100 data-starting-style:scale-98 data-starting-style:opacity-0"
				>
					<DialogPrimitive.Title className="sr-only">
						{label}
					</DialogPrimitive.Title>
					{children}
				</DialogPrimitive.Popup>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}

export { WindowDialog };
