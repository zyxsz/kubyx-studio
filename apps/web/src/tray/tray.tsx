import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { KubyxMark } from "@kubyx-studio/ui/components/kubyx-mark";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { PixelLight } from "@kubyx-studio/ui/components/pixel-light";
import { AgentIcon } from "@kubyx-studio/ui/components/provider-icon";
import { UiProvider } from "@kubyx-studio/ui/components/ui-provider";
import { UsageLines } from "@kubyx-studio/ui/components/usage-breakdown";
import { useElapsed } from "@kubyx-studio/ui/hooks/use-elapsed";
import { setAsleep } from "@kubyx-studio/ui/lib/asleep";
import { formatDuration } from "@kubyx-studio/ui/lib/duration";
import {
	CheckIcon,
	CloseIcon,
	NewThreadIcon,
	SettingsIcon,
} from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { AnimatePresence, motion } from "motion/react";
import * as React from "react";
import { api } from "@/lib/api";
import { openLinksOutside, trayMenu } from "@/lib/desktop";
import {
	isBusy,
	OverviewProvider,
	useOverview,
	useThreads,
} from "@/lib/overview";
import type { QuietThread } from "@/lib/overview-store";
import { formatReset } from "@/lib/time";
import { plansOf } from "@/lib/usage";

// The menu of the icon beside the clock. It's a window of its own that is always there, and only shown when it's wanted.

/** More would make a menu taller than small screens. */
const MOST = 5;

const urgency = { "needs-you": 0, working: 1, waiting: 2, done: 3, idle: 4 };

/** What's going on in every Project: those that need the user first, and those that finished unseen last. */
function useRunning() {
	const threads = useThreads();
	const own = threads.filter(({ parentId }) => !parentId);
	const asksFor = (id: string): boolean =>
		threads.some(
			(child) =>
				child.parentId === id &&
				(child.status === "needs-you" || asksFor(child.id)),
		);
	return own
		.filter((thread) => isBusy(thread) || thread.status === "done")
		.map((thread) =>
			asksFor(thread.id) ? { ...thread, status: "needs-you" as const } : thread,
		)
		.toSorted(
			(a, b) =>
				urgency[a.status] - urgency[b.status] || b.statusSince - a.statusSince,
		);
}

const row =
	"flex w-full cursor-default items-center rounded-xl px-2.5 text-left outline-none transition-colors duration-75 hover:bg-hover focus-visible:bg-hover";

function Running({ thread }: { thread: QuietThread }) {
	const { projects } = useOverview();
	const { id, title, status, statusSince, provider, agent, reason, resumeAt } =
		thread;
	const project = projects.find((one) => one.id === thread.projectId)?.name;
	const elapsed = useElapsed(statusSince, true, 20_000);
	const about =
		status === "done"
			? "Finished"
			: status === "needs-you"
				? "Waiting for you"
				: status === "working"
					? "Working"
					: reason === "limit"
						? resumeAt
							? `Out of usage until ${formatReset(resumeAt)}`
							: "Out of usage"
						: reason === "delegates"
							? "Waits for sub-agents"
							: reason === "studio"
								? "Works in Studio"
								: reason === "jobs"
									? "Runs in the background"
									: "Waiting";
	return (
		<button
			type="button"
			data-item
			onClick={() => trayMenu.act("thread", id)}
			className={cn(row, "h-12 gap-3")}
		>
			<AgentIcon
				provider={provider}
				isKubyx={agent === "kubyx"}
				active={status === "working"}
				size={16}
				className={cn("shrink-0", status !== "working" && "text-soft")}
			/>
			<span className="min-w-0 flex-1">
				<span className="text-2sm block truncate font-medium">{title}</span>
				<span className="text-soft block truncate text-xs">
					<span className={cn(status === "needs-you" && "text-warning")}>
						{about}
					</span>
					{project && ` · ${project}`}
				</span>
			</span>
			<span className="text-soft flex shrink-0 items-center gap-1.5 text-xs tabular-nums">
				{elapsed < 60 ? "now" : formatDuration(elapsed)}
				{status === "done" ? (
					<Icon icon={CheckIcon} size={16} className="text-success" />
				) : (
					<PixelIcon
						name={
							status === "needs-you" || status === "working"
								? status
								: "waiting"
						}
					/>
				)}
			</span>
		</button>
	);
}

function Item({
	icon,
	name,
	children,
}: {
	icon: IconShape;
	name: "new" | "settings" | "quit";
	children: React.ReactNode;
}) {
	return (
		<button
			type="button"
			data-item
			onClick={() => trayMenu.act(name)}
			className={cn(row, "text-2sm h-9 gap-3")}
		>
			<Icon icon={icon} size={16} className="text-muted-foreground" />
			{children}
		</button>
	);
}

