import { installed } from "@kubyx-studio/db/installed";

// The window of the installed app sets everything the server has to know. `varlock` only comes along in development.
if (!installed) await import("varlock/auto-load");

/** Where the interface is served from in development. */
export const devOrigin = process.env.CORS_ORIGIN;

/** Packaged desktop builds serve the frontend from their own origin, not CORS_ORIGIN. */
export const desktopOrigins = ["tauri://localhost", "http://tauri.localhost"];
