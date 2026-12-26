import { defineConfig } from "drizzle-kit";
import "varlock/auto-load";
import { databaseUrl } from "./src/folder";

export default defineConfig({
	schema: "./src/schema/index.ts",
	out: "./src/migrations",
	dialect: "turso",
	dbCredentials: {
		url: databaseUrl(),
	},
});
