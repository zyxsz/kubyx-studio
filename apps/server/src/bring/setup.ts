import { mkdir, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import agents from "./template/AGENTS.md" with { type: "text" };
import architecture from "./template/architecture.md" with { type: "text" };
import check from "./template/Check.luau" with { type: "text" };
import client from "./template/Client.client.luau" with { type: "text" };
import clientNet from "./template/ClientNet.luau" with { type: "text" };
import luneCheck from "./template/lune-check.luau" with { type: "text" };
import luneTest from "./template/lune-test.luau" with { type: "text" };
import netTest from "./template/Net_Test.luau" with { type: "text" };
import port from "./template/port.md" with { type: "text" };
import rateLimit from "./template/RateLimit.luau" with { type: "text" };
import readme from "./template/README.md" with { type: "text" };
import server from "./template/Server.server.luau" with { type: "text" };
import serverNet from "./template/ServerNet.luau" with { type: "text" };
import services from "./template/Services.luau" with { type: "text" };
import security from "./template/security.md" with { type: "text" };

// The base of a structured game: folders, tools, checks, and the few modules every game needs. It never writes over a file
// that's there.

export const layouts = ["single", "several"] as const;
export type Layout = (typeof layouts)[number];

export type SetupPlace = {
	/** The name of its folder, such as "lobby". */
	folder: string;
	/** What it's called in the game. */
	title?: string;
};

/** The newest ones this was tried with. */
const TOOLS = {
	rojo: "rojo-rbx/rojo@7.8.1",
	wally: "UpliftGames/wally@0.3.2",
	"wally-package-types": "JohnnyMorganz/wally-package-types@1.7.0",
	selene: "Kampfkarren/selene@0.33.0",
	stylua: "JohnnyMorganz/StyLua@2.7.0",
	"luau-lsp": "JohnnyMorganz/luau-lsp@1.71.0",
	lune: "lune-org/lune@0.11.2",
};

const FIRST_PORT = 34872;

const folder = (paths: Record<string, string>) => ({
	$className: "Folder",
	...Object.fromEntries(
		Object.entries(paths).map(([name, path]) => [
			name,
			// Folders that are still empty aren't in Git, and Rojo would stop without them.
			{ $path: { optional: path } },
		]),
	),
});

const side = (path: string) =>
	folder({
		startup: `${path}/startup`,
		services: `${path}/services`,
		modules: `${path}/modules`,
	});

function rojoProject({
	name,
	port,
	code,
	place,
}: {
	name: string;
	port: number;
	/** Where the shared code is, from the project file. */
	code: string;
	/** Where the code of only this place is. */
	place?: string;
}) {
	const root = place ? "../../" : "";
	const optional = (path: string) => ({ $path: { optional: path } });
	return {
		name,
		servePort: port,
		tree: {
			$className: "DataModel",
			ReplicatedStorage: {
				Shared: { $path: `${code}/common` },
				...(place && { Place: optional(`${place}/common`) }),
				Packages: optional(`${root}Packages`),
				Assets: optional(`${root}assets/shared`),
			},
			ServerStorage: {
				Assets: optional(`${root}assets/server`),
			},
			ServerScriptService: {
				Server: side(`${code}/server`),
				...(place && { Place: side(`${place}/server`) }),
				ServerPackages: optional(`${root}ServerPackages`),
			},
			StarterPlayer: {
				StarterPlayerScripts: {
					Client: {
						...side(`${code}/client`),
						ui: optional(`${code}/client/ui`),
					},
					...(place && {
						Place: {
							...side(`${place}/client`),
							ui: optional(`${place}/client/ui`),
						},
					}),
				},
			},
		},
	};
}

const json = (value: unknown) => `${JSON.stringify(value, null, "\t")}\n`;

const toPackageName = (name: string) =>
	name
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "") || "game";

const IGNORED = `# Made again by the tools
/build/
/Packages/
/ServerPackages/
/DevPackages/
sourcemap.json

# Places are saved on Roblox. Copies to work with stay on this PC.
*.rbxl
*.rbxlx
*.lock
!wally.lock

# Secrets
.env
.env.*

# What agents and editors leave behind
/.local/
/work/
.DS_Store
`;

const treeOf = (layout: Layout, places: SetupPlace[]) =>
	layout === "single"
		? `src/
  client/       what runs on each player's device: startup, services, modules, ui
  server/       what decides: startup, services, modules
  common/       rules, numbers and helpers for both sides
assets/         models that scripts use
tests/          tests that need no Studio
lune/           lune run check, lune run test
docs/`
		: `shared/         what every place uses
  client/       what runs on each player's device: startup, services, modules, ui
  server/       what decides: startup, services, modules
  common/       rules, numbers and helpers for both sides
places/
${places.map(({ folder }) => `  ${folder}/src/`.padEnd(16)).join("\n")}  only this place's client, server and common
assets/         models that scripts use
tests/          tests that need no Studio
lune/           lune run check, lune run test
docs/`;

