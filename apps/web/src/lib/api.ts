import type { AppRouter } from "@kubyx-studio/api/routers/index";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { tr } from "@kubyx-studio/ui/lib/language";
import {
	createTRPCClient,
	httpBatchStreamLink,
	httpSubscriptionLink,
	splitLink,
} from "@trpc/client";
import { serverUrl } from "./server-url";

const server = serverUrl;
const url = `${server}/trpc`;

/**
 * The web view only opens six connections to one address, for all of its windows together, and everything that's watched holds
 * one. The seventh would wait forever without a word. So each gets an address of its own: every name that ends in
 * ".localhost" is this PC.
 */
const own = Math.random().toString(36).slice(2, 8);
let count = 0;
const ownUrl = () => {
	count += 1;
	return url.replace(
		/\/\/(localhost|127\.0\.0\.1):/,
		`//${own}-${count}.localhost:`,
	);
};

export const api = createTRPCClient<AppRouter>({
	links: [
		splitLink({
			condition: ({ type }) => type === "subscription",
			true: httpSubscriptionLink({ url: ownUrl }),
			// Each answer comes as soon as it's there.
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
