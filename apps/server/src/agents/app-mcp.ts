import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { z } from "zod";
import type { AgentOptions, AgentTool, ToolResult } from "./agent";
import { APP_SERVER } from "./app-tools";

// Claude and Codex take the app's tools directly. Gemini only takes them from an MCP server, so this is one: a small part of
// the Model Context Protocol over HTTP, on this PC only, at an address that one agent knows.

let address = "";
export const useToolAddress = (url: string) => {
	address = url;
};

/** Gemini gives up on a tool after three minutes. Before that, it hears how to go on waiting. */
const HOLDS = 150_000;
/** Goes on waiting for a tool that takes longer. */
export const WAIT = "tool_wait";
/** The server whose tools Gemini only looks up when it needs them. */
export const MORE_SERVER = `${APP_SERVER}-more`;

type Content =
	| { type: "text"; text: string }
	| { type: "image"; data: string; mimeType: string };
type Answer = { content: Content[]; isError?: boolean };

const say = (text: string, isError = false): Answer => ({
	content: [{ type: "text", text }],
	...(isError && { isError }),
});

const toAnswer = (result: string | ToolResult): Answer =>
	typeof result === "string"
		? say(result)
		: {
				content: [
					{ type: "text", text: result.text },
					...result.pictures.map(
						({ mediaType, data }) =>
							({ type: "image", data, mimeType: mediaType }) as const,
					),
				],
				...(result.isFailure && { isError: true }),
			};

const STILL = /^“[^”]+” is still running, as call ([\w-]+)\./;
/** Which call it goes on with, when a tool wasn't done yet. */
export const stillRunning = (output: string) => output.match(STILL)?.[1];

const toTool = ({ name, description, input }: AgentTool) => {
	const { $schema: _, ...inputSchema } = z.toJSONSchema(z.object(input), {
		// Gemini writes what goes in, so what a default adds afterwards isn't asked for.
		io: "input",
	});
	return { name, description, inputSchema };
};

const waitTool = {
	name: WAIT,
	description:
		"Goes on waiting for a tool of the app that said it's still running, and gives you its result. Call it again when it says so again.",
	inputSchema: {
		type: "object",
		properties: {
			call: { type: "string", description: "The call it named." },
		},
		required: ["call"],
	},
};

class ToolHost {
	/** Tools that took too long, with what comes out of them. */
	readonly #late = new Map<string, { name: string; answer: Promise<Answer> }>();

	constructor(
		private readonly options: Pick<
			AgentOptions,
			"tools" | "onMisuse" | "remind"
		>,
		private readonly holds: number,
	) {}

	list(isMore: boolean) {
		const tools = this.options.tools.filter(
			({ rare }) => (rare !== undefined) === isMore,
		);
		return [...tools.map(toTool), ...(isMore ? [] : [waitTool])];
	}

	async call(name: string, input: unknown): Promise<Answer> {
		if (name === WAIT) {
			const id = String((input as { call?: unknown } | undefined)?.call ?? "");
			const late = this.#late.get(id);
			return late
				? this.#wait(id, late)
				: say("No such call is running. Its result was already given.", true);
		}
		return this.#wait(randomUUID().slice(0, 8), {
			name,
			answer: this.#run(name, input),
		});
	}

	async #wait(id: string, late: { name: string; answer: Promise<Answer> }) {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const answer = await Promise.race([
			late.answer,
			new Promise<undefined>((resolve) => {
				timer = setTimeout(() => resolve(undefined), this.holds);
			}),
		]);
		clearTimeout(timer);
		if (answer) {
			this.#late.delete(id);
			return answer;
		}
		this.#late.set(id, late);
		return say(
			`“${late.name}” is still running, as call ${id}. That's normal for something this long. Call ${WAIT} with it to get the result. Don't start it again.`,
		);
	}

	async #run(name: string, input: unknown): Promise<Answer> {
		const { tools, onMisuse, remind } = this.options;
		const tool = tools.find((one) => one.name === name);
		if (!tool) return say("This tool doesn't exist.", true);
		const read = z.object(tool.input).safeParse(input ?? {});
		if (!read.success) {
			onMisuse?.(tool.name, read.error.message);
			return say(read.error.message, true);
		}
		try {
			const answer = toAnswer(await tool.run(read.data));
			const reminder = remind?.();
			if (reminder) answer.content.push({ type: "text", text: reminder });
			return answer;
		} catch (error) {
			return say(error instanceof Error ? error.message : String(error), true);
		}
	}
}

const hosts = new Map<string, ToolHost>();

/** Offers one agent the app's tools, until it's closed. */
export function openToolHost(
	options: Pick<AgentOptions, "tools" | "onMisuse" | "remind">,
	holds = HOLDS,
) {
	const token = randomUUID();
	hosts.set(token, new ToolHost(options, holds));
	const hasMore = options.tools.some(({ rare }) => rare !== undefined);
	const server = (name: string, path: string) => ({
		type: "http",
		name,
		url: `${address}/tools/${token}/${path}`,
		headers: [],
	});
	return {
		servers:
			options.tools.length === 0
				? []
				: [
						server(APP_SERVER, "main"),
						...(hasMore ? [server(MORE_SERVER, "more")] : []),
					],
		close: () => {
			hosts.delete(token);
		},
	};
}

type Message = {
	id?: string | number | null;
	method?: string;
	params?: {
		name?: string;
		arguments?: unknown;
		protocolVersion?: string;
	};
};

const VERSION = "2025-11-25";

async function reply(host: ToolHost, isMore: boolean, message: Message) {
	const { id, method, params } = message;
	const result = (value: unknown) => ({ jsonrpc: "2.0", id, result: value });
	switch (method) {
		case "initialize":
			return result({
				protocolVersion: params?.protocolVersion ?? VERSION,
				capabilities: { tools: {} },
				serverInfo: { name: APP_SERVER, version: "1.0.0" },
			});
		case "ping":
			return result({});
		case "tools/list":
			return result({ tools: host.list(isMore) });
		case "tools/call":
			return result(
				await host.call(String(params?.name ?? ""), params?.arguments),
			);
		default:
			return {
				jsonrpc: "2.0",
				id,
				error: { code: -32601, message: "This isn't supported here." },
			};
	}
}

export const toolRoutes = new Hono()
	.post("/:token/:which", async (c) => {
		const host = hosts.get(c.req.param("token"));
		// A website always says where it's from, and no website may use these.
		if (!host || c.req.header("origin")) return c.notFound();
		const message = (await c.req.json()) as Message;
		// Only told, so there's nothing to answer.
		if (message.id === undefined || message.id === null) {
			return c.body(null, 202);
		}
		return c.json(await reply(host, c.req.param("which") === "more", message));
	})
	// It would listen here for news, but there are none.
	.get("/:token/:which", (c) => c.body(null, 405))
	.delete("/:token/:which", (c) => c.body(null, 200));
