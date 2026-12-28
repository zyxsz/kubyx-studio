import type { Incoming } from "./requests";

/** Nobody sends more than this for an agent to read. */
const MOST = 1024 * 1024;
const METHODS = ["GET", "POST", "PUT", "PATCH"];

type Answer = { status: number; body: Record<string, string> };

/**
 * Where requests arrive. It's a server of its own, that knows nothing but these addresses: a tunnel that makes its port reachable
 * from the internet never opens the way to the app itself. It only runs while something waits for requests.
 */
export class Door {
	#server: Bun.Server<undefined> | undefined;
	#port = 0;
	problem: string | null = null;

	constructor(
		private readonly answer: (
			id: string,
			token: string,
			request: Incoming,
			raw: Uint8Array,
		) => Answer,
	) {}

	get isOpen() {
		return this.#server !== undefined;
	}

	/** Whether anything about it changed. */
	set(isWanted: boolean, port: number) {
		const before = `${this.isOpen} ${this.problem}`;
		if (!isWanted || port !== this.#port) this.close();
		if (isWanted && !this.#server) {
			this.#port = port;
			try {
				this.#server = Bun.serve({
					port,
					// Not reachable from other devices, unless the user opens a tunnel.
					hostname: "127.0.0.1",
					maxRequestBodySize: MOST,
					fetch: (request) => this.#receive(request),
				});
				this.problem = null;
			} catch {
				this.problem = `Another program uses the port ${port}. Choose another one.`;
			}
		} else if (!isWanted) this.problem = null;
		return before !== `${this.isOpen} ${this.problem}`;
	}

	close() {
		void this.#server?.stop(true);
		this.#server = undefined;
	}

	async #receive(request: Request) {
		const { pathname, search } = new URL(request.url);
		const [, root, id = "", token = "", ...rest] = pathname.split("/");
		if (root !== "run" || !token || rest.length > 0) {
			return Response.json({ error: "not_found" }, { status: 404 });
		}
		if (!METHODS.includes(request.method)) {
			return Response.json({ error: "wrong_method" }, { status: 405 });
		}
		const raw = new Uint8Array(await request.arrayBuffer());
		const headers = Object.fromEntries(request.headers);
		delete headers.cookie;
		const { status, body } = this.answer(
			id,
			token,
			{
				method: request.method,
				query: search.slice(1),
				headers,
				body: new TextDecoder().decode(raw),
			},
			raw,
		);
		return Response.json(body, { status });
	}
}
