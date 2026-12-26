import { defineConfig } from "tsdown";

export default defineConfig({
	entry: "./src/main.ts",
	format: "esm",
	outDir: "./dist",
	clean: true,
	loader: { ".md": "text", ".luau": "text", ".py": "text" },
	deps: {
		alwaysBundle: [/@kubyx-studio\/.*/],
	},
});
