import type { AppRouter } from "@kubyx-studio/api/routers/index";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { tr } from "@kubyx-studio/ui/lib/language";
import {
	createTRPCClient,
	httpBatchStreamLink,
	httpSubscriptionLink,
	splitLink,
} from "@trpc/client";
import { ENV } from "../env";

const server = ENV.VITE_SERVER_URL.replace(/\/$/, "");
const url = `${server}/trpc`;

export const api = createTRPCClient<AppRouter>({
	links: [
		splitLink({
			condition: ({ type }) => type === "subscription",
			true: splitLink({
				// One more would take the last connection of that name.
				condition: ({ path }) => path === "browser.watch",
				true: httpSubscriptionLink({
					url: url.replace("//localhost:", "//127.0.0.1:"),
				}),
				false: httpSubscriptionLink({ url }),
			}),
			// Each answer comes as soon as it's there. The web view only opens six connections to one address, and
			// everything that's watched holds one, so the rest uses another name for the same server.
			false: httpBatchStreamLink({
				url: url.replace("//localhost:", "//127.0.0.1:"),
			}),
		}),
	],
});

export const attachmentUrl = (id: string) => `${server}/attachments/${id}`;

/** Where the files of a Design are. Under the server's other name, so they don't wait for what's being watched. */
export const designUrl = (path: string) =>
	`${server.replace("//localhost:", "//127.0.0.1:")}/${path}`;

/** Runs something on the server, and tells the user when it doesn't work. */
export async function attempt<Result>(
	run: Promise<Result>,
): Promise<Result | undefined> {
	try {
		return await run;
	} catch (error) {
		notify({
			kind: "error",
			title: "That didn’t work",
			description: error instanceof Error ? tr(error.message) : undefined,
		});
		return undefined;
	}
}
