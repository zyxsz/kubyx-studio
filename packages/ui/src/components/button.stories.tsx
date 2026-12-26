import { Icon } from "@kubyx-studio/ui/components/icon";
import { AddIcon, DesignIcon, SearchIcon } from "@kubyx-studio/ui/lib/icons";
import { States } from "#.storybook/demo/layout";
import preview from "#.storybook/preview";
import { Button } from "./button";

const meta = preview.meta({
	title: "Base/Button",
	component: Button,
	args: { children: "Port to Roblox" },
	argTypes: {
		variant: {
			control: "select",
			options: [
				"default",
				"secondary",
				"outline",
				"ghost",
				"destructive",
				"destructive-soft",
				"link",
			],
		},
		size: { control: "select", options: ["sm", "default", "lg"] },
	},
});

export const Playground = meta.story();

const variants = [
	"default",
	"secondary",
	"outline",
	"ghost",
	"destructive",
	"destructive-soft",
] as const;
const labels = {
	default: "Allow",
	secondary: "Port to Roblox",
	outline: "Not now",
	ghost: "Send now",
	destructive: "Delete Place",
	"destructive-soft": "Delete Place",
};

export const AllStates = meta.story({
	parameters: {
		pseudo: {
			hover: ".is-hover",
			active: ".is-active",
			focusVisible: ".is-focus",
		},
	},
	render: () => (
		<States
			columns={["Normal", "Hover", "Pressed", "Focus", "Disabled", "Loading"]}
			rows={variants.map((variant) => ({
				label: variant,
				cells: [
					{},
					{ className: "is-hover" },
					{ className: "is-hover is-active" },
					{ className: "is-focus" },
					{ disabled: true },
					{ loading: true },
				].map((props, index) => (
					<Button key={index} variant={variant} {...props}>
						{labels[variant]}
					</Button>
				)),
			}))}
		/>
	),
});

export const Sizes = meta.story({
	render: () => (
		<div className="flex items-center gap-3">
			<Button size="sm">Small</Button>
			<Button>Default</Button>
			<Button size="lg">Large</Button>
			<Button variant="secondary">
				<Icon icon={AddIcon} size={14} />
				With an icon
			</Button>
		</div>
	),
});

export const IconOnly = meta.story({
	render: () => (
		<div className="flex items-center gap-2">
			<Button variant="ghost" size="icon-sm" aria-label="Search">
				<Icon icon={SearchIcon} size={14} />
			</Button>
			<Button variant="ghost" size="icon" aria-label="Search">
				<Icon icon={SearchIcon} />
			</Button>
			<Button variant="secondary" size="icon-lg" aria-label="Designs">
				<Icon icon={DesignIcon} />
			</Button>
			<Button variant="ghost" size="icon" aria-label="Search" disabled>
				<Icon icon={SearchIcon} />
			</Button>
		</div>
	),
});
