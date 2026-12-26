import { homedir } from "node:os";
import { join } from "node:path";
import { installed } from "./installed";

/**
 * Everything the app keeps for the user. The app from source has a folder of its own, so a change to the database that isn't
 * released yet never reaches the installed one.
 */
export const USER_FOLDER = join(
	homedir(),
	installed ? ".kubyx-studios" : ".kubyx-studios-dev",
	"data",
);

/** Another one lets a second copy run beside the app, for testing. */
export const dataFolder = process.env.KUBYX_DATA_FOLDER ?? USER_FOLDER;

export const DATABASE = "studio.db";

/** Where the database is. `DATABASE_URL` only has to be set for another one. */
export const databaseUrl = () =>
	process.env.DATABASE_URL ||
	`file:${join(dataFolder, DATABASE).replaceAll("\\", "/")}`;
