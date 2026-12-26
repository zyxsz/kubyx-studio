import {
	RailIcon,
	type RailIconName,
} from "@kubyx-studio/ui/components/rail-icon";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

/** The narrow bar at the edge of the window, with the pages of the app. It stays when the Sidebar is hidden. */
function Rail({
	logo,
	className,
	children,
	...props
}: React.ComponentProps<"nav"> & {
	/** Sits in the title bar. */
	logo?: React.ReactNode;
}) {
	return (
		<nav
			data-slot="rail"
			aria-label="Pages"
			className={cn(
				"border-divider flex h-full w-full flex-col gap-0.5 border-r bg-[#111015] px-1 pb-3",
				className,
			)}
			{...props}
		>
			<div
				data-tauri-drag-region
				className="-mx-1 grid h-11 shrink-0 place-items-center"
			>
				{logo}
			</div>
			{children}
		</nav>
	);
}

/** One page. Its dot says that something is in there or going on. */
function RailItem({
	icon,
	order,
	about,
	dot,
	className,
	children,
	onPointerEnter,
	...props
}: React.ComponentProps<"button"> & {
	icon: RailIconName;
	/** Its place in the bar, so the icons appear one after another. */
	order?: number;
	/** Shown while you point at it, such as "3 open". */
	about?: string;
	/** `some` is something in it, `on` is work going on, and `recording` runs right now. */
	dot?: "some" | "on" | "recording";
	/** Its name. */
	children: React.ReactNode;
}) {
	const mark = React.useRef<{ play: () => void }>(null);
	return (
		<button
			type="button"
			onPointerEnter={(event) => {
				// The page you're on stays still.
				if (!props["aria-current"]) mark.current?.play();
				onPointerEnter?.(event);
			}}
			data-slot="rail-item"
			title={about}
			className={cn(
				"text-soft hover:text-foreground hover:bg-hover active:bg-pressed aria-[current=page]:bg-selected aria-[current=page]:text-foreground disabled:text-faint flex h-14 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl transition-colors duration-100 select-none disabled:pointer-events-none",
				focusRing,
				className,
			)}
			{...props}
		>
			<span className="relative">
				<RailIcon ref={mark} name={icon} order={order} />
				{dot && (
					<span
						data-dot={dot}
						className={cn(
							"absolute -top-0.5 -right-1 size-1.5 rounded-[2px]",
							{
								some: "bg-lavender/80",
								on: "bg-success",
								recording: "bg-destructive animate-pulse",
							}[dot],
						)}
					/>
				)}
			</span>
			<span className="text-[10.5px] leading-none font-medium tabular-nums">
				{children}
			</span>
		</button>
	);
}

export { Rail, RailItem };
