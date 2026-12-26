import {
	AddIcon,
	MoreIcon,
	PlaceIcon,
	StudioIcon,
} from "@kubyx-studio/ui/lib/icons";
import { ago } from "#.storybook/demo/layout";
import preview from "#.storybook/preview";
import { Button } from "./button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "./empty";
import { Icon } from "./icon";
import { Page, PageHeader, PageNotice, PageSection } from "./page";
import { PlaceItem } from "./place-item";
import { RojoItem } from "./rojo-item";
import { StudioItem } from "./studio-item";
import { StudioLink } from "./studio-status";
import { VersionItem } from "./version-item";

const meta = preview.meta({
	title: "Pages/Places and Studios",
	component: Page,
	subcomponents: { PageHeader, PageNotice, PageSection, PlaceItem, StudioItem },
	parameters: { layout: "fullscreen" },
	decorators: [
		(Story) => (
			<div className="bg-background flex h-dvh">
				<Story />
			</div>
		),
	],
});

const more = (
	<Button variant="ghost" size="icon" aria-label="More">
		<Icon icon={MoreIcon} />
	</Button>
);

export const Places = meta.story({
	render: () => (
		<Page>
			<PageHeader
				title="Places"
				detail="What agents can open in treasure-tide."
			>
				<Button variant="secondary">Look again</Button>
				<Button>
					<Icon icon={AddIcon} size={14} />
					Add
				</Button>
			</PageHeader>
			<PageSection title="Treasure Tide (Local)" count={2}>
				<PlaceItem
					name="Treasure Tide (Local)"
					isStart
					facts={["114065574134117", "places/game/default.project.json"]}
					aside={<StudioLink name="Studio" state="playing" />}
				>
					<Button variant="secondary">Show</Button>
					{more}
				</PlaceItem>
				<PlaceItem
					name="Dungeon with a name that is much longer than there is room for in one row"
					facts={["134725047042391", "places/dungeon/default.project.json"]}
				>
					<Button variant="secondary">Open</Button>
					{more}
				</PlaceItem>
			</PageSection>
			<PageSection title="Files" count={1}>
				<PlaceItem
					name="treasure-tide"
					facts={["treasure-tide.rbxlx", "default.project.json"]}
				>
					<Button variant="secondary">Open</Button>
					{more}
				</PlaceItem>
			</PageSection>
		</Page>
	),
});

export const Rojo = meta.story({
	render: () => (
		<Page>
			<PageHeader title="Studios" detail="16.4 GB of memory free" />
			<PageSection
				title="Rojo in treasure-tide"
				count={5}
				detail="Starts by itself when a place opens"
			>
				<RojoItem
					name="Treasure Tide (Local)"
					file="places/game/default.project.json"
					state="running"
					port={34873}
					detail="Connected to Treasure Tide (Local). Started by you"
				>
					{more}
				</RojoItem>
				<RojoItem
					name="Dungeon"
					file="places/dungeon/default.project.json"
					state="running"
					port={51702}
					detail="No Studio connected"
				>
					<Button variant="secondary">Stop</Button>
					{more}
				</RojoItem>
				<RojoItem
					name="arena-test"
					file="places/arena/default.project.json"
					state="starting"
					port={null}
				>
					<Button variant="secondary" loading>
						Start
					</Button>
				</RojoItem>
				<RojoItem
					name="treasure-tide"
					file="default.project.json"
					state="stopped"
					port={null}
				>
					<Button variant="secondary">Start</Button>
				</RojoItem>
				<RojoItem
					name="hub-test"
					file="places/hub/a-folder-with-a-long-name/another-one/default.project.json"
					state="failed"
					port={null}
					detail="Rojo didn’t start. The project file isn’t valid JSON, line 12"
				>
					<Button variant="secondary">Start</Button>
				</RojoItem>
			</PageSection>
		</Page>
	),
});

