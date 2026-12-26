import { KubyxMark } from "@kubyx-studio/ui/components/kubyx-mark";
import { Rail } from "@kubyx-studio/ui/components/rail";
import * as React from "react";
import { AppFrame } from "../../src/components/app-frame";
import { Button } from "../../src/components/button";
import { CommandMenu } from "../../src/components/command-menu";
import { Icon } from "../../src/components/icon";
import { Kbd } from "../../src/components/kbd";
import { PixelLight } from "../../src/components/pixel-light";
import type { Provider } from "../../src/components/provider-icon";
import {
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
} from "../../src/components/sidebar";
import {
	ThreadStatus,
	type ThreadStatusName,
} from "../../src/components/thread-status";
import { Usage } from "../../src/components/usage";
import { WindowControls } from "../../src/components/window-controls";
import {
	AssetIcon,
	ClaudeIcon,
	CodexIcon,
	DesignIcon,
	FolderIcon,
	NewThreadIcon,
	PlaytestIcon,
	RestoreIcon,
	SearchIcon,
	SendIcon,
	SettingsIcon,
	SettleIcon,
	SidebarIcon,
} from "../../src/lib/icons";
import skyPc from "./art/sky-pc.svg";
import { ago } from "./layout";

export type CurrentThread = {
	title: string;
	status: ThreadStatusName;
	since: number;
	reason?: string;
	settled?: boolean;
};

type Thread = CurrentThread & {
	id: string;
	provider: Provider;
	branch: string;
};

const CURRENT = "current";

const otherThreads: Thread[] = [
	{
		id: "shop",
		provider: "claude",
		branch: "lobby-rework",
		status: "needs-you",
		since: ago(250),
		reason: "Wants to publish the shop",
		title: "Shop prices and game passes",
	},
	{
		id: "night",
		provider: "codex",
		branch: "lobby-rework",
		status: "waiting",
		since: ago(10),
		reason: "Waiting on 2 subagents",
		title: "Night cycle and lighting",
	},
	{
		id: "trading",
		provider: "codex",
		branch: "lobby-rework",
		status: "working",
		since: ago(3780),
		title: "Trading between players",
	},
	{
		id: "save",
		provider: "claude",
		branch: "main",
		status: "done",
		since: ago(1500),
		title: "Save data between visits",
	},
	{
		id: "boat",
		provider: "codex",
		branch: "fix/boat-dock-physics",
		status: "idle",
		since: ago(18_000),
		title: "Boat gets stuck at the dock",
	},
	...(
		[
			["claude", "island-4", 172_800, "Island 4 terrain and caves"],
			["claude", "main", 259_200, "Coin pickup sounds"],
			["codex", "quests", 777_600, "Quest giver dialogue"],
			["claude", "main", 950_400, "Weekly leaderboard"],
			["claude", "main", 1_209_600, "First island and the bridge"],
			["codex", "main", 1_555_200, "Player joins with starter coins"],
		] as const
	).map(([provider, branch, seconds, title]) => ({
		id: title,
		provider,
		branch,
		title,
		status: "idle" as const,
		since: ago(seconds),
		settled: true,
	})),
];

const isBusy = ({ status }: Thread) => status !== "idle" && status !== "done";

function useThreads(current: CurrentThread | undefined) {
	const [settled, setSettled] = React.useState<Record<string, boolean>>({});
	const all: Thread[] = [
		...(current
			? [
					{
						...current,
						id: CURRENT,
						provider: "claude" as const,
						branch: "lobby-rework",
					},
				]
			: []),
		...otherThreads,
	].map((thread) => ({
		...thread,
		settled: settled[thread.id] ?? thread.settled,
	}));
	return {
		all,
		working: all.filter(isBusy),
		done: all.filter((thread) => !isBusy(thread) && !thread.settled),
		settled: all.filter((thread) => !isBusy(thread) && thread.settled),
		settle: (id: string, value: boolean) =>
			setSettled((before) => ({ ...before, [id]: value })),
	};
}

