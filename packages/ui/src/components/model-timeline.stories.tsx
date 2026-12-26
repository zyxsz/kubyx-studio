import type { Meta, StoryObj } from "@storybook/react-vite";
import * as React from "react";
import { ModelTimeline, type TimelineHandle } from "./model-timeline";

const meta = {
	title: "3D/Timeline",
	parameters: { layout: "padded" },
} satisfies Meta;
export default meta;

const clips = [
	{
		name: "Idle",
		title: "Idle",
		seconds: 4,
		mark: "good" as const,
		comments: [],
	},
	{ name: "Walk", title: "Walk", seconds: 0.8, comments: [] },
	{
		name: "Attack",
		title: "Peck",
		seconds: 1.6,
		mark: "changes" as const,
		comments: [{ id: "1", time: 0.9 }],
	},
];

function Demo({ start }: { start: string[] }) {
	const [lock, setLock] = React.useState(start);
	const [isPlaying, setIsPlaying] = React.useState(false);
	const [speed, setSpeed] = React.useState(1);
	const handle = React.useRef<TimelineHandle>(null);
	return (
		<ModelTimeline
			ref={handle}
			clips={clips}
			lock={lock}
			isPlaying={isPlaying}
			speed={speed}
			onPlay={setIsPlaying}
			onSpeed={setSpeed}
			onLock={setLock}
			onSeek={(clip, time) =>
				handle.current?.show(clip, time, Math.round(time * 30))
			}
		/>
	);
}

export const AllAnimations: StoryObj = { render: () => <Demo start={[]} /> };
export const Locked: StoryObj = { render: () => <Demo start={["Attack"]} /> };
