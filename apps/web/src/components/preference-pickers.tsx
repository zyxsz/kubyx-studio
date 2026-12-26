import {
	type AccessMode,
	type Preferences,
	type Provider,
	providers,
} from "@kubyx-studio/api/contract";
import {
	DropdownMenuCheckboxItem,
	DropdownMenuSeparator,
} from "@kubyx-studio/ui/components/dropdown-menu";
import { EffortMark } from "@kubyx-studio/ui/components/effort-mark";
import { Icon } from "@kubyx-studio/ui/components/icon";
import {
	Picker,
	type PickerOption,
	PickerOptions,
	PickerSubmenu,
} from "@kubyx-studio/ui/components/picker";
import {
	AskIcon,
	AutoIcon,
	EffortIcon,
	FastIcon,
	FullAccessIcon,
} from "@kubyx-studio/ui/lib/icons";
import type * as React from "react";
import { effortLooks, providerLooks } from "@/lib/models";
import { useActiveModels } from "@/lib/overview";

/** In the message box, what you write stands out, and how it's sent stays quiet until you point at it. */
const quiet =
	"text-muted-foreground hover:text-foreground data-popup-open:text-foreground font-normal";

export const accessLooks: PickerOption<AccessMode>[] = [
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
		detail: "Decides by itself what’s safe, and rarely asks",
	},
	{
		value: "full",
		label: "Full Access",
		icon: FullAccessIcon,
		detail: "Never asks",
	},
];

type ModelChoice = Pick<Preferences, "model" | "effort" | "fast">;

/** The model, and how it runs. */
export function ModelPicker({
	value: { model, effort, fast },
	provider,
	onChange,
	...props
}: {
	value: ModelChoice;
	/** A Thread that already began stays with its Provider. */
	provider?: Provider;
	onChange: (change: Partial<ModelChoice>) => void;
} & Pick<React.ComponentProps<typeof Picker>, "side" | "align" | "className">) {
	const models = useActiveModels(model);
	const current = models.find(({ id }) => id === model);
	const shown = providers.filter(
		(name) =>
			(!provider || name === provider) &&
			models.some((candidate) => candidate.provider === name),
	);
	const isFast = fast && Boolean(current?.hasFast);
	return (
		<Picker
			icon={providerLooks[current?.provider ?? provider ?? "claude"].icon}
			label={current?.name ?? "Claude"}
			mark={
				current?.efforts.length ? (
					<EffortMark
						key={effort}
						effort={effort}
						alive
						className="text-current"
					/>
				) : undefined
			}
			detail={isFast ? "Fast" : undefined}
			disabled={models.length === 0}
			align="start"
			{...props}
		>
			{/* Before the models, so a long list never hides them. */}
			{current && current.efforts.length > 0 && (
				<PickerSubmenu
					icon={EffortIcon}
					title="Effort"
					options={current.efforts.map((value) => ({
						value,
						media: <EffortMark effort={value} labelled />,
						...effortLooks[value],
					}))}
					value={effort}
					onValueChange={(next) => onChange({ effort: next })}
				/>
			)}
			{current?.hasFast && (
				<DropdownMenuCheckboxItem
					checked={fast}
					onCheckedChange={(next) => onChange({ fast: next })}
				>
					<Icon icon={FastIcon} className="text-muted-foreground" />
					Fast
					<span className="text-muted-foreground text-xs">uses more</span>
				</DropdownMenuCheckboxItem>
			)}
			{current && (current.efforts.length > 0 || current.hasFast) && (
				<DropdownMenuSeparator />
			)}
			{shown.map((name) => (
				<PickerOptions
					key={name}
					title={providerLooks[name].name}
					options={models
						.filter((candidate) => candidate.provider === name)
						.map(({ id, name: label }) => ({
							value: id,
							label,
							icon: providerLooks[name].icon,
						}))}
					value={model}
					onValueChange={(next) => onChange({ model: next })}
				/>
			))}
		</Picker>
	);
}

/** The model, how it runs, and the Access Mode. */
export function PreferencePickers({
	value,
	provider,
	onChange,
}: {
	value: Preferences;
	provider?: Provider;
	onChange: (change: Partial<Preferences>) => void;
}) {
	const { accessMode } = value;
	const access = accessLooks.find((look) => look.value === accessMode);
	return (
		<>
			<ModelPicker
				value={value}
				provider={provider}
				onChange={onChange}
				className={quiet}
			/>
			<Picker
				icon={access?.icon}
				label={access?.label ?? accessMode}
				align="start"
				className={quiet}
			>
				<PickerOptions
					title="Access Mode"
					options={accessLooks}
					value={accessMode}
					onValueChange={(next) => onChange({ accessMode: next })}
				/>
			</Picker>
		</>
	);
}
