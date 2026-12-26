import addonA11y from "@storybook/addon-a11y";
import addonDocs from "@storybook/addon-docs";
import { definePreview } from "@storybook/react-vite";
import pseudoStates from "storybook-addon-pseudo-states";
import { UiProvider } from "../src/components/ui-provider";
import "../src/styles/globals.css";
import { theme } from "./theme";

export default definePreview({
	addons: [addonDocs(), addonA11y(), pseudoStates()],
	tags: ["autodocs"],
	parameters: {
		layout: "padded",
		backgrounds: { disable: true },
		docs: { theme },
		controls: { expanded: true },
		a11y: { test: "todo" },
	},
	decorators: [
		(Story) => (
			<UiProvider>
				<Story />
			</UiProvider>
		),
	],
});
