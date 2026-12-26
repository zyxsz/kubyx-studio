import * as React from "react";
import { DropdownMenuSeparator } from "../../src/components/dropdown-menu";
import { EffortMark } from "../../src/components/effort-mark";
import {
	Picker,
	type PickerOption,
	PickerOptions,
	PickerSubmenu,
} from "../../src/components/picker";
import {
	AskIcon,
	AutoIcon,
	ClaudeIcon,
	CodexIcon,
	EffortIcon,
	FullAccessIcon,
} from "../../src/lib/icons";

const models = [
	{ value: "opus", label: "Opus 5.6", icon: ClaudeIcon },
	{ value: "sonnet", label: "Sonnet 5.6", icon: ClaudeIcon },
	{ value: "codex", label: "Codex", icon: CodexIcon },
] as const satisfies PickerOption<string>[];

const efforts = [
	{ value: "low", label: "Low", detail: "Quick, small changes" },
	{ value: "medium", label: "Medium", detail: "Everyday work" },
	{ value: "high", label: "High", detail: "Thinks longer, uses more" },
] as const;

const effortOptions = efforts.map((effort) => ({
	...effort,
	media: <EffortMark effort={effort.value} labelled />,
}));

const accessModes = [
	{
		value: "ask",
		label: "Ask",
		icon: AskIcon,
		detail: "Checks with you before every change",
	},
	{
		value: "auto",
		label: "Auto",
		icon: AutoIcon,
		detail: "Asks before deleting or publishing",
	},
	{
		value: "full",
		label: "Full Access",
		icon: FullAccessIcon,
		detail: "Never asks",
	},
] as const satisfies PickerOption<string>[];

const find = <Option extends { value: string }>(
	options: readonly Option[],
	value: string,
) => options.find((option) => option.value === value) as Option;

export function ModelPicker() {
	const [model, setModel] =
		React.useState<(typeof models)[number]["value"]>("opus");
	const [effort, setEffort] =
		React.useState<(typeof efforts)[number]["value"]>("high");
	const chosen = find(models, model);
	return (
		<Picker
			icon={chosen.icon}
			label={chosen.label}
			mark={<EffortMark key={effort} effort={effort} alive />}
			align="start"
		>
			<PickerOptions
				title="Model"
				options={models}
				value={model}
				onValueChange={setModel}
			/>
			<DropdownMenuSeparator />
			<PickerSubmenu
				icon={EffortIcon}
				title="Effort"
				options={effortOptions}
				value={effort}
				onValueChange={setEffort}
			/>
		</Picker>
	);
}

export function AccessModePicker() {
	const [mode, setMode] =
		React.useState<(typeof accessModes)[number]["value"]>("auto");
	const chosen = find(accessModes, mode);
	return (
		<Picker icon={chosen.icon} label={chosen.label} align="start">
			<PickerOptions
				title="Access Mode"
				options={accessModes}
				value={mode}
				onValueChange={setMode}
			/>
		</Picker>
	);
}
