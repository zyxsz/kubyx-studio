import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { AnimatedValue } from "@kubyx-studio/ui/components/animated-value";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { PixelLight } from "@kubyx-studio/ui/components/pixel-light";
import {
	AgentIcon,
	type Provider,
} from "@kubyx-studio/ui/components/provider-icon";
import {
	ThreadStatus,
	type ThreadStatusName,
} from "@kubyx-studio/ui/components/thread-status";
import { useFollow } from "@kubyx-studio/ui/hooks/use-follow";
import {
	ArrowRightIcon,
	BranchIcon,
	CheckIcon,
	EditIcon,
	ForkIcon,
	IssueIcon,
	SwitchIcon,
} from "@kubyx-studio/ui/lib/icons";
import { spring, swift } from "@kubyx-studio/ui/lib/motion";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import * as React from "react";

const rowStyle = cn(
	"ease-swift hover:bg-hover text-2sm w-full cursor-pointer rounded-[9px] pr-2 pl-[11px] text-left transition-colors duration-100 select-none",
	"disabled:text-faint disabled:**:text-faint disabled:pointer-events-none",
	focusRing,
);

/** The slim column on the left. Solid and darker than the Thread, so the two never blend. */
function Sidebar({
	className,
	children,
	...props
}: React.ComponentProps<"aside">) {
	const group = React.useId();
	return (
		<aside
			data-slot="sidebar"
			className={cn(
				"border-divider bg-sidebar relative isolate flex h-full w-66 min-w-0 shrink-0 flex-col overflow-hidden border-r px-2.5 pb-3",
				className,
			)}
			{...props}
		>
			<LayoutGroup id={group}>{children}</LayoutGroup>
		</aside>
	);
}

/** Half of what the circle needs above and below its center, and how far that is from the bottom while there's room. */
const ORBIT = 88;
const FROM_BOTTOM = 290;
/** As long as its opacity takes to change. */
const FADE = 300;

/**
 * Holds the lists of Threads. In the free room between them, each working agent circles as a comet. The circle stays
 * where it is while the lists change, and only glides out of the way when one of them needs the room.
 */
function SidebarBody({
	comets = 0,
	children,
}: {
	comets?: number;
	/** Has a SidebarSpace in it. */
	children: React.ReactNode;
}) {
	const body = React.useRef<HTMLDivElement>(null);
	const circle = React.useRef<HTMLDivElement>(null);
	const follow = useFollow(circle);
	const known = React.useRef(new Set<string>());
	const [isShown, setIsShown] = React.useState(false);
	React.useLayoutEffect(() => {
		const box = body.current;
		if (!box) return;
		let height = 0;
		/** When there was no more room for it. Before it was ever placed, that was long ago. */
		let hiddenAt: number | undefined = 0;
		const place = () => {
			const space = box.querySelector<HTMLElement>(
				":scope > [data-slot=sidebar-space]",
			);
			if (!space) return;
			const from = space.offsetTop + ORBIT;
			const to = space.offsetTop + space.offsetHeight - ORBIT;
			setIsShown(to >= from);
			if (to < from) {
				hiddenAt ??= performance.now();
				return;
			}
			const wasUnseen =
				hiddenAt !== undefined && performance.now() - hiddenAt > FADE;
			hiddenAt = undefined;
			const rest = box.offsetHeight - FROM_BOTTOM;
			const next = Math.min(Math.max(rest, from), to);
			// Nobody saw where it was, or the window got another size. That isn't worth a glide.
			follow(next, wasUnseen || box.offsetHeight !== height);
			height = box.offsetHeight;
		};
		const resizes = new ResizeObserver(place);
		resizes.observe(box);
		for (const child of box.children) resizes.observe(child);
		return () => resizes.disconnect();
	}, [follow]);
	return (
		<div
			ref={body}
			data-slot="sidebar-body"
			className="relative flex min-h-0 flex-1 flex-col"
		>
			<div
				ref={circle}
				data-slot="sidebar-circle"
				aria-hidden="true"
				className={cn(
					"pointer-events-none absolute inset-x-0 -top-34 -z-1 h-68 transition-opacity duration-300",
					!isShown && "opacity-0",
				)}
			>
				<PixelLight
					active={comets > 0}
					sources={[{ type: "pool", x: 0.5, y: 0.5, size: 70, strength: 0.4 }]}
					orbits={{ rings: [27, 51, 78], comets }}
				/>
			</div>
			<KnownThreads value={known}>{children}</KnownThreads>
		</div>
	);
}