function Menu() {
	const { usage, codexNews } = useOverview();
	const running = useRunning();
	const plans = plansOf(usage);
	const shown = running.slice(0, MOST);
	const rest = running.length - shown.length;
	const working = running.filter(({ status }) => status === "working").length;
	const asking = running.filter(({ status }) => status === "needs-you").length;
	return (
		<>
			<div className="relative isolate overflow-hidden px-1.5 pt-1.5 pb-1">
				<PixelLight
					active={working > 0}
					sources={[{ type: "horizon", x: 0.76, height: 74 }]}
					className="rotate-180 opacity-70"
				/>
				<button
					type="button"
					data-item
					title="Open Kubyx Studio"
					onClick={() => trayMenu.act("open")}
					className={cn(row, "relative h-13 gap-3")}
				>
					<KubyxMark size={32} active={working > 0} className="-ml-0.5" />
					<span className="min-w-0 flex-1">
						<span className="block text-sm font-medium">Kubyx Studio</span>
						<span
							className={cn(
								"block text-xs",
								asking > 0 ? "text-warning" : "text-muted-foreground",
							)}
						>
							{asking > 0
								? asking === 1
									? "An agent waits for you"
									: `${asking} agents wait for you`
								: working > 0
									? working === 1
										? "An agent is working"
										: `${working} agents are working`
									: "No agent is working"}
						</span>
					</span>
				</button>
			</div>
			{shown.length > 0 && (
				<section
					aria-label="Threads"
					className="border-divider flex flex-col border-t p-1.5"
				>
					{shown.map((thread) => (
						<Running key={thread.id} thread={thread} />
					))}
					{rest > 0 && (
						<p className="text-soft px-2.5 pt-1 pb-1.5 text-xs">
							{rest === 1 ? "And 1 more" : `And ${rest} more`}
						</p>
					)}
				</section>
			)}
			{plans.length > 0 && (
				<section
					aria-label="How much of your plans is used"
					className="border-divider border-t px-4 py-3.5"
				>
					<UsageLines plans={plans} news={codexNews} />
				</section>
			)}
			<div className="border-divider flex flex-col border-t p-1.5">
				<Item icon={NewThreadIcon} name="new">
					New Thread
				</Item>
				<Item icon={SettingsIcon} name="settings">
					Settings
				</Item>
				<Item icon={CloseIcon} name="quit">
					Quit Kubyx Studio
				</Item>
			</div>
		</>
	);
}

/** Up and down go through it, like in any menu. */
function onKeyDown(event: React.KeyboardEvent<HTMLElement>) {
	if (event.key === "Escape") return trayMenu.close();
	const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
	if (!step) return;
	event.preventDefault();
	const all = [
		...event.currentTarget.querySelectorAll<HTMLElement>("[data-item]"),
	];
	const at = all.indexOf(document.activeElement as HTMLElement);
	const next = at < 0 ? (step > 0 ? 0 : all.length - 1) : at + step;
	all.at(next % all.length)?.focus();
}

export function Tray() {
	/** Null while it's closed, and otherwise the side of the icon it's on. */
	const [side, setSide] = React.useState<"below" | "above" | null>(
		trayMenu.isAlwaysOpen ? "above" : null,
	);
	const content = React.useRef<HTMLDivElement>(null);
	const menu = React.useRef<HTMLDivElement>(null);
	React.useEffect(() => setAsleep(!trayMenu.isAlwaysOpen), []);
	React.useEffect(openLinksOutside, []);
	// The window is as large as the menu. A pixel that's missing after rounding isn't worth a scrollbar.
	React.useEffect(() => {
		document.documentElement.style.overflow = "hidden";
	}, []);
	React.useEffect(
		() =>
			trayMenu.onChange((next) => {
				setSide(next);
				setAsleep(!next);
				if (!next) return;
				menu.current?.focus();
				void api.settings.refreshUsage.mutate().catch(() => {});
			}),
		[],
	);
	React.useEffect(() => {
		const element = content.current;
		if (!element) return;
		// Windows can scale the screen by 125 %, and then a height is rarely a whole number.
		const watch = new ResizeObserver(() =>
			trayMenu.resize(Math.ceil(element.getBoundingClientRect().height)),
		);
		watch.observe(element);
		return () => watch.disconnect();
	}, []);
	return (
		<UiProvider>
			{/* The empty edge is for the shadow. */}
			<div ref={content} className="w-91 p-3">
				<AnimatePresence initial={false}>
					<motion.div
						ref={menu}
						role="menu"
						aria-label="Kubyx Studio"
						tabIndex={-1}
						onKeyDown={onKeyDown}
						animate={
							side
								? { opacity: 1, scale: 1, y: 0 }
								: { opacity: 0, scale: 0.97, y: 0 }
						}
						transition={
							side ? { duration: 0.16, ease: [0.2, 0, 0, 1] } : { duration: 0 }
						}
						style={{
							transformOrigin: side === "below" ? "50% 0%" : "50% 100%",
							// Only a menu that's taller than the screen scrolls, and then inside of itself.
							maxHeight: `calc(${window.screen.availHeight}px - 1.5rem)`,
						}}
						className="bg-popover text-popover-foreground inset-ring-border flex flex-col overflow-x-hidden overflow-y-auto rounded-[20px] shadow-[0_6px_12px_rgb(0_0_0/38%),0_1px_2px_rgb(0_0_0/40%)] inset-ring outline-none select-none"
					>
						<OverviewProvider
							fallback={
								<p className="text-muted-foreground px-4 py-5 text-xs">
									Starting Kubyx Studio
								</p>
							}
						>
							<Menu />
						</OverviewProvider>
					</motion.div>
				</AnimatePresence>
			</div>
		</UiProvider>
	);
}
