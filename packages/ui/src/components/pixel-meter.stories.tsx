import preview from "#.storybook/preview";
import { PixelMeter } from "./pixel-meter";

const meta = preview.meta({
	title: "Pixels/Pixel meter",
	component: PixelMeter,
	args: { value: 0.62, label: "Claude plan used" },
	argTypes: {
		value: { control: { type: "range", min: 0, max: 1, step: 0.01 } },
	},
	decorators: [
		(Story) => (
			<div className="flex w-50">
				<Story />
			</div>
		),
	],
});

export const Playground = meta.story();
export const NearTheLimit = meta.story({ args: { value: 0.94 } });
