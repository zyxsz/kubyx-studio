import preview from "#.storybook/preview";
import { PixelLight } from "./pixel-light";

const meta = preview.meta({
	title: "Pixels/Pixel light",
	component: PixelLight,
	args: { active: true, sources: [] },
	argTypes: {
		sources: { control: false },
		quiet: { control: false },
		color: { control: false },
	},
	decorators: [
		(Story) => (
			<div className="bg-background relative h-100 overflow-hidden rounded-2xl">
				<Story />
			</div>
		),
	],
});

export const Horizon = meta.story({ args: { sources: [{ type: "horizon" }] } });
export const BeamsAndMotes = meta.story({
	args: {
		sources: [
			{ type: "beam", x: 0.12 },
			{ type: "beam", x: 0.8, width: 60 },
			{ type: "skylight", x: 0.5 },
		],
		quiet: { from: 0.3, to: 0.7 },
		motes: 40,
	},
});
export const Pools = meta.story({
	args: {
		sources: [
			{ type: "pool", x: 0.3, y: 0.3 },
			{ type: "pool", x: 0.7, y: 0.7 },
		],
	},
});
export const Still = meta.story({
	args: { active: false, sources: [{ type: "horizon" }] },
});
