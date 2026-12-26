import { Icon } from "@kubyx-studio/ui/components/icon";
import {
	CloseIcon,
	MaximizeIcon,
	MinimizeIcon,
} from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

const style =
	"grid h-11 w-[46px] place-items-center text-muted-foreground transition-colors duration-100 hover:bg-selected hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2";

/** The Windows minimize, maximize and close buttons. */
function WindowControls({
	onMinimize,
	onMaximize,
	onClose,
	className,
	...props
}: React.ComponentProps<"div"> & {
	onMinimize: () => void;
	onMaximize: () => void;
	onClose: () => void;
}) {
	return (
		<div
			data-slot="window-controls"
			className={cn("flex", className)}
			{...props}
		>
			<button
				type="button"
				aria-label="Minimize"
				className={style}
				onClick={onMinimize}
			>
				<Icon icon={MinimizeIcon} size={15} />
			</button>
			<button
				type="button"
				aria-label="Maximize"
				className={style}
				onClick={onMaximize}
			>
				<Icon icon={MaximizeIcon} size={13} />
			</button>
			<button
				type="button"
				aria-label="Close"
				className={cn(style, "hover:bg-[#c0392f] hover:text-white")}
				onClick={onClose}
			>
				<Icon icon={CloseIcon} size={15} />
			</button>
		</div>
	);
}

export { WindowControls };