/** The room between two sections, which pushes the second one to the bottom. */
function SidebarSpace() {
	return (
		<div
			data-slot="sidebar-space"
			aria-hidden="true"
			className="min-h-0 flex-1"
		/>
	);
}

/** Scrolls when there's a lot in it. Until then nothing is cut off, so a Thread can glide from one list to another. */
function SidebarContent({
	className,
	children,
	...props
}: Omit<React.ComponentProps<typeof motion.div>, "children"> & {
	children?: React.ReactNode;
}) {
	const box = React.useRef<HTMLDivElement>(null);
	const content = React.useRef<HTMLDivElement>(null);
	const [isFull, setIsFull] = React.useState(false);
	React.useLayoutEffect(() => {
		const [outer, inner] = [box.current, content.current];
		if (!outer || !inner) return;
		const check = () => setIsFull(inner.offsetHeight > outer.clientHeight + 1);
		const resizes = new ResizeObserver(check);
		resizes.observe(outer);
		resizes.observe(inner);
		return () => resizes.disconnect();
	}, []);
	return (
		<motion.div
			ref={box}
			layoutScroll
			data-slot="sidebar-content"
			className={cn(
				"-mx-1 min-h-0 flex-1 px-1",
				isFull &&
					"[scrollbar-width:none] overflow-y-auto [mask:linear-gradient(transparent,#000_10px,#000_calc(100%-14px),transparent)]",
				className,
			)}
			{...props}
		>
			<div ref={content} className="flex flex-col pb-2">
				{children}
			</div>
		</motion.div>
	);
}

/** Grows and shrinks with what's in it, instead of pushing everything else away at once. */
function Collapse({
	open,
	children,
}: {
	open: boolean;
	children: React.ReactNode;
}) {
	return (
		<AnimatePresence initial={false}>
			{open && (
				<motion.div
					initial={{ height: 0, opacity: 0 }}
					animate={{ height: "auto", opacity: 1 }}
					exit={{ height: 0, opacity: 0 }}
					transition={{ ...swift, duration: 0.26 }}
					className="overflow-hidden"
				>
					{children}
				</motion.div>
			)}
		</AnimatePresence>
	);
}

/** Without Threads in it, a section is there but takes no room. That way they can glide in and out. */
function SidebarSection({
	title,
	count,
	empty = false,
	className,
	children,
	...props
}: React.ComponentProps<"section"> & {
	title?: string;
	count?: number;
	empty?: boolean;
}) {
	return (
		<section
			data-slot="sidebar-section"
			aria-hidden={empty || undefined}
			className={cn("flex flex-col gap-0.5", className)}
			{...props}
		>
			{title && (
				<motion.div layout="position" transition={spring}>
					<Collapse open={!empty}>
						<h2 className="text-soft flex justify-between px-[11px] pt-3 pr-2 pb-1 text-xs font-medium">
							{title}
							{count !== undefined && (
								<span className="font-normal tabular-nums">
									<AnimatedValue id={String(count)}>{count}</AnimatedValue>
								</span>
							)}
						</h2>
					</Collapse>
				</motion.div>
			)}
			{children}
		</section>
	);
}

/**
 * A section that's always in reach at the bottom, and opens upward. For things that are put away, such as settled
 * Threads. Without any, it takes no room.
 */
