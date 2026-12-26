import { defineMain } from "@storybook/react-vite/node";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";

export default defineMain({
	framework: "@storybook/react-vite",
	stories: ["../src/**/*.stories.tsx"],
	addons: [
		"@storybook/addon-docs",
		"@storybook/addon-a11y",
		"storybook-addon-pseudo-states",
	],
	core: { disableTelemetry: true },
	storySorts: [
		{
			order: [
				"Pages",
				"Foundations",
				"Base",
				"Pixels",
				"Sidebar",
				"Thread",
				"Side panel",
			],
		},
	],
	viteFinal: async (config) => {
		const { mergeConfig } = await import("vite");
		return mergeConfig(config, {
			plugins: [tailwindcss(), react()],
			resolve: { tsconfigPaths: true },
		});
	},
});
