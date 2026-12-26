import { useState } from "react";
import sketch from "#.storybook/demo/art/sketch.svg";
import skyPc from "#.storybook/demo/art/sky-pc.svg";
import { useArriving } from "#.storybook/demo/code";
import preview from "#.storybook/preview";
import { Button } from "./button";
import { LinkPreview } from "./link-preview";
import { AgentMessage, UserMessage } from "./message";

const meta = preview.meta({
	title: "Thread/Message",
	component: UserMessage,
	subcomponents: { AgentMessage },
	decorators: [
		(Story) => (
			<div className="flex w-160 flex-col">
				<Story />
			</div>
		),
	],
});

export const YourMessage = meta.story({
	render: () => (
		<>
			<UserMessage images={[{ id: "1", name: "sketch.png", url: sketch }]}>
				Players spawn on top of each other in the lobby. Spread them out, and
				add a safe zone like in my sketch.
			</UserMessage>
			<UserMessage>Then playtest it with 8 players</UserMessage>
			<UserMessage steered>
				Make the circle a bit bigger than the sketch
			</UserMessage>
		</>
	),
});

export const WithFormatting = meta.story({
	render: () => (
		<>
			<UserMessage
				images={[
					{ id: "1", name: "sketch.png", url: sketch },
					{ id: "2", name: "sky.png", url: skyPc },
				]}
			>
				{[
					"Build the lobby like ![sketch.png](attachment:1), with the mood of ![sky.png](attachment:2):",
					"- Keep the **fountain** in the middle",
					"- Add shops along the path",
					"  - One for pets",
					"  - One for boosts",
				].join("\n")}
			</UserMessage>
			<AgentMessage>
				{[
					"Here's the plan:",
					"",
					"1. Move the 12 spawn pads into a ring",
					"2. Add two shops, using `ShopService`",
					"",
					"Each shop opens with one line:",
					"",
					"```luau",
					'ShopService.open(player, "Pets") -- or "Boosts"',
					"```",
				].join("\n")}
			</AgentMessage>
		</>
	),
});

/** Point at a link to see where it goes. */
export const Links = meta.story({
	render: () => (
		<div className="min-h-40">
			<AgentMessage>
				{[
					"Player data is saved with a **data store**. The [guide](https://create.roblox.com/docs/cloud-services/data-stores#create-data-stores) explains the limits, and [this answer](https://www.example.com/questions/1234567/how-do-i-save-player-data-when-they-leave-the-game?tab=votes&page=2) covers players who leave early.",
					"",
					"I changed [the save script](src/server/SaveData.server.luau).",
				].join("\n")}
			</AgentMessage>
			<LinkPreview />
		</div>
	),
});

export const AgentReply = meta.story({
	render: () => (
		<>
			<UserMessage>Spread the spawns out</UserMessage>
			<AgentMessage>
				All 12 spawn pads share one spot, so everyone lands in a pile. I’ll
				place them in a ring around the fountain, then add the safe zone from
				your sketch.
			</AgentMessage>
		</>
	),
});

const reply =
	"The safe zone is in: **48 studs** across, centered on the fountain.\n\n- Nobody can take damage inside it\n- Its edge glows, so players can see where it ends";
const words = /\S+\s*/g;

function Arriving() {
	const { text } = useArriving(reply, words, 45);
	return <AgentMessage streaming>{text}</AgentMessage>;
}

export const Streaming = meta.story({
	render: () => {
		const [run, setRun] = useState(0);
		return (
			<>
				<div className="min-h-36">
					<Arriving key={run} />
				</div>
				<Button
					variant="secondary"
					className="self-start"
					onClick={() => setRun(run + 1)}
				>
					Play again
				</Button>
			</>
		);
	},
});