function SidebarDrawer({
	title,
	count,
	defaultOpen = false,
	children,
}: {
	title: string;
	count: number;
	defaultOpen?: boolean;
	children: React.ReactNode;
}) {
	const [isOpen, setIsOpen] = React.useState(defaultOpen);
	const id = React.useId();
	return (
		<section data-slot="sidebar-drawer" className="mb-2.5 shrink-0">
			<Collapse open={count > 0}>
				<button
					type="button"
					aria-expanded={isOpen}
					aria-controls={id}
					onClick={() => setIsOpen(!isOpen)}
					className={cn(
						rowStyle,
						"text-soft hover:text-foreground flex h-7.5 items-center text-xs font-medium",
					)}
				>
					{title}
					<span className="ml-auto font-normal tabular-nums">
						<AnimatedValue id={String(count)}>{count}</AnimatedValue>
					</span>
					<Icon
						icon={ArrowRightIcon}
						size={13}
						className={cn(
							"ease-swift ml-1.5 transition-[rotate] duration-200",
							isOpen && "-rotate-90",
						)}
					/>
				</button>
			</Collapse>
			<AnimatePresence initial={false}>
				{isOpen && count > 0 && (
					<motion.div
						id={id}
						initial={{ height: 0, opacity: 0 }}
						animate={{ height: "auto", opacity: 1 }}
						exit={{ height: 0, opacity: 0 }}
						transition={{ ...swift, duration: 0.26 }}
						className="-mx-1 overflow-hidden px-1"
					>
						<motion.div
							layoutScroll
							className="flex max-h-[26vh] [scrollbar-width:none] flex-col gap-0.5 overflow-y-auto pt-0.5 pb-1"
						>
							{children}
						</motion.div>
					</motion.div>
				)}
			</AnimatePresence>
		</section>
	);
}

/** Threads this Sidebar has shown. One that shows up in another list only moved. */
const KnownThreads = React.createContext<React.RefObject<Set<string>> | null>(
	null,
);

/** Threads that glide to their new place when they're added, removed, or move to another list in the same Sidebar. */
function ThreadList<Thread extends { id: string }>({
	threads,
	children,
}: {
	threads: Thread[];
	children: (thread: Thread) => React.ReactNode;
}) {
	const known = React.use(KnownThreads);
	React.useEffect(() => {
		for (const { id } of threads) known?.current.add(id);
	}, [threads, known]);
	return (
		<AnimatePresence initial={false} mode="popLayout">
			{threads.map((thread) => (
				<motion.div
					key={thread.id}
					layout="position"
					layoutId={thread.id}
					// A row looks different in the other list. Fading between the two would show both on top of each other.
					layoutCrossfade={false}
					initial={known?.current.has(thread.id) ? false : { opacity: 0 }}
					animate={{ opacity: 1 }}
					exit={{ opacity: 0, transition: { duration: 0 } }}
					transition={spring}
				>
					{children(thread)}
				</motion.div>
			))}
		</AnimatePresence>
	);
}

function SidebarFooter({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="sidebar-footer"
			className={cn(
				"border-divider flex shrink-0 flex-col gap-2 border-t px-[11px] pt-3",
				className,
			)}
			{...props}
		/>
	);
}

/** The user began to write here and didn't send it. */
function DraftMark() {
	return (
		<span
			role="img"
			aria-label="Has a message you didn’t send"
			title="You began to write here"
			data-slot="draft-mark"
			className="animate-in fade-in zoom-in-75 text-warning grid shrink-0 place-items-center duration-200"
		>
			<Icon icon={EditIcon} size={13} />
		</span>
	);
}