/** Every file of the base, by its path. */
export function setupFiles({
	name,
	layout,
	places,
}: {
	name: string;
	layout: Layout;
	places: SetupPlace[];
}): Record<string, string> {
	const code = layout === "single" ? "src" : "shared";
	const fill = (text: string, values: Record<string, string>) =>
		Object.entries({ code, ...values }).reduce(
			(all, [key, value]) => all.replaceAll(`{${key}}`, value),
			text,
		);
	const several = layout === "several";
	return {
		"rokit.toml": `# The tools of this project, installed with \`rokit install\`.
[tools]
${Object.entries(TOOLS)
	.map(([tool, version]) => `${tool} = "${version}"`)
	.join("\n")}
`,
		"wally.toml": `[package]
name = "game/${toPackageName(name)}"
version = "0.1.0"
registry = "https://github.com/UpliftGames/wally-index"
realm = "shared"
private = true

# Packages for both sides. After a change: wally install
[dependencies]

# Packages only the server gets
[server-dependencies]
`,
		"selene.toml": `std = "roblox"
exclude = ["Packages/**", "ServerPackages/**", "original/**"]
`,
		"stylua.toml": `column_width = 120
line_endings = "Unix"
indent_type = "Tabs"
quote_style = "AutoPreferDouble"
call_parentheses = "Always"
`,
		".styluaignore": "Packages/\nServerPackages/\noriginal/\n",
		".luaurc": json({ languageMode: "strict", lint: { "*": true } }),
		".gitignore": IGNORED,
		".gitattributes": `* text=auto eol=lf
*.rbxm binary
*.rbxl binary
*.png binary
*.blend filter=lfs diff=lfs merge=lfs -text
*.fbx filter=lfs diff=lfs merge=lfs -text
`,
		".editorconfig": `root = true

[*]
charset = utf-8
end_of_line = lf
insert_final_newline = true
indent_style = tab
`,
		".vscode/settings.json": json({
			"luau-lsp.platform.type": "roblox",
			"luau-lsp.sourcemap.rojoProjectFile": several
				? `places/${places[0]?.folder ?? "game"}/default.project.json`
				: "default.project.json",
			"[luau]": {
				"editor.defaultFormatter": "JohnnyMorganz.stylua",
				"editor.formatOnSave": true,
			},
			"files.eol": "\n",
		}),
		...(several
			? Object.fromEntries(
					places.flatMap(({ folder, title }, index) => [
						[
							`places/${folder}/src/common/Place.luau`,
							`--!strict\n-- Which place this is, for code that all of them share.\nreturn { name = "${folder}" }\n`,
						],
						[
							`places/${folder}/default.project.json`,
							json(
								rojoProject({
									name: title ? `${name} ${title}` : `${name} ${folder}`,
									port: FIRST_PORT + 1 + index,
									code: "../../shared",
									place: "src",
								}),
							),
						],
					]),
				)
			: {
					"default.project.json": json(
						rojoProject({ name, port: FIRST_PORT, code: "src" }),
					),
				}),
		[`${code}/server/startup/Server.server.luau`]: server,
		[`${code}/server/modules/net/Net.luau`]: serverNet,
		[`${code}/client/startup/Client.client.luau`]: client,
		[`${code}/client/modules/net/Net.luau`]: clientNet,
		[`${code}/common/modules/startup/Services.luau`]: services,
		[`${code}/common/modules/net/Check.luau`]: check,
		[`${code}/common/modules/net/RateLimit.luau`]: rateLimit,
		"tests/Net_Test.luau": fill(netTest, {}),
		// Without the game's name: `{name}` is Luau in there.
		"lune/check.luau": fill(luneCheck, {}),
		"lune/test.luau": luneTest,
		"README.md": fill(readme, {
			name,
			serve: several
				? places.map(({ folder }) => `rojo serve places/${folder}`).join("\n")
				: "rojo serve",
			folders: several
				? `| \`shared\` | Code for all places: \`client\`, \`server\` and \`common\` |
${places.map(({ folder, title }) => `| \`places/${folder}\` | Code only ${title ?? folder} has |`).join("\n")}`
				: `| \`src/client\` | What runs on each player's device |
| \`src/server\` | What decides, and saves |
| \`src/common\` | Rules, numbers and helpers for both sides |`,
		}),
		"AGENTS.md": fill(agents, { name }),
		"CLAUDE.md": "@AGENTS.md\n",
		"docs/architecture.md": fill(architecture, {
			name,
			tree: treeOf(layout, places),
			places: several
				? "| `places/<place>/src/server`, `client`, `common` | A folder called `Place` beside each of the three above |\n"
				: "",
		}),
		"docs/security.md": security,
		"docs/port.md": port,
	};
}

/** Writes the base into a Project, and says what was there already. */
export async function setUp(
	project: string,
	input: Parameters<typeof setupFiles>[0],
) {
	const made: string[] = [];
	const kept: string[] = [];
	for (const [path, text] of Object.entries(setupFiles(input))) {
		const full = join(project, path);
		if (await stat(full).catch(() => null)) {
			kept.push(path);
			continue;
		}
		await mkdir(dirname(full), { recursive: true });
		await writeFile(full, text);
		made.push(path);
	}
	return { made, kept };
}
