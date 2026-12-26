--!strict
-- Checks everything that can be checked without Studio: `lune run check`. It ends with an error if one part fails.
--   lune run check fast    leaves out the types, which take longest
local fs = require("@lune/fs")
local net = require("@lune/net")
local process = require("@lune/process")
local serde = require("@lune/serde")

local CODE = "{code}"
local isFast = process.args[1] == "fast"
local failed: { string } = {}

local function run(title: string, program: string, args: { string }): boolean
	local result = process.exec(program, args)
	print(`{if result.ok then "ok    " else "FAILED"} {title}`)
	if not result.ok then
		print(result.stdout .. result.stderr)
		table.insert(failed, title)
	end
	return result.ok
end

local sources = { CODE }
local projects: { { name: string, folder: string } } = {}
if fs.isDir("places") then
	table.insert(sources, "places")
	for _, place in fs.readDir("places") do
		if fs.isFile(`places/{place}/default.project.json`) then
			table.insert(projects, { name = place, folder = `places/{place}/` })
		end
	end
else
	table.insert(projects, { name = "game", folder = "" })
end
if not fs.isDir("build") then
	fs.writeDir("build")
end

-- Each place can be built, so every path in its Rojo project is there.
for _, project in projects do
	run(
		`{project.name} builds`,
		"rojo",
		{ "build", `{project.folder}default.project.json`, "-o", `build/{project.name}.rbxl` }
	)
end
run("style", "stylua", { "--check", CODE, "tests", if fs.isDir("places") then "places" else CODE })
run("lints", "selene", sources)

-- What may never be in this project, because it opens a door for cheaters.
local forbidden = {
	{ "%.OnServerEvent", "listens to a remote without rules. Use Net.listen" },
	{ "%.OnServerInvoke", "answers a remote without rules. Use Net.answer" },
	{ ":InvokeClient%(", "waits for a player's device, which may never answer" },
	{ "loadstring%s*%(", "runs text as code" },
	{ "require%s*%(%s*%d+", "loads a module of someone else by its id" },
	{ "getfenv%s*%(", "reaches into other scripts' variables" },
}
local doors = 0
local function walk(folder: string)
	for _, name in fs.readDir(folder) do
		local path = `{folder}/{name}`
		if fs.isDir(path) then
			walk(path)
		elseif name:match("%.luau$") and path ~= `{CODE}/server/modules/net/Net.luau` then
			local number = 0
			for line in (fs.readFile(path) .. "\n"):gmatch("(.-)\n") do
				number += 1
				local code = line:gsub("%-%-.*$", "")
				for _, rule in forbidden do
					if code:find(rule[1]) then
						doors += 1
						print(`  {path}:{number} {rule[2]}`)
					end
				end
			end
		end
	end
end
for _, source in sources do
	walk(source)
end
print(`{if doors == 0 then "ok    " else "FAILED"} no open doors`)
if doors > 0 then
	table.insert(failed, "no open doors")
end

run("tests", "lune", { "run", "test" })

if not isFast then
	-- What Roblox has, so types can be checked. Fetched once.
	local types = "build/roblox.d.luau"
	if not fs.isFile(types) then
		local isThere, answer = pcall(
			net.request,
			"https://raw.githubusercontent.com/JohnnyMorganz/luau-lsp/1.71.0/scripts/globalTypes.d.luau"
		)
		if isThere and answer.ok then
			fs.writeFile(types, answer.body)
		else
			print("FAILED Roblox's types couldn't be downloaded, so nothing knows what an Instance is")
		end
	end
	for _, project in projects do
		local map = `build/{project.name}.sourcemap.json`
		local isMapped = process.exec(
			"rojo",
			{ "sourcemap", `{project.folder}default.project.json`, "-o", map, "--include-non-scripts" }
		)
		if not isMapped.ok then
			print(isMapped.stderr)
			table.insert(failed, `{project.name} types`)
			continue
		end
		if project.folder ~= "" then
			-- Rojo writes paths from the project's folder, and the checker reads them from here.
			local tree = serde.decode("json", fs.readFile(map))
			local function rebase(node: any)
				if node.filePaths then
					for index, path in node.filePaths do
						local whole = project.folder .. path:gsub("\\", "/")
						repeat
							local before = whole
							whole = whole:gsub("[^/]+/%.%./", "", 1)
						until whole == before
						node.filePaths[index] = whole
					end
				end
				for _, child in node.children or {} do
					rebase(child)
				end
			end
			rebase(tree)
			fs.writeFile(map, serde.encode("json", tree))
		end
		run(`{project.name} types`, "luau-lsp", {
			"analyze",
			`--defs=@roblox={types}`,
			`--sourcemap={map}`,
			"--platform=roblox",
			"--ignore=**/Packages/**",
			"--ignore=**/ServerPackages/**",
			CODE,
			if project.folder ~= "" then `{project.folder}src` else CODE,
		})
	end
end

if #failed > 0 then
	print(`\nNot good yet: {table.concat(failed, ", ")}`)
	process.exit(1)
end
print("\nEverything is fine.")