function SidebarItem({
	icon,
	hint,
	hasDraft = false,
	children,
	className,
	render,
	...props
}: useRender.ComponentProps<"button"> & {
	icon: IconShape;
	/** A shortcut or a count, on the right. */
	hint?: React.ReactNode;
	/** Something is written there and wasn't sent. */
	hasDraft?: boolean;
}) {
	return useRender({
		defaultTagName: "button",
		render,
		props: mergeProps<"button">(
			{
				className: cn(
					rowStyle,
					"aria-[current=page]:bg-selected flex h-8 items-center gap-[9px]",
					className,
				),
				children: (
					<>
						<Icon icon={icon} className="text-muted-foreground" />
						<span className="truncate">{children}</span>
						{hasDraft && <DraftMark />}
						{hint !== undefined && (
							<span className="text-soft ml-auto text-xs tabular-nums">
								{hint}
							</span>
						)}
					</>
				),
			},
			props,
		),
		state: { slot: "sidebar-item" },
	});
}

/** The Project that's open, with its game's picture. It leads to all of them. */
function ProjectSwitcher({
	name,
	detail,
	image,
	className,
	...props
}: React.ComponentProps<"button"> & {
	name: string;
	/** What goes on in it. */
	detail: React.ReactNode;
	/** The game's icon. */
	image: React.ReactNode;
}) {
	return (
		<button
			type="button"
			data-slot="project-switcher"
			className={cn(
				"group/project bg-foreground/4 hover:bg-foreground/7 active:bg-foreground/9 flex w-full cursor-pointer items-center gap-3 rounded-2xl p-2 text-left transition-colors duration-150 select-none",
				focusRing,
				className,
			)}
			{...props}
		>
			<span className="relative size-11 shrink-0 overflow-hidden rounded-xl shadow-[0_1px_3px_rgb(0_0_0/50%)] *:size-full *:rounded-none *:object-cover after:absolute after:inset-0 after:rounded-[inherit] after:inset-ring after:inset-ring-white/14">
				{image}
			</span>
			<span className="flex min-w-0 flex-1 flex-col gap-0.5">
				<span className="truncate text-sm font-medium">{name}</span>
				<span className="text-muted-foreground flex min-w-0 items-center gap-1.5 truncate text-xs">
					{detail}
				</span>
			</span>
			<Icon
				icon={SwitchIcon}
				size={14}
				className="text-soft group-hover/project:text-foreground mr-1 transition-colors duration-150"
			/>
		</button>
	);
}

