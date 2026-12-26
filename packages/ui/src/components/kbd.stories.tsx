import { Icon } from "@kubyx-studio/ui/components/icon";
import { EnterIcon } from "@kubyx-studio/ui/lib/icons";
import preview from "#.storybook/preview";
import { Kbd, KbdGroup } from "./kbd";

const meta = preview.meta({
	title: "Base/Kbd",
	component: Kbd,
	args: { children: "Ctrl" },
});

export const Playground = meta.story();

export const Shortcuts = meta.story({
	render: () => (
		<div className="flex items-center gap-6">
			<KbdGroup>
				<Kbd>Ctrl</Kbd>
				<Kbd>
					<Icon icon={EnterIcon} size={11} />
				</Kbd>
			</KbdGroup>
			<Kbd plain>Ctrl K</Kbd>
		</div>
	),
});
