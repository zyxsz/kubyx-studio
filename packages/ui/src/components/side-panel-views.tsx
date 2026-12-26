import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { Kbd } from "@kubyx-studio/ui/components/kbd";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

type PanelView<Id extends string = string> = {
	id: Id;
	label: string;
	icon: IconShape;
	/** Opens it from the panel's menu, without Ctrl. */
	shortcut: string;
	/** Something is going on in it: an agent works, or needs the user. */
	signal?: "active" | "needs-you";
	/** Why it can't be opened now. */
	unavailable?: string;
};

const signals = { active: "bg-lavender", "needs-you": "bg-warning" };

/** Switches between what the side panel can show. */
function SidePanelSwitch<Id extends string>({
	views,
	value,
	onValueChange,
	className,
}: {
	views: PanelView<Id>[];
	/** `null` while the menu shows. */
	value: Id | null;
	onValueChange: (id: Id) => void;
	className?: string;
}) {
	return (
		<SegmentedControl<string>
			aria-label="What the panel shows"
			value={value ?? ""}
			onValueChange={(id) => onValueChange(id as Id)}
			className={className}
		>
			{views.map(({ id, label, icon, signal, unavailable }) => (
				<SegmentedControlItem
					key={id}
					value={id}
					aria-label={label}
					title={unavailable ? `${label}: ${unavailable}` : label}
					disabled={Boolean(unavailable)}
				>
					<Icon icon={icon} size={15} />
					{signal && id !== value && (
						<span
							className={cn(
								"absolute top-0.5 right-1.5 size-1.5 rounded-full",
								signals[signal],
							)}
						/>
					)}
				</SegmentedControlItem>
			))}
		</SegmentedControl>
	);
}

const isWriting = (target: EventTarget | null) =>
	target instanceof HTMLElement &&
	(target.isContentEditable || /^(INPUT|TEXTAREA)$/.test(target.tagName));

/** What the side panel shows first: everything it can open. A single key opens each one, unless you're writing. */
function SidePanelMenu<Id extends string>({
	views,
	onOpen,
}: {
	views: PanelView<Id>[];
	onOpen: (id: Id) => void;
}) {
	const latest = React.useRef({ views, onOpen });
	latest.current = { views, onOpen };
	React.useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.ctrlKey || event.altKey || event.metaKey) return;
			if (isWriting(event.target)) return;
			const view = latest.current.views.find(
				({ shortcut }) => shortcut.toLowerCase() === event.key.toLowerCase(),
			);
			if (!view || view.unavailable) return;
			event.preventDefault();
			latest.current.onOpen(view.id);
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, []);
	return (
		<div
			data-slot="side-panel-menu"
			className="relative flex flex-1 flex-col items-center justify-center pb-10"
		>
			<h3 className="pb-3 text-sm font-medium">Open beside the Thread</h3>
			<div className="flex w-[min(290px,100%-32px)] flex-col gap-1.5">
				{views.map(({ id, label, icon, shortcut, unavailable }) => (
					<button
						key={id}
						type="button"
						disabled={Boolean(unavailable)}
						onClick={() => onOpen(id)}
						className={cn(
							"text-2sm disabled:text-soft bg-foreground/5 hover:bg-foreground/8 active:bg-foreground/11 disabled:bg-foreground/2 flex h-11 cursor-pointer items-center gap-3 rounded-2xl px-3.5 text-left font-medium transition-colors duration-100 select-none disabled:cursor-default",
							focusRing,
						)}
					>
						<Icon icon={icon} />
						{label}
						<span className="ml-auto font-normal">
							{unavailable ? (
								<span className="text-xs">{unavailable}</span>
							) : (
								<Kbd>{shortcut}</Kbd>
							)}
						</span>
					</button>
				))}
			</div>
		</div>
	);
}

export { type PanelView, SidePanelMenu, SidePanelSwitch };
