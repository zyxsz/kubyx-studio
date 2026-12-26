import {
	BrowserIcon,
	CloseIcon,
	CodeIcon,
	DelegateIcon,
} from "@kubyx-studio/ui/lib/icons";
import { useState } from "react";
import preview from "#.storybook/preview";
import { AgentTask } from "./agent-card";
import { BrowserBar } from "./browser-bar";
import { Button } from "./button";
import {
	DelegateGroup,
	DelegateItem,
	DelegateList,
	DelegatesEmpty,
} from "./delegate-list";
import { Icon } from "./icon";
import { AgentMessage } from "./message";
import { PixelLight } from "./pixel-light";
import {
	SidePanel,
	SidePanelCanvas,
	SidePanelFooter,
	SidePanelHeader,
} from "./side-panel";
import {
	type PanelView,
	SidePanelMenu,
	SidePanelSwitch,
} from "./side-panel-views";

type Id = "agents" | "browser" | "changes";

const views: PanelView<Id>[] = [
	{
		id: "agents",
		label: "Sub-agents",
		icon: DelegateIcon,
		shortcut: "A",
		signal: "needs-you",
	},
	{ id: "browser", label: "Browser", icon: BrowserIcon, shortcut: "B" },
	{
		id: "changes",
		label: "Changes",
		icon: CodeIcon,
		shortcut: "C",
		unavailable: "None yet",
	},
];

const start = Date.now();
const delegates = [
	{
		title: "Build the shop",
		provider: "codex",
		model: "GPT-6.3 Astra, High, Fast",
		details: ["GPT-6.3 Astra, High, Fast", "8 steps"],
		status: "working",
		since: start - 72_000,
		doing: { icon: CodeIcon, text: "Editing Shop.client.luau" },
	},
	{
		title: "Balance the coin prices",
		provider: "claude",
		model: "Sonnet 5.6, Medium",
		details: ["Sonnet 5.6, Medium", "3 steps"],
		status: "needs-you",
		since: start - 15_000,
		doing: { icon: CodeIcon, text: "Running bun test" },
	},
	{
		title: "Read the map",
		provider: "claude",
		model: "Haiku 5.5, Low",
		details: ["Haiku 5.5, Low", "12 steps", "1m 24s"],
		status: "done",
		since: start - 240_000,
		said: "The map has three islands and 14 spawn points. Two of them sit inside the fountain, so players get stuck when they join.",
	},
] as const;

function Example({
	open = null,
	empty = false,
	chosen: initial,
}: {
	/** What's open at first. Nothing shows the menu. */
	open?: Id | null;
	empty?: boolean;
	/** The sub-agent whose conversation is open. */
	chosen?: number;
}) {
	const [view, setView] = useState<Id | null>(open);
	const [chosen, setChosen] = useState(initial);
	const [url, setUrl] = useState("https://create.roblox.com/docs");
	const delegate = chosen === undefined ? undefined : delegates[chosen];
	const isConversation = view === "agents" && delegate;
	return (
		<div className="bg-background relative flex h-160 w-122 p-2">
			<PixelLight
				sources={[
					{ type: "pool", x: 0.3, y: 0.16 },
					{ type: "pool", x: 0.72, y: 0.74 },
				]}
			/>
			<SidePanel className="flex-1">
				<SidePanelHeader
					title={
						view === null
							? "Side panel"
							: isConversation
								? delegate.title
								: view === "agents"
									? "Sub-agents"
									: "Browser"
					}
					kind={
						isConversation
							? delegate.model
							: view === "agents" && !empty
								? "2 working"
								: ""
					}
					onBack={
						isConversation
							? () => setChosen(undefined)
							: view && (() => setView(null))
					}
				>
					<SidePanelSwitch
						views={views}
						value={view}
						onValueChange={setView}
						className="mr-1.5"
					/>
					<Button variant="ghost" size="icon" aria-label="Close panel">
						<Icon icon={CloseIcon} />
					</Button>
				</SidePanelHeader>
				<SidePanelCanvas
					plain={Boolean(isConversation)}
					className={view === "agents" ? undefined : "mb-2"}
				>
					{view === null && <SidePanelMenu views={views} onOpen={setView} />}
					{view === "agents" &&
						(empty ? (
							<DelegatesEmpty />
						) : isConversation ? (
							<div className="relative flex flex-col p-4">
								<AgentTask provider="claude" from="Opus 5.6">
									{
										"Build a shop with **three pets**: a fox, a cat and an owl. Only change files in `shop/`.\n\n- Use the prices in `Prices.luau`\n- Test that buying works"
									}
								</AgentTask>
								<AgentMessage>
									The counter is done. Next come the **pets**.
								</AgentMessage>
							</div>
						) : (
							<DelegateList>
								{["Working", "Done"].map((group) => (
									<DelegateGroup key={group} title={group}>
										{delegates.flatMap(
											({ model: _, details, ...item }, index) =>
												(item.status === "done") === (group === "Done")
													? [
															<DelegateItem
																key={item.title}
																{...item}
																model={details[0]}
																steps={12}
																took="1m 24s"
																onOpen={() => setChosen(index)}
															/>,
														]
													: [],
										)}
									</DelegateGroup>
								))}
							</DelegateList>
						))}
					{view === "browser" && (
						<BrowserBar
							url={url}
							isLoading={false}
							onGo={setUrl}
							onBack={() => {}}
							onForward={() => {}}
							onReload={() => {}}
							onOpenOutside={() => {}}
						/>
					)}
				</SidePanelCanvas>
				{view === "agents" && (
					<SidePanelFooter>
						{isConversation
							? "It reports to this Thread when it’s done."
							: "They work in the same folder as this Thread."}
						{!isConversation && !empty && (
							<Button variant="secondary">Stop all</Button>
						)}
					</SidePanelFooter>
				)}
			</SidePanel>
		</div>
	);
}

const meta = preview.meta({
	title: "Side panel/Views",
	component: Example,
	argTypes: {
		open: { control: "select", options: [null, "agents", "browser"] },
	},
});

/** Press A or B. */
export const Menu = meta.story();
export const SubAgents = meta.story({ args: { open: "agents" } });
export const OneSubAgent = meta.story({ args: { open: "agents", chosen: 0 } });
export const NoSubAgents = meta.story({
	args: { open: "agents", empty: true },
});
export const Browser = meta.story({ args: { open: "browser" } });
