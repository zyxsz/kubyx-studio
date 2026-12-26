const { KUBYX_INSTALLED, KUBYX_PORT } = process.env;

/**
 * What the window of the installed app tells the server it starts, or null for the app from source. The server ends when its
 * window lets go of its input.
 */
export const installed =
	KUBYX_INSTALLED === undefined ? null : { port: Number(KUBYX_PORT) };

// Everything the server starts would get these too. An agent that runs Kubyx Studio from source would then open the data of the
// installed one. So this has to be read before anything else, see `main.ts` of the server.
if (installed) {
	delete process.env.KUBYX_INSTALLED;
	delete process.env.KUBYX_PORT;
}
