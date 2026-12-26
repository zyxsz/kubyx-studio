import { Kbd } from "@kubyx-studio/ui/components/kbd";
import { Usage } from "@kubyx-studio/ui/components/usage";
import {
	AssetIcon,
	DesignIcon,
	NewThreadIcon,
	SearchIcon,
	SettleIcon,
} from "@kubyx-studio/ui/lib/icons";
import * as React from "react";
import skyPc from "#.storybook/demo/art/sky-pc.svg";
import { ago, SidebarWidth } from "#.storybook/demo/layout";
import preview from "#.storybook/preview";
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
} from "./sidebar";

const meta = preview.meta({
	title: "Sidebar/Sidebar",
	component: Sidebar,
	subcomponents: {
		ProjectSwitcher,
		SidebarItem,
		SidebarSection,
		SidebarDrawer,
		ThreadItem,
	},
});

const image = <img src={skyPc} alt="" className="object-[82%_50%]" />;

type Demo = {
	id: string;
	title: string;
	place: "working" | "done" | "settled";
	since: number;
};
const demo = (
	id: string,
	title: string,
	place: Demo["place"],
	since = 134,
) => ({
	id,
	title,
	place,
	since: ago(since),
});

/** Works like the real one: finish, settle and start Threads to see how the lists move. */
function Threads() {
	const [threads, setThreads] = React.useState<Demo[]>([
		demo("1", "Rebuild the lobby spawns", "working"),
		demo("2", "Boat gets stuck at the dock", "done", 180),
		demo("3", "Shop prices and game passes", "done", 400),
		demo("4", "Quest giver dialogue", "settled", 777_600),
	]);
	const move = (id: string, place: Demo["place"]) =>
		setThreads((all) => [
			...all.flatMap((thread) =>
				thread.id === id ? { ...thread, place, since: Date.now() } : [],
			),
			...all.filter((thread) => thread.id !== id),
		]);
	const inside = (place: Demo["place"]) =>
		threads.filter((thread) => thread.place === place);
	const row = (label?: string, next?: Demo["place"]) => (thread: Demo) => (
		<ThreadItem
			provider="claude"
			branch="lobby-rework"
			status={thread.place === "working" ? "working" : "idle"}
			since={thread.since}
			onClick={() =>
				move(thread.id, thread.place === "working" ? "done" : "working")
			}
			action={
				label && next
					? {
							icon: SettleIcon,
							label,
							onClick: () => move(thread.id, next),
						}
					: undefined
			}
		>
			{thread.title}
		</ThreadItem>
	);
	const [done, working, settled] = [
		inside("done"),
		inside("working"),
		inside("settled"),
	];
	return (
		<>
			<SidebarItem
				icon={NewThreadIcon}
				onClick={() =>
					setThreads((all) => [
						demo(crypto.randomUUID(), `Thread ${all.length + 1}`, "working", 0),
						...all,
					])
				}
			>
				Start one
			</SidebarItem>
			<SidebarBody comets={working.length}>
				<SidebarContent className="flex-initial">
					<SidebarSection
						title="Done"
						count={done.length}
						empty={done.length === 0}
					>
						<ThreadList threads={done}>{row("Settle", "settled")}</ThreadList>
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
				<SidebarDrawer title="Settled" count={settled.length}>
					<ThreadList threads={settled}>{row("Bring back", "done")}</ThreadList>
				</SidebarDrawer>
			</SidebarBody>
		</>
	);
}

export const Whole = meta.story({
	render: () => (
		<Sidebar className="h-200">
			<div className="pt-3">
				<ProjectSwitcher
					name="Sky Islands Tycoon"
					detail="Lobby, 3 Places"
					image={image}
				/>
			</div>
			<nav className="flex flex-col pt-2.5">
				<SidebarItem icon={NewThreadIcon} hint={<Kbd plain>Ctrl N</Kbd>}>
					New Thread
				</SidebarItem>
				<SidebarItem icon={SearchIcon} hint={<Kbd plain>Ctrl K</Kbd>}>
					Search
				</SidebarItem>
				<SidebarItem icon={DesignIcon} hint={4}>
					Designs
				</SidebarItem>
				<SidebarItem icon={AssetIcon} hint={12}>
					Assets
				</SidebarItem>
			</nav>
			<Threads />
			<SidebarFooter>
				<Usage provider="claude" used={0.62} resets="18:00" />
				<Usage provider="codex" used={0.18} resets="Mon" />
			</SidebarFooter>
		</Sidebar>
	),
});

export const ThreadRows = meta.story({
	render: () => (
		<SidebarWidth>
			<ThreadItem
				provider="claude"
				branch="lobby-rework"
				status="working"
				since={ago(3780)}
				aria-current="page"
			>
				Rebuild the lobby spawns and safe zone
			</ThreadItem>
			<ThreadItem
				provider="claude"
				branch="lobby-rework"
				status="needs-you"
				since={ago(250)}
				reason="Wants to delete 3 old shop signs"
			>
				Shop prices and game passes
			</ThreadItem>
			<ThreadItem
				provider="codex"
				branch="lobby-rework"
				status="waiting"
				since={ago(10)}
				reason="Waiting on 2 subagents"
			>
				Night cycle and lighting
			</ThreadItem>
			<ThreadItem
				provider="codex"
				branch="feature/very-long-branch-name-that-gets-cut"
				status="working"
				since={ago(40)}
			>
				Trading between players
			</ThreadItem>
			<ThreadItem
				provider="claude"
				branch="main"
				status="idle"
				since={ago(777_600)}
			>
				Quest giver dialogue
			</ThreadItem>
		</SidebarWidth>
	),
});

export const Items = meta.story({
	render: () => (
		<SidebarWidth>
			<ProjectSwitcher
				name="Sky Islands Tycoon"
				detail="Lobby, 3 Places"
				image={image}
			/>
			<SidebarItem icon={SearchIcon} hint={<Kbd plain>Ctrl K</Kbd>}>
				Search
			</SidebarItem>
			<SidebarItem icon={DesignIcon} hint={4} aria-current="page">
				Designs
			</SidebarItem>
			<SidebarItem icon={AssetIcon} hint={12}>
				Assets
			</SidebarItem>
		</SidebarWidth>
	),
});
