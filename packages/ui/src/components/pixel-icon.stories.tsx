import preview from "#.storybook/preview";
import { PixelIcon } from "./pixel-icon";

const meta = preview.meta({
	title: "Pixels/Pixel icon",
	component: PixelIcon,
	args: { name: "working" },
	argTypes: {
		name: {
			control: "select",
			options: ["todo", "working", "needs-you", "waiting", "done", "stopped"],
		},
	},
});

export const Playground = meta.story();

const all = [
	["todo", "To do"],
	["working", "Working"],
	["needs-you", "Needs you"],
	["waiting", "Waiting"],
	["done", "Done"],
	["stopped", "Stopped"],
] as const;

export const All = meta.story({
	render: () => (
		<div className="flex flex-col gap-10">
			<div className="flex gap-12">
				{all.map(([name, label]) => (
					<div key={name} className="flex items-center gap-2 text-sm">
						<PixelIcon name={name} />
						{label}
					</div>
				))}
			</div>
			<div className="flex gap-12">
				{all.map(([name]) => (
					<PixelIcon key={name} name={name} className="size-24" />
				))}
			</div>
		</div>
	),
});