function Navigation({
	disabled = false,
	onSearch,
}: {
	disabled?: boolean;
	onSearch: () => void;
}) {
	return (
		<nav className="flex flex-col pt-2.5">
			<SidebarItem
				icon={NewThreadIcon}
				hint={<Kbd plain>Ctrl N</Kbd>}
				disabled={disabled}
			>
				New Thread
			</SidebarItem>
			<SidebarItem
				icon={SearchIcon}
				hint={<Kbd plain>Ctrl K</Kbd>}
				disabled={disabled}
				onClick={onSearch}
			>
				Search
			</SidebarItem>
			<SidebarItem
				icon={DesignIcon}
				hint={disabled ? undefined : 4}
				disabled={disabled}
			>
				Designs
			</SidebarItem>
			<SidebarItem
				icon={AssetIcon}
				hint={disabled ? undefined : 12}
				disabled={disabled}
			>
				Assets
			</SidebarItem>
		</nav>
	);
}

function Threads({
	threads: { working, done, settled, settle },
	openSettled,
}: {
	threads: ReturnType<typeof useThreads>;
	openSettled: boolean;
}) {
	const row = (action?: "Settle" | "Bring back") => (thread: Thread) => (
		<ThreadItem
			provider={thread.provider}
			branch={thread.branch}
			status={thread.status}
			since={thread.since}
			reason={thread.reason}
			aria-current={thread.id === CURRENT ? "page" : undefined}
			action={
				action && {
					icon: action === "Settle" ? SettleIcon : RestoreIcon,
					label: action,
					onClick: () => settle(thread.id, action === "Settle"),
				}
			}
		>
			{thread.title}
		</ThreadItem>
	);
	return (
		<SidebarBody
			comets={working.filter(({ status }) => status === "working").length}
		>
			<SidebarContent className="flex-initial">
				<SidebarSection
					title="Done"
					count={done.length}
					empty={done.length === 0}
				>
					<ThreadList threads={done}>{row("Settle")}</ThreadList>
				</SidebarSection>
			</SidebarContent>
			<SidebarSpace />
			<SidebarContent className="max-h-1/2 flex-none">
				<SidebarSection
					title="Working"
					count={working.length}
					empty={working.length === 0}
				>
					<ThreadList threads={working}>{row()}</ThreadList>
				</SidebarSection>
			</SidebarContent>
			<SidebarDrawer
				title="Settled"
				count={settled.length}
				defaultOpen={openSettled}
			>
				<ThreadList threads={settled}>{row("Bring back")}</ThreadList>
			</SidebarDrawer>
		</SidebarBody>
	);
}

/** Ctrl+K, filled with this Project's things. */
function Commands({
	open,
	onOpenChange,
	threads,
	onToggleSidebar,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	threads: Thread[];
	onToggleSidebar: () => void;
}) {
	const [query, setQuery] = React.useState("");
	const nothing = () => {};
	return (
		<CommandMenu
			open={open}
			onOpenChange={onOpenChange}
			query={query}
			onQueryChange={setQuery}
			groups={[
				{
					title: "Threads",
					items: threads.map((thread) => ({
						id: thread.id,
						label: thread.title,
						icon: thread.provider === "claude" ? ClaudeIcon : CodexIcon,
						detail: thread.settled ? "Settled" : thread.branch,
						keywords: thread.provider,
						show: thread.settled ? "searching" : undefined,
						aside: <ThreadStatus status={thread.status} since={thread.since} />,
						onSelect: nothing,
					})),
				},
				{
					title: "Actions",
					items: [
						{
							id: "new",
							label: "New Thread",
							icon: NewThreadIcon,
							aside: <Kbd plain>Ctrl N</Kbd>,
							onSelect: nothing,
						},
						{
							id: "playtest",
							label: "Playtest in Studio",
							icon: PlaytestIcon,
							keywords: "run test play",
							onSelect: nothing,
						},
						{
							id: "sidebar",
							label: "Show or hide the sidebar",
							icon: SidebarIcon,
							aside: <Kbd plain>Ctrl B</Kbd>,
							onSelect: onToggleSidebar,
						},
						{
							id: "project",
							label: "Switch Project",
							icon: FolderIcon,
							keywords: "open folder game",
							onSelect: nothing,
						},
						{
							id: "settings",
							label: "Settings",
							icon: SettingsIcon,
							aside: <Kbd plain>Ctrl ,</Kbd>,
							onSelect: nothing,
						},
					],
				},
				{
					title: "Start something new",
					items: [
						{
							id: "ask",
							label: `“${query}”`,
							detail: "in a new Thread",
							icon: SendIcon,
							show: "always",
							onSelect: nothing,
						},
					],
				},
			]}
		/>
	);
}

