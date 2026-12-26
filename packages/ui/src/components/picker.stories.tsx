import {
	AccessIcon,
	AutoIcon,
	ClaudeIcon,
	CodexIcon,
} from "@kubyx-studio/ui/lib/icons";
import { AccessModePicker, ModelPicker } from "#.storybook/demo/pickers";
import preview from "#.storybook/preview";
import { Picker, PickerOptions } from "./picker";

const meta = preview.meta({
	title: "Base/Picker",
	component: Picker,
	subcomponents: { PickerOptions },
	args: { label: "Auto", icon: AutoIcon },
	argTypes: { icon: { control: false } },
	parameters: { docs: { story: { inline: false, iframeHeight: "420px" } } },
});

/** Pick another value: the pill changes width smoothly, and what's beside it slides along. */
export const InTheMessageBox = meta.story({
	render: () => (
		<div className="flex h-96 items-end">
			<ModelPicker />
			<AccessModePicker />
			<span className="text-faint self-end px-2.5 py-1.5 text-xs">
				This text slides along
			</span>
		</div>
	),
});

export const States = meta.story({
	parameters: { docs: { story: { inline: true } } },
	render: () => (
		<div className="flex gap-2">
			<Picker icon={ClaudeIcon} label="Opus 5.6" detail="High" />
			<Picker icon={CodexIcon} label="Codex" detail="Medium" />
			<Picker icon={AccessIcon} label="Auto" disabled />
		</div>
	),
});
