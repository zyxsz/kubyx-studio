import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Spinner } from "@kubyx-studio/ui/components/spinner";
import {
	AlertIcon,
	CloseIcon,
	InfoIcon,
	SuccessIcon,
} from "@kubyx-studio/ui/lib/icons";
import { spring } from "@kubyx-studio/ui/lib/motion";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { AnimatePresence, motion } from "motion/react";
import type * as React from "react";
import { Toaster as Sonner, type ToasterProps, toast } from "sonner";

type ToastKind = "info" | "success" | "warning" | "error" | "loading";

const kinds = {
	info: { icon: InfoIcon, style: "bg-foreground/9 text-foreground/90" },
	success: { icon: SuccessIcon, style: "bg-success/15 text-success" },
	warning: { icon: AlertIcon, style: "bg-warning/15 text-warning" },
	error: { icon: AlertIcon, style: "bg-destructive/16 text-destructive" },
	loading: { icon: null, style: "bg-foreground/9 text-lavender" },
} as const;

type ToastContent = {
	kind?: ToastKind;
	title: string;
	description?: string;
	/** A picture of the result, on the right. */
	media?: React.ReactNode;
	action?: { label: string; onClick: () => void };
};

function Toast({
	kind = "info",
	title,
	description,
	media,
	action,
	onClose,
}: ToastContent & { onClose: () => void }) {
	const { icon, style } = kinds[kind];
	return (
		<div
			data-slot="toast"
			role={kind === "error" ? "alert" : "status"}
			className="group/toast bg-popover text-popover-foreground shadow-dialog inset-ring-border text-2sm relative flex w-90 max-w-[calc(100vw-32px)] items-start gap-3 rounded-2xl p-3 inset-ring"
		>
			<span
				className={cn(
					"grid size-9 shrink-0 place-items-center rounded-[10px] transition-colors duration-300 *:col-start-1 *:row-start-1",
					style,
				)}
			>
				<AnimatePresence initial={false}>
					<motion.span
						key={kind}
						initial={{ opacity: 0, scale: 0.5, rotate: -20 }}
						animate={{ opacity: 1, scale: 1, rotate: 0 }}
						exit={{ opacity: 0, scale: 0.5 }}
						transition={spring}
					>
						{icon ? <Icon icon={icon} size={18} /> : <Spinner />}
					</motion.span>
				</AnimatePresence>
			</span>
			<div
				className={cn(
					"flex min-w-0 flex-1 flex-col",
					description || action ? "pt-0.5" : "self-center",
				)}
			>
				<p className="font-medium">{title}</p>
				{description && (
					<p className="text-muted-foreground text-pretty">{description}</p>
				)}
				{action && (
					<Button
						variant="secondary"
						size="sm"
						className="mt-2 self-start"
						onClick={() => {
							action.onClick();
							onClose();
						}}
					>
						{action.label}
					</Button>
				)}
			</div>
			{media && (
				<span className="relative h-9 w-15 shrink-0 self-center overflow-hidden rounded-lg *:size-full *:object-cover after:absolute after:inset-0 after:rounded-[inherit] after:inset-ring after:inset-ring-white/14">
					{media}
				</span>
			)}
			<button
				type="button"
				aria-label="Dismiss"
				onClick={onClose}
				className="text-foreground shadow-float focus-visible:outline-ring absolute -top-1.5 -right-1.5 grid size-5.5 cursor-pointer place-items-center rounded-full bg-[#46444c] opacity-0 transition-opacity duration-100 group-hover/toast:opacity-100 focus-visible:opacity-100 focus-visible:outline-2"
			>
				<Icon icon={CloseIcon} size={12} strokeWidth={2.2} />
			</button>
		</div>
	);
}

/**
 * Shows a toast and returns its id. Pass that id again to change it in place, such as from "loading" to "success".
 * Problems stay until dismissed.
 */
function notify(
	content: ToastContent,
	{
		id,
		stays = content.kind === "loading" || content.kind === "error",
	}: {
		id?: string | number;
		/** Until it's dismissed. */
		stays?: boolean;
	} = {},
): string | number {
	return toast.custom(
		(current) => <Toast {...content} onClose={() => toast.dismiss(current)} />,
		{ id, duration: stays ? Number.POSITIVE_INFINITY : 5000 },
	);
}

/** Takes a toast away whose reason is gone. */
const dismiss = (id: string | number) => void toast.dismiss(id);

/** Put this once in the app. */
function Toaster(props: ToasterProps) {
	return (
		<Sonner
			theme="dark"
			gap={10}
			// Below the window buttons, and never over the message box.
			position="top-right"
			offset={{ top: 54, right: 20 }}
			toastOptions={{ unstyled: true }}
			style={
				{ "--width": "360px", fontFamily: "inherit" } as React.CSSProperties
			}
			{...props}
		/>
	);
}

export { dismiss, notify, Toast, Toaster, type ToastKind };