export const Versions = meta.story({
	render: () => (
		<Page>
			<PageHeader title="Studios" detail="16.4 GB of memory free" />
			<PageSection title="Versions">
				<VersionItem
					name="Roblox Studio"
					installed="0.751.0.7511598"
					latest="0.752.0.7520410"
					isOutdated
					detail="Closes the Studios Kubyx opened, then runs Roblox’s installer"
				>
					<Button>Update</Button>
				</VersionItem>
				<VersionItem
					name="Rojo plugin in Studio"
					installed="7.8.0"
					latest="7.8.1"
					isOutdated
					detail="Run rojo plugin install"
				/>
				<VersionItem
					name="Rojo in treasure-tide"
					installed="7.8.1"
					latest="7.8.1"
					isOutdated={false}
				/>
				<VersionItem
					name="Rojo in another-game"
					installed="7.8.1"
					latest={null}
					isOutdated={false}
				/>
				<VersionItem
					name="Rojo in new-game"
					installed={null}
					latest="7.8.1"
					isOutdated={false}
				/>
			</PageSection>
		</Page>
	),
});

export const Studios = meta.story({
	render: () => (
		<Page>
			<PageHeader title="Studios" detail="16.4 GB of memory free" />
			<PageNotice
				title="Roblox Studio is signed out."
				detail="Open it and sign in, and agents go on by themselves."
			>
				<Button>Open Studio</Button>
			</PageNotice>
			<PageSection title="Opened by Kubyx" count={6}>
				<StudioItem
					name="Treasure Tide (Local)"
					state="playing"
					since={ago(42)}
					detail="Fix the shop prompt"
					memory={4680}
					processor={1.12}
				>
					<Button variant="secondary">Show</Button>
					{more}
				</StudioItem>
				<StudioItem
					name="Dungeon"
					state="ready"
					since={ago(12)}
					detail="Repair the rooms, and 1 more waits"
					isUnsaved
					memory={4520}
					processor={0.55}
				>
					<Button variant="secondary">Show</Button>
					{more}
				</StudioItem>
				<StudioItem
					name="treasure-tide"
					state="starting"
					since={ago(6)}
					detail="New sounds"
					memory={1210}
					processor={2.1}
				>
					{more}
				</StudioItem>
				<StudioItem
					name="pets-test"
					state="waiting"
					since={ago(31)}
					detail="Another Studio just started"
					memory={0}
					processor={0}
				>
					{more}
				</StudioItem>
				<StudioItem
					name="arena-test"
					state="asleep"
					since={ago(620)}
					memory={6}
					processor={0}
				>
					<Button variant="secondary">Show</Button>
					{more}
				</StudioItem>
				<StudioItem
					name="hub-test"
					state="crashed"
					since={ago(80)}
					detail="Studio crashed."
					memory={0}
					processor={0}
				>
					{more}
				</StudioItem>
			</PageSection>
			<PageSection
				title="Opened by you"
				count={1}
				detail="Kubyx never hides, freezes or closes these"
			>
				<StudioItem
					name="North Pole Panic"
					state="ready"
					since={ago(5400)}
					memory={3900}
					processor={0.9}
				>
					<Button variant="secondary">Show</Button>
				</StudioItem>
			</PageSection>
		</Page>
	),
});

export const Nothing = meta.story({
	render: () => (
		<Empty>
			<EmptyMedia icon={PlaceIcon} />
			<EmptyHeader>
				<EmptyTitle>No places found</EmptyTitle>
				<EmptyDescription>
					This Project’s files don’t say which Roblox places belong to it.
				</EmptyDescription>
			</EmptyHeader>
			<EmptyContent>
				<Button>Choose from Roblox</Button>
				<Button variant="secondary">Open a place file</Button>
			</EmptyContent>
		</Empty>
	),
});

export const NoStudio = meta.story({
	render: () => (
		<Empty>
			<EmptyMedia icon={StudioIcon} />
			<EmptyHeader>
				<EmptyTitle>No Studio is open</EmptyTitle>
				<EmptyDescription>
					One opens by itself, hidden, when an agent needs it.
				</EmptyDescription>
			</EmptyHeader>
		</Empty>
	),
});
