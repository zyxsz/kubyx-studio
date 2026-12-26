// Starts the Luau engine with a stand-in for Roblox around it. What it needs from outside comes through `Host`.
import { LuauState } from "luau-web";

/** The stand-in's own files, in the order they build on each other. */
export const RUNTIME = [
	"types",
	"instances",
	"layout",
	"input",
	"design",
] as const;

export type Host = {
	/** A file of the Project. The engine can't wait in the middle of a `require`, so the answer has to be there at once. */
	source(path: string): string;
	/** "width|lines". */
	measure(
		text: string,
		font: string,
		size: number,
		width: number,
		isRich: boolean,
	): string;
	/** Something that isn't real here: `missing`, `skipped`, `stood in` or `warn`. */
	note(kind: string, text: string): void;
	error(text: string): void;
	/** A click, a sound, or what the game would have sent to its server. */
	event(kind: string, name: string, args: string): void;
	cursor(shape: string): void;
	/** The design changed its own state. */
	state(json: string): void;
	/** What the design says about itself, once it's open. */
	design(json: string): void;
	/** Pictures the design waits for. Answered with the input `loaded`. */
	preload(token: number, json: string): void;
};

export type Call = (name: string, ...args: unknown[]) => Promise<unknown>;

const first = (value: unknown) => (Array.isArray(value) ? value[0] : value);

export async function start({
	files,
	api,
	tree,
	host,
}: {
	/** `RUNTIME` by name. */
	files: Record<string, string>;
	/** Every class, property and enum of Roblox. */
	api: string;
	/** Rojo's sourcemap, as JSON. */
	tree: string;
	host: Host;
}): Promise<{ call: Call; close: () => void }> {
	const state = await LuauState.createAsync();
	const { env } = state;
	env.setreadonly(env.global ?? env, false);
	env.setreadonly(env, false);
	const bridge: Record<string, unknown> = {
		load: (source: string, name: string) => {
			try {
				return state.loadstring(source, name);
			} catch (error) {
				return `${name}: it doesn't compile. ${error instanceof Error ? error.message : error}`;
			}
		},
		...host,
	};
	// Each one is a global with a private name, and Luau gathers them into one table.
	const names = Object.keys(bridge);
	for (const name of names) env.set(`__host_${name}`, bridge[name], true);
	const run = async (source: string) =>
		first(await state.loadstring(source, "=boot", true)());
	env.set("__api", state.loadstring(api, "=api", true), true);
	await run(`
		local host = {}
		${names.map((name) => `host.${name} = __host_${name}`).join("\n")}
		__R = { host = host, api = __api() }
		return true`);
	for (const name of RUNTIME) {
		env.set(
			"__chunk",
			state.loadstring(files[name] ?? "", `=design/${name}.luau`, true),
			true,
		);
		await run("__chunk(__R) return true");
	}
	const calls = (await run(`
		local R = __R
		return function(name, ...) return R[name](...) end`)) as (
		...args: unknown[]
	) => unknown;
	const call: Call = async (name, ...args) => first(await calls(name, ...args));
	await call("tree", tree);
	return { call, close: () => state.destroy() };
}
