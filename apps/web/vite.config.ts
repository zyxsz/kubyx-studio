import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { varlockVitePlugin } from "@varlock/vite-integration";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { languages } from "./translate/plugin";

export default defineConfig({
	server: {
		port: 3001,
		// The desktop window expects exactly this address.
		strictPort: true,
		watch: { ignored: ["**/src-tauri/**"] },
	},
	// Designs run in a worker, whose parts load each other.
	worker: { format: "es" },
	resolve: {
		tsconfigPaths: true,
	},
	plugins: [
		languages(),
		varlockVitePlugin({ ssrInjectMode: "auto-load" }),
		tailwindcss(),
		tanstackRouter({
			target: "react",
			autoCodeSplitting: true,
		}),
		react(),
	],
});
