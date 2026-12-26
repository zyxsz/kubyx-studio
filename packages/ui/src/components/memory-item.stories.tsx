import * as React from "react";
import preview from "#.storybook/preview";
import { MemoryDraftItem, MemoryItem } from "./memory-item";
import { Page, PageHeader, PageSection } from "./page";

const meta = preview.meta({
	title: "Pages/Memory",
	component: MemoryItem,
	subcomponents: { MemoryDraftItem },
	parameters: { layout: "fullscreen" },
	decorators: [
		(Story) => (
			<div className="bg-background flex h-dvh">
				<Story />
			</div>
		),
	],
});

const rules = [
	"Never publish the place: that’s the user’s click",
	"Never start two Roblox Studio windows within the same minute, because that signs the user out of Studio",
	"No dark navy in any UI",
];

export const Memories = meta.story({
	render: () => (
		<Page>
			<PageHeader title="Memory" detail="What every agent knows about Pets" />
			<PageSection
				title="Rules"
				count={rules.length}
				detail="Every agent reads these before it starts"
			>
				{rules.map((title) => (
					<MemoryItem
						key={title}
						title={title}
						aside="24 Dec"
						onOpen={() => {}}
					/>
				))}
			</PageSection>
			<PageSection title="Found" count={1}>
				<MemoryItem
					title="Transitions stay below 120 FPS because of the number of pieces"
					detail="1,000 moving pieces cost 4 ms a frame without any script, and one block has 24 pieces"
					aside="Good to know"
					onOpen={() => {}}
				/>
			</PageSection>
		</Page>
	),
});

function Review() {
	const [off, setOff] = React.useState([rules[2]]);
	const item = (title: string, isLeftOut = false) => (
		<MemoryDraftItem
			key={title}
			title={title}
			text={"They said so on **2026-11-08**.\n\n- Check both places first."}
			aside={isLeftOut ? undefined : "3 notes"}
			isLeftOut={isLeftOut}
			checked={!off.includes(title) && !isLeftOut}
			onCheckedChange={(isKept) =>
				setOff(
					isKept ? off.filter((other) => other !== title) : [...off, title],
				)
			}
		/>
	);
	return (
		<Page>
			<PageHeader title="Look at the suggestions" />
			<PageSection title="Rules" count={rules.length}>
				{rules.map((title) => item(title))}
			</PageSection>
			<PageSection title="Left out" count={1}>
				{item("old round plan", true)}
			</PageSection>
		</Page>
	);
}

export const Suggestions = meta.story({ render: () => <Review /> });
