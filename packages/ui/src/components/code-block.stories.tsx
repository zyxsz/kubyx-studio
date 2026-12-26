import { useState } from "react";
import {
	safeZone,
	spawnsAfter,
	spawnsBefore,
	useArriving,
} from "#.storybook/demo/code";
import preview from "#.storybook/preview";
import { Button } from "./button";
import { CodeBlock, CodeDiff, LiveCode } from "./code-block";

const meta = preview.meta({
	title: "Thread/Code",
	component: CodeDiff,
	subcomponents: { CodeBlock, LiveCode },
	decorators: [
		(Story) => (
			<div className="w-170">
				<Story />
			</div>
		),
	],
	args: {
		name: "LobbySpawns.server.luau",
		before: spawnsBefore,
		after: spawnsAfter,
	},
});

export const Change = meta.story();
export const SideBySide = meta.story({ args: { layout: "split" } });
export const NewFile = meta.story({
	args: { name: "SafeZone.server.luau", before: "", after: safeZone },
});

const characters = /[\s\S]{1,3}/g;
function Writing() {
	const { text } = useArriving(safeZone, characters, 28);
	return <LiveCode name="SafeZone.server.luau" code={text} />;
}

export const BeingWritten = meta.story({
	render: () => {
		const [run, setRun] = useState(0);
		return (
			<div className="flex flex-col items-start gap-3">
				<div className="w-full">
					<Writing key={run} />
				</div>
				<Button variant="secondary" onClick={() => setRun(run + 1)}>
					Play again
				</Button>
			</div>
		);
	},
});

export const InAMessage = meta.story({
	render: () => <CodeBlock name="luau" code={safeZone} />,
});
