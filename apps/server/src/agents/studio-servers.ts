import { readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Provider } from "@kubyx-studio/api/contract";
import type { AgentTool } from "./agent";

const read = (path: string, parse: (text: string) => unknown): unknown => {
	try {
		return parse(readFileSync(path, "utf8"));
	} catch {
		return undefined;
	}
};

/** The names of the servers in a list that are Roblox Studio's own. */
export const studioServersIn = (servers: unknown) =>
	Object.entries((servers ?? {}) as Record<string, unknown>).flatMap(
		([name, server]) =>
			/Roblox[\\/]+mcp\.bat|StudioMCP/i.test(JSON.stringify(server) ?? "")
				? [name]
				: [],
	);

type ClaudeConfig = {
	mcpServers?: unknown;
	projects?: Record<string, { mcpServers?: unknown }>;
};

const plain = (path: string) => path.replaceAll("\\", "/").toLowerCase();

/** Plugins of Antigravity can bring servers along. */
function pluginServers(home: string) {
	const plugins = join(home, ".gemini", "config", "plugins");
	try {
		return readdirSync(plugins).map((name) =>
			join(plugins, name, "mcp_config.json"),
		);
	} catch {
		return [];
	}
}

/** Every list of MCP servers that counts for this Provider in this folder. The last one counts most. */
function lists(provider: Provider, folder: string, home: string): unknown[] {
	const roots = folder ? [home, folder] : [home];
	if (provider === "codex") {
		return roots.map(
			(root) =>
				(
					read(join(root, ".codex", "config.toml"), Bun.TOML.parse) as
						| { mcp_servers?: unknown }
						| undefined
				)?.mcp_servers,
		);
	}
	if (provider === "gemini") {
		const paths = [
			...pluginServers(home),
			join(home, ".gemini", "config", "mcp_config.json"),
			...(folder ? [join(folder, ".agents", "mcp_config.json")] : []),
		];
		return paths.map(
			(path) =>
				(read(path, JSON.parse) as ClaudeConfig | undefined)?.mcpServers,
		);
	}
	const own = read(join(home, ".claude.json"), JSON.parse) as
		| ClaudeConfig
		| undefined;
	if (!folder) return [own?.mcpServers];
	const project = read(join(folder, ".mcp.json"), JSON.parse) as
		| ClaudeConfig
		| undefined;
	const local = Object.entries(own?.projects ?? {}).find(
		([path]) => plain(path) === plain(folder),
	)?.[1];
	return [own?.mcpServers, local?.mcpServers, project?.mcpServers];
}

/** The servers the user set up for a Provider, by name. */
export const serversOf = (
	provider: Provider,
	folder: string,
	home = homedir(),
): Record<string, unknown> =>
	Object.assign({}, ...lists(provider, folder, home));

/**
 * Many people already gave their agents Studio's own MCP server. Inside the app it would go around everything that keeps
 * Studio shared and safe, and its 50 tools take a lot of reading. So agents that have the app's tools don't get it.
 * The user's own settings stay as they are.
 */
export function studioServers(
	provider: Provider,
	folder: string,
	/** Its tools, or whether it has the app's Studio tools. */
	tools: AgentTool[] | boolean,
	home = homedir(),
): string[] {
	const hasStudio =
		typeof tools === "boolean"
			? tools
			: tools.some(({ name }) => name.startsWith("studio_"));
	if (!hasStudio) return [];
	return [...new Set(lists(provider, folder, home).flatMap(studioServersIn))];
}