/** A Thread: its Provider, branch, status and time. Once it's over, one line is enough. */
function ThreadItem({
	provider,
	isKubyx,
	forkedFrom,
	branch,
	issue,
	status,
	since,
	justDone = false,
	hasDraft = false,
	reason,
	action,
	children,
	className,
	render,
	...props
}: useRender.ComponentProps<"button"> & {
	provider: Provider;
	/** The app's own agent works in it. */
	isKubyx?: boolean;
	/** The Thread it's a copy of. */
	forkedFrom?: { title: string; onClick: () => void };
	/** Leave it out for a folder without git. */
	branch?: string;
	/** What it works on. More telling than the branch, so it takes its place. */
	issue?: string;
	status: ThreadStatusName;
	since: number;
	/** It finished a moment ago and still stands with the working ones, so it keeps their shape. */
	justDone?: boolean;
	/** Something is written in it and wasn't sent. */
	hasDraft?: boolean;
	/** Why it needs you or is waiting, such as "Waiting on 2 subagents". */
	reason?: string;
	/** Takes the time's place on hover, such as settling a Thread that's done. */
	action?: { icon: IconShape; label: string; onClick: () => void };
}) {
	const isOver = !justDone && (status === "done" || status === "idle");
	const time = justDone ? (
		<span
			data-slot="thread-status"
			className="text-success text-2xs animate-in fade-in-0 flex shrink-0 items-center gap-1 duration-200"
		>
			<Icon icon={CheckIcon} size={13} />
			Done
		</span>
	) : (
		<ThreadStatus
			status={status}
			since={since}
			className={cn(
				action &&
					(isOver
						? "group-focus-within/row:hidden group-hover/row:hidden"
						: "transition-opacity duration-100 group-focus-within/row:opacity-0 group-hover/row:opacity-0"),
			)}
		/>
	);
	const label = action && (
		<>
			<Icon icon={action.icon} size={13} />
			{action.label}
		</>
	);
	const labelStyle = "text-2xs h-5.5 gap-1 px-1.5";
	const item = useRender({
		defaultTagName: "button",
		render,
		props: mergeProps<"button">(
			{
				title: reason ?? (isOver && branch ? `On ${branch}` : undefined),
				className: cn(
					rowStyle,
					"group/thread aria-[current=page]:bg-selected grid shrink-0 gap-x-[11px]",
					isOver
						? "h-8 grid-cols-[14px_minmax(0,1fr)_auto] items-center"
						: "min-h-12 grid-cols-[14px_minmax(0,1fr)] gap-y-[3px] pt-[5px] pb-1.5",
					className,
				),
				children: (
					<>
						<AgentIcon
							provider={provider}
							isKubyx={isKubyx}
							active={status === "working"}
							className={cn(
								isKubyx ? "text-foreground/85" : "text-soft",
								"group-aria-[current=page]/thread:text-foreground",
								!isOver && "mt-0.5",
							)}
						/>
						<span className="flex min-w-0 items-center gap-1">
							<span className="text-foreground/85 group-aria-[current=page]/thread:text-foreground truncate group-aria-[current=page]/thread:font-medium">
								{children}
							</span>
							{hasDraft && <DraftMark />}
							{forkedFrom && (
								// biome-ignore lint/a11y/noStaticElementInteractions: the row is a link already, and the title bar has a button for it.
								// biome-ignore lint/a11y/useKeyWithClickEvents: the same.
								<span
									data-slot="thread-fork"
									title={`Forked from “${forkedFrom.title}”. Click to open it.`}
									onClick={(event) => {
										event.preventDefault();
										event.stopPropagation();
										forkedFrom.onClick();
									}}
									className="text-soft hover:text-foreground hover:bg-foreground/10 grid size-5 shrink-0 cursor-pointer place-items-center rounded-md transition-colors duration-100"
								>
									<Icon icon={ForkIcon} size={12} />
								</span>
							)}
						</span>
						{isOver ? (
							<span>
								{time}
								{/* As wide as the button above it, so the title ends before it. */}
								<span
									aria-hidden="true"
									className={cn(
										"invisible -mr-1 hidden items-center",
										labelStyle,
										action &&
											"group-focus-within/row:flex group-hover/row:flex",
									)}
								>
									{label}
								</span>
							</span>
						) : (
							<span className="text-soft col-start-2 flex min-w-0 items-center gap-1.5 text-xs">
								{(issue ?? branch) && (
									<Icon
										icon={issue ? IssueIcon : BranchIcon}
										size={12}
										className="text-faint -mr-0.5"
									/>
								)}
								<span className="min-w-0 flex-1 truncate">
									{issue ?? branch}
								</span>
								{time}
							</span>
						)}
					</>
				),
			},
			props,
		),
		state: { slot: "thread-item" },
	});
	if (!action) return item;
	return (
		<div className="group/row relative">
			{item}
			<Button
				variant="ghost"
				size="sm"
				onClick={action.onClick}
				className={cn(
					labelStyle,
					"text-foreground/85 absolute right-1 opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 focus-visible:opacity-100",
					isOver ? "top-[5px]" : "bottom-1",
				)}
			>
				{label}
			</Button>
		</div>
	);
}

export {
	ProjectSwitcher,
	Sidebar,
	SidebarBody,
	SidebarContent,
	SidebarDrawer,
	SidebarFooter,
	SidebarItem,
	SidebarSection,
	SidebarSpace,
	ThreadItem,
	ThreadList,
};