/** Ctrl+B is bold while writing. */
const isEditing = (target: EventTarget | null) =>
	target instanceof HTMLElement && target.isContentEditable;

/** The whole window around a page. */
export function App({
	project = true,
	thread,
	claudeUsed = 0.62,
	active = false,
	searching = false,
	header,
	panel,
	children,
}: {
	project?: boolean;
	thread?: CurrentThread;
	claudeUsed?: number;
	/** An agent is working, so the light moves. */
	active?: boolean;
	/** Starts with the command menu open. */
	searching?: boolean;
	header?: React.ReactNode;
	panel?: React.ReactNode;
	children: React.ReactNode;
}) {
	const [isOpen, setIsOpen] = React.useState(true);
	const [isSearching, setIsSearching] = React.useState(searching);
	const threads = useThreads(thread);
	React.useEffect(() => {
		if (!project) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (!event.ctrlKey || event.shiftKey || event.altKey) return;
			if (event.key === "k") setIsSearching((value) => !value);
			else if (event.key === "b" && !isEditing(event.target))
				setIsOpen((value) => !value);
			else return;
			event.preventDefault();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [project]);
	const toggle = (
		<Button
			variant="ghost"
			size="icon"
			aria-label={isOpen ? "Hide sidebar" : "Show sidebar"}
			onClick={() => setIsOpen(!isOpen)}
		>
			<Icon icon={SidebarIcon} />
		</Button>
	);
	return (
		<AppFrame
			rail={<Rail logo={<KubyxMark />} />}
			sidebarOpen={isOpen}
			sidebar={
				<Sidebar>
					<div className="flex h-11 shrink-0 items-center pl-1">{toggle}</div>
					{project ? (
						<ProjectSwitcher
							name="Sky Islands Tycoon"
							detail="Lobby, 3 Places"
							image={<img src={skyPc} alt="" className="object-[82%_50%]" />}
						/>
					) : (
						<ProjectSwitcher
							name="No Project"
							detail="Start or open one"
							image={
								<span className="bg-muted grid place-items-center">
									<Icon icon={FolderIcon} className="text-soft" />
								</span>
							}
						/>
					)}
					<Navigation
						disabled={!project}
						onSearch={() => setIsSearching(true)}
					/>
					{project ? (
						<Threads threads={threads} openSettled={thread?.settled ?? false} />
					) : (
						<SidebarContent>
							<SidebarSection title="Threads">
								<p className="text-faint text-2sm px-[11px] text-pretty">
									Every conversation with an agent shows up here.
								</p>
							</SidebarSection>
						</SidebarContent>
					)}
					<SidebarFooter>
						<Usage
							provider="claude"
							used={project ? claudeUsed : 0}
							resets="18:00"
						/>
						<Usage provider="codex" used={project ? 0.18 : 0} resets="Mon" />
					</SidebarFooter>
				</Sidebar>
			}
			header={
				<>
					{!isOpen && <span className="-ml-1.5">{toggle}</span>}
					{header}
				</>
			}
			panel={panel}
			windowControls={
				<WindowControls
					onMinimize={() => {}}
					onMaximize={() => {}}
					onClose={() => {}}
				/>
			}
			backdrop={
				<PixelLight
					active={active}
					sources={[
						{ type: "horizon", x: 0.42 },
						{ type: "pool", x: 0.8, y: 0.16 },
						{ type: "pool", x: 0.93, y: 0.74 },
					]}
				/>
			}
		>
			<PixelLight
				active={active}
				motes={40}
				quiet={{ from: 0.17, to: 0.83 }}
				sources={[
					{ type: "beam", x: 0.04 },
					{ type: "beam", x: 0.93, width: 52 },
					{ type: "skylight", x: 0.6, width: 300 },
				]}
			/>
			{children}
			<Commands
				open={isSearching}
				onOpenChange={setIsSearching}
				threads={threads.all}
				onToggleSidebar={() => setIsOpen((value) => !value)}
			/>
		</AppFrame>
	);
}
