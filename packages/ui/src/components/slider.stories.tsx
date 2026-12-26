import preview from "#.storybook/preview";
import { Slider } from "./slider";

const meta = preview.meta({
	title: "Base/Slider",
	component: Slider,
	args: { defaultValue: 40, "aria-label": "Coins" },
	decorators: [
		(Story) => (
			<div className="w-60">
				<Story />
			</div>
		),
	],
});

export const Playground = meta.story();
