import { ENV } from "../env";

declare global {
	interface Window {
		/** The window of the installed app sets it, because its server takes any port that's free. */
		KUBYX_SERVER?: string;
	}
}

/** Where the server is, without a slash at the end. */
export const serverUrl = (window.KUBYX_SERVER ?? ENV.VITE_SERVER_URL).replace(
	/\/$/,
	"",
);
