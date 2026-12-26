--!strict
-- Runs the tests: `lune run test`, or `lune run test Shop` for those with Shop in their name.
-- Every file in tests/ that ends with _Test.luau returns function(t), and uses t.test, t.equal, t.same and t.throws.
local fs = require("@lune/fs")
local process = require("@lune/process")
local serde = require("@lune/serde")

local filter = process.args[1]
local passed, failed = 0, 0

local function show(value: any): string
	return if type(value) == "table" then serde.encode("json", value) else tostring(value)
end

local function isSame(a: any, b: any): boolean
	if type(a) ~= "table" or type(b) ~= "table" then
		return a == b
	end
	for key, value in a do
		if not isSame(value, b[key]) then
			return false
		end
	end
	for key in b do
		if a[key] == nil then
			return false
		end
	end
	return true
end

local t = {}
function t.equal(found: any, wanted: any)
	if found ~= wanted then
		error(`expected {show(wanted)}, got {show(found)}`, 2)
	end
end
function t.same(found: any, wanted: any)
	if not isSame(found, wanted) then
		error(`expected {show(wanted)}, got {show(found)}`, 2)
	end
end
function t.throws(run: () -> ())
	if pcall(run) then
		error("expected an error", 2)
	end
end
function t.test(name: string, run: () -> ())
	local isDone, problem = pcall(run)
	if isDone then
		passed += 1
	else
		failed += 1
		print(`  failed: {name}\n    {problem}`)
	end
end

if fs.isDir("tests") then
	for _, file in fs.readDir("tests") do
		if not file:match("_Test%.luau$") or (filter and not file:find(filter, 1, true)) then
			continue
		end
		local isLoaded, suite = pcall(function()
			return (require :: any)(`../tests/{file:gsub("%.luau$", "")}`)
		end)
		if isLoaded and type(suite) == "function" then
			suite(t)
		else
			failed += 1
			print(`  {file} couldn't be loaded: {suite}`)
		end
	end
end
print(`{passed} passed, {failed} failed`)
process.exit(if failed > 0 then 1 else 0)
