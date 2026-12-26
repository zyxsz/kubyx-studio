import * as icons from "@kubyx-studio/ui/lib/icons";
import preview from "#.storybook/preview";
import { Icon } from "./icon";

const meta = preview.meta({
	title: "Base/Icon",
	component: Icon,
	args: { icon: icons.DesignIcon, size: 16 },
	argTypes: { icon: { control: false } },
});

export const Playground = meta.story();

export const EveryIconInUse = meta.story({
	render: () => (
		<div className="grid grid-cols-6 gap-2">
			{Object.entries(icons).map(([name, icon]) => (
				<div
					key={name}
					className="text-muted-foreground hover:bg-hover hover:text-foreground flex flex-col items-center gap-2.5 rounded-xl py-4"
				>
					<Icon icon={icon} size={20} />
					<span className="text-soft text-xs">{name.replace(/Icon$/, "")}</span>
				</div>
			))}
		</div>
	),
});
