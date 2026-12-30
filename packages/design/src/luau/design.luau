-- Runs a design: the game's own module tree and `require`, stand-ins for its services, and one frame at a time.
local R = ...
local T = R.types
local stateOf, make, get = R.stateOf, R.make, R.get
local host = R.host

-- ===== the globals game code expects =====
local sharedTable = {}
local G: any = {
	game = R.game, Game = R.game, workspace = R.workspace, Workspace = R.workspace, task = R.task, shared = sharedTable,
	tick = function() return R.now + 1766600000 end, time = function() return R.now end, elapsedTime = function() return R.now end,
	wait = function(s) return R.task.wait(s), R.now end, delay = function(s, f) R.task.delay(s, f) end, spawn = function(f) R.task.defer(f) end,
	warn = function(...)
		local out = {}
		for i = 1, select("#", ...) do out[i] = tostring((select(i, ...))) end
		host.note("warn", table.concat(out, " "))
	end,
	os = { clock = function() return R.now end, time = function(t) return if t then os.time(t) else math.floor(R.now) + 1766600000 end, date = os.date, difftime = os.difftime },
	settings = function() return {} end, UserSettings = function() return { GetService = function() return {} end } end,
	DateTime = { now = function() return { UnixTimestamp = math.floor(R.now) + 1766600000, UnixTimestampMillis = (R.now + 1766600000) * 1000 } end },
}
for name, t in T do G[name] = t end
-- (`getfenv` would give the same, but asking for it once makes all code five times slower: Luau then no longer trusts its globals)
local env = _G
for name, v in G do env[name] = v end
_G.__DEV__ = true
_G.__ROACT_17_INLINE_CACHE = nil
for _, k in { "profilebegin", "profileend", "setmemorycategory", "resetmemorycategory" } do
	if not (debug :: any)[k] then
		local copy = table.clone(debug) :: any
		copy.profilebegin, copy.profileend, copy.setmemorycategory, copy.resetmemorycategory = function() end, function() end, function() return "" end, function() end
		env.debug = copy
		break
	end
end

-- ===== the game's tree, from Rojo's sourcemap =====
local byPath: { [string]: any } = {}
function R.tree(json: string)
	local function build(node: any, parent: any)
		local inst
		if parent == R.game then
			local ok, s = pcall(R.service, node.className)
			inst = if ok then s else nil
		end
		local class = node.className
		if not inst then
			local info = R.infoOf(class)
			if not info or info.fixed then class = "Folder" end
			inst = make(class)
			stateOf(inst).name = node.name
			inst.Parent = parent
		end
		for _, path in node.filePaths or {} do
			if string.find(path, "%.luau?$") or string.find(path, "%.json$") and class == "ModuleScript" then
				if not string.find(path, "%.project%.json$") and not string.find(path, "%.meta%.json$") then
					stateOf(inst).path = path
					break
				end
			end
		end
		for _, child in node.children or {} do build(child, inst) end
	end
	for _, child in R.decode(json).children do build(child, R.game) end
end

-- ===== require =====
local loaded, loading = {}, {}
local order = {} -- modules in the order they were asked for
R.mocks = {} -- by the module's path in the tree
local requireFn
-- The module that a path such as "./Card" means, seen from the script that asks for it
local function follow(script: any, path: string): any
	local function fail(why: string) error(`require("{path}"): {why}`, 4) end
	local parts = string.split(path, "/")
	local first = table.remove(parts, 1)
	local at = script
	if first == "@game" then
		at = R.game
	elseif first ~= "@self" and first ~= "." and first ~= ".." then
		fail('a path has to begin with "./", "../", "@self/" or "@game/".')
	elseif script == R.game then
		fail('a file of the Design isn\'t in the game\'s tree. Use "@game/ReplicatedStorage/...", or lab.file and lab.piece for the Design\'s own files.')
	elseif first ~= "@self" then
		at = script.Parent
		if first == ".." then at = at and at.Parent end
	end
	for _, part in parts do
		if not at then fail("it leads out of the game.") end
		if part == ".." then
			at = at.Parent
		elseif part ~= "." then
			local ok, service = false, nil
			if at == R.game then ok, service = pcall(R.service, part) end
			local child = if ok then service else at:FindFirstChild(part)
			if not child then fail(`{R.pathOf(stateOf(at))} has no {part}.`) end
			at = child
		end
	end
	return at
end
local function requireFrom(script: any): (any) -> any
	return function(what) return requireFn(if type(what) == "string" then follow(script, what) else what) end
end
local function run(source: string, name: string, script: any): any
	local own = requireFrom(script)
	-- (Luau looks its own functions up only once, and what's in a global too. So whatever is replaced here or changes is given)
	local fn = host.load("local script,require,type,typeof,game,workspace,Game,Workspace,shared=...;" .. source, name)
	if type(fn) == "string" then
		-- (a file with 200 locals has no room for more: it finds them among its globals, and runs slower)
		fn = host.load(source, name)
		if type(fn) == "string" then error(fn, 0) end
		setfenv(fn, setmetatable({ script = script, require = own }, { __index = env }) :: any)
	end
	return fn(script, own, R.type, R.typeof, R.game, R.workspace, R.game, R.workspace, sharedTable)
end
-- A service's client without its server: the functions its file declares, each one shown in the lab when it's called
local function standIn(st: any, source: string): any
	local out = {}
	local title = string.gsub(st.name, "Client$", "")
	for name in string.gmatch(source, "\n%s+([%w_]+) = Instance%.new%(\"BindableEvent\"%)") do out[name] = T.Instance.new("BindableEvent") end
	for name, rest in string.gmatch(source, "\nfunction [%w_]+[.:]([%w_]+)(%([^\n]*)") do
		-- (what listens gives back what stops it: a function or a connection, as its type says)
		local stops = string.find(rest, "%): %(%) %-> %(%)%s*$") ~= nil
		out[name] = function(self, ...)
			local args = if self == out then { ... } else { self, ... }
			if not string.find(name, "^get") and not string.find(name, "^is") and not string.find(name, "^on") then host.event("server", `{title}.{name}`, R.encode(args)) end
			if stops then return function() end end
			if string.find(name, "^on[A-Z]") then return { Disconnect = function() end } end
			return nil
		end
	end
	local function call(_, name, ...) host.event("server", `{title}.{tostring(name)}`, R.encode({ ... })) return nil end
	out.networker = { fetch = call, fire = call, call = call }
	return out
end
function requireFn(what: any): any
	if R.typeof(what) ~= "Instance" then error("Attempted to call require with invalid argument(s).", 3) end
	local st = stateOf(what)
	local have = loaded[st]
	if have then return have[1] end
	while loading[st] do if loading[st] == coroutine.running() then error(`Requested module was required recursively: {R.pathOf(st)}`, 3) end R.task.wait() end if loaded[st] then return loaded[st][1] end
	local path = R.pathOf(st)
	loading[st] = coroutine.running()
	table.insert(order, st)
	local result
	local mock = R.mocks[path] or R.mocks[st.name]
	if mock then
		result = mock(R.lab)
	elseif not st.path then
		R.note("missing", path)
		result = {}
	else
		local source = host.source(st.path)
		if string.find(st.path, "%.json$") then
			result = R.decode(source)
		elseif string.find(path, "%.Services%.") and string.find(st.name, "Client$") and not R.real[st.name] then
			result = standIn(st, source)
			R.note("stood in", path)
		else
			-- (only the innermost module says where it was: the ones that asked for it pass it on)
			local ok, value = xpcall(run, function(err)
				err = tostring(err)
				if string.find(err, "\n  in ", 1, true) then return err end
				local trace = string.gsub(debug.traceback(nil, 2), "design/design.luau[^\n]*\n", "")
				return err .. "\n  in " .. string.gsub(trace, "\n(.)", "\n  in %1")
			end, source, "=" .. st.path, what)
			if not ok then
				loading[st] = nil
				error(value, 0)
			end
			result = value
		end
	end
	-- (in its developer mode, React copies each component before it draws it, to run a broken one again for a debugger. Nobody
	-- watches that here, and a menu takes a third longer to open)
	local replays = "replayFailedUnitOfWorkWithInvokeGuardedCallback"
	if type(result) == "table" and st.name == "ReactFeatureFlags" and rawget(result, replays) then result[replays] = false end
	loading[st] = nil
	loaded[st] = { result }
	return result
end
R.require = requireFn
-- Modules that began to load and never finished, the innermost first: that one waits for something that isn't here
function R.unfinished(): string
	local out = {}
	for i = #order, 1, -1 do
		if loading[order[i]] then table.insert(out, order[i].path or R.pathOf(order[i])) end
	end
	return R.encode(out)
end
env.require, env.type, env.typeof = requireFrom(R.game), R.type, R.typeof
R.real = {}

-- ===== a design =====
local design: any = nil
local root: any = nil -- React's, when the design uses it
local screen: any = nil -- the ScreenGui everything is in
local update: any = nil -- what a design without React gave back to hear about a new state
local state: any = {}
local folder = "" -- the design's own, inside the Project
local React, Roblox, fibers
local lab = {}
R.lab = lab
function lab.log(name: string, ...) host.event("log", name, R.encode({ ... })) end
function lab.set(patch: any)
	for k, v in patch do state[k] = v end
	host.state(R.encode(state))
	R.redraw()
end
function lab.state() return state end
function lab.require(path: string)
	local at: any = R.game
	for part in string.gmatch(path, "[^.]+") do at = if at == R.game then R.service(part) else at:FindFirstChild(part) or error(`{path}: no {part}`, 0) end
	return requireFn(at)
end
lab.mocks, lab.real = R.mocks, R.real
function lab.locale(id: string) R.setLocale(id) end
-- Another file of this design, or a piece of the Project's design kit, that isn't in the game yet
local files = {}
local function file(path: string): any
	local have = files[path]
	if not have then
		have = { run(host.source(path), "=" .. path, R.game) }
		files[path] = have
	end
	return have[1]
end
function lab.file(name: string) return file(`{folder}/{name}.luau`) end
function lab.piece(name: string) return file(`.kubyx-studio/design-kit/pieces/{name}.luau`) end
-- The first module with one of these names, the ones closest to the top first
local function findModule(names: { [string]: boolean }): any
	local level = { stateOf(R.service("ReplicatedStorage")) }
	while #level > 0 do
		local below = {}
		for _, st in level do
			for _, c in st.children do
				if c.class == "ModuleScript" and names[string.lower(c.name)] then return c.self end
				table.insert(below, c)
			end
		end
		level = below
	end
	return nil
end

local Safe -- keeps the last good picture's error out of the way: says what broke
local seq = 0
function R.redraw(fresh: boolean?)
	if not design or not screen then return end
	if fresh then seq += 1 end
	if not root then
		if update and not fresh then return R.resume(update, table.clone(state)) end
		for _, c in screen:GetChildren() do c:Destroy() end
		update = nil
		R.task.spawn(function() update = design.mount(screen, table.clone(state), lab) end)
		return
	end
	root:render(React.createElement(Safe, { key = "design" .. seq, state = table.clone(state), nonce = seq }))
end
-- What a variant says counts more than what the design says. Its own controls, situations and actions come on top.
local function withVariant(base: any, own: any): any
	if type(own) == "function" then own = { render = own } end
	local all = table.clone(base)
	for k, v in own do
		if (k == "pages" or k == "controls" or k == "presets" or k == "actions") and base[k] then
			all[k] = table.clone(base[k])
			for _, each in v do table.insert(all[k], each) end
		else
			all[k] = v
		end
	end
	if own.mount and not own.render then all.render = nil end
	if own.render and not own.mount then all.mount = nil end
	if base.setup and own.setup then
		all.setup = function(...)
			base.setup(...)
			own.setup(...)
		end
	end
	return all
end
-- `json`: { folder, name, source, variant = { name, source }?, saved, size }
local function open(json: string)
	local ok, err = xpcall(function()
		local ask = R.decode(json)
		local name = ask.name
		folder = ask.folder
		local s = ask.size
		R.setTouch(s.touch == true)
		R.resize(s.w, s.h, s.inset)
		env.lab = lab
		if ask.standIns then
			-- (a plain script, or one that gives back a function: both are natural ways to write it)
			local given = run(ask.standIns, "=.kubyx-studio/design-kit/stand-ins.luau", R.game)
			if type(given) == "function" then given(lab) end
		end
		design = run(ask.source, "=" .. name, R.game)
		if type(design) ~= "table" then error(`{name}: it has to return a table`, 0) end
		if ask.variant then design = withVariant(design, run(ask.variant.source, "=" .. ask.variant.name, R.game)) end
		if not design.render and not design.mount then error(`{name}: it needs a \`render\` or a \`mount\` function`, 0) end
		for path, mock in design.mocks or {} do R.mocks[path] = mock end
		for _, each in design.real or {} do R.real[each] = true end
		if design.render then
			local react, renderer = findModule({ react = true }), findModule({ ["react-roblox"] = true, reactroblox = true })
			if not react or not renderer then error("This game has no React under ReplicatedStorage, so `render` can't work. Use `mount` and make the instances yourself.", 0) end
			React, Roblox = requireFn(react), requireFn(renderer)
		end
		local function seek(st: any): any
			if st.name == "ReactRobloxComponentTree" then return st end
			for _, c in st.children do
				local found = seek(c)
				if found then return found end
			end
			return nil
		end
		local tree = React and seek(stateOf(R.service("ReplicatedStorage")))
		fibers = if tree then requireFn(tree.self) else nil
		state = {}
		local controls = {}
		for i, c in design.controls or {} do
			state[c.id] = c.default
			controls[i] = c
		end
		-- (which page is open is part of the state, but it isn't a control: the app has its own place for it)
		local pages = design.pages or {}
		local isPage = {}
		for _, page in pages do isPage[page.id] = true end
		if pages[1] then state.page = pages[1].id end
		for k, v in ask.saved or {} do if state[k] ~= nil and (k ~= "page" or not pages[1] or isPage[v]) then state[k] = v end end
		if design.setup then design.setup(lab, state) end
		local render = design.render
		if React then
			Safe = React.Component:extend("Design")
			function Safe:init() self.state = { failed = nil } end
			function Safe.getDerivedStateFromError(e) return { failed = if type(e) == "table" then e.message or "error" else tostring(e) } end
			function Safe:componentDidCatch(e) host.error(if type(e) == "table" then tostring(e.message) .. "\n" .. tostring(e.stack) else tostring(e)) end
			function Safe:render()
				if self.state.failed then return nil end
				return React.createElement(React.Fragment, nil, render(self.props.state, lab))
			end
		end
		local gui = T.Instance.new("ScreenGui")
		gui.Name = design.gui or "App"
		gui.ResetOnSpawn = false
		gui.ZIndexBehavior = T.Enum.ZIndexBehavior.Sibling
		if design.ignoreInset then gui.IgnoreGuiInset = true end
		gui.Parent = R.playerGui
		screen = gui
		root = if React then Roblox.createRoot(gui) else nil
		local actions = {}
		for i, a in design.actions or {} do actions[i] = { name = a.name, page = a.page } end
		host.design(R.encode({ title = design.title or name, pages = pages, controls = controls, presets = design.presets or {}, actions = actions, parts = design.parts or {}, state = state, backdrop = design.backdrop }))
		R.redraw(true)
	end, function(e) return if string.find(tostring(e), "\n  in ", 1, true) then e else tostring(e) .. "\n" .. debug.traceback(nil, 2) end)
	if not ok then host.error(err) end
end
function R.open(...) R.task.spawn(open, ...) end
function R.setState(json: string, fresh: boolean)
	local patch = R.decode(json)
	for k, v in patch do state[k] = v end
	R.redraw(fresh)
end
function R.action(name: string)
	for _, a in design.actions or {} do
		if a.name == name then R.resume(function() a.run(table.clone(state), lab) end) end
	end
end

-- ===== one frame =====
local function frame(dt: number, inputs: string): string
	R.now += dt
	if inputs ~= "" then
		local list = R.decode(inputs)
		for _, t in list do if t.k == "loaded" then R.preloaded(t.t) end end
		R.input(list)
	end
	if dt > 0 then
		local run = R.run
		R.runBinds(dt)
		R.fire(run.PreRender, dt)
		R.fire(run.RenderStepped, dt)
		R.runTimers()
		R.fire(run.PreAnimation, dt)
		R.fire(run.Stepped, R.now, dt)
		R.fire(run.PreSimulation, dt)
		R.fire(run.PostSimulation, dt)
		R.fire(run.Heartbeat, dt)
	end
	R.runDeferred()
	R.tell()
	R.rehover()
	return R.flush()
end

function R.frame(dt: number, inputs: string): string
	-- (whatever breaks in one frame is said, and the next one goes on)
	local ok, out = xpcall(frame, function(e) return tostring(e) .. "\n" .. debug.traceback(nil, 2) end, dt, inputs)
	if ok then return out end
	host.error(out)
	return ""
end

-- ===== what is what: React's own tree of components =====
local function nameOf(kind: any): string?
	if type(kind) == "function" then
		local n = debug.info(kind, "n")
		return if n and n ~= "" then n else nil
	elseif type(kind) == "table" then
		local ok, n = pcall(function() return kind.__componentName or kind.displayName or kind.type and nameOf(kind.type) or kind.render and nameOf(kind.render) end)
		return if ok then n else nil
	end
	return nil
end
local function whereOf(kind: any): (string?, number?)
	if type(kind) == "table" then kind = rawget(kind, "type") or rawget(kind, "render") end
	if type(kind) == "function" then return debug.info(kind, "s"), debug.info(kind, "l") end
	return nil
end
local function fiberOf(st: any): any
	if not fibers then return nil end
	local ok, f = pcall(fibers.getClosestInstanceFromNode, st.self)
	return if ok then f else nil
end
local function live(id: number): any
	local found
	R.walk(stateOf(R.playerGui), function(st) if st.id == id then found = st end end)
	return found
end
-- What an element is, for the inspector and for a comment
function R.inspect(id: number): string
	local st = live(id)
	if not st then return "null" end
	local chain = {}
	local f = fiberOf(st)
	local source = f and f._debugSource
	local up = f and f.return_
	while up do
		local n = nameOf(up.type)
		if n and n ~= "Design" and type(up.type) ~= "string" then
			local file, line = whereOf(up.type)
			local used = up._debugSource
			table.insert(chain, { name = n, file = file, line = line, usedIn = used and used.fileName, usedAt = used and used.lineNumber })
		end
		up = up.return_
	end
	local x, y, r = R.absolute(st)
	local props = {}
	for k, v in st.props do
		if R.type(v) ~= "function" and k ~= "GuiState" then props[k] = tostring(v) end
	end
	local parts = {}
	for _, c in st.children do
		if c.info.isa.UIBase then
			local own = {}
			for k, v in c.props do own[k] = tostring(v) end
			parts[c.class] = own
		end
	end
	return R.encode({ id = st.id, name = st.name, class = st.class, path = R.pathOf(st), x = x, y = y, w = st.w, h = st.h, r = r, chain = chain, file = source and source.fileName, line = source and source.lineNumber, props = props, parts = parts })
end
-- The components on screen: { name, file, line, ids of what it draws, kids }
function R.components(): string
	local function visit(f: any, into: any, ids: any)
		while f do
			local kind = f.type
			if type(kind) == "string" then
				if R.typeof(f.stateNode) == "Instance" then
					local st = stateOf(f.stateNode)
					if st.gui then table.insert(ids, st.id) end
				end
				visit(f.child, into, if type(kind) == "string" and stateOf(f.stateNode).gui then {} else ids)
			else
				local n = nameOf(kind)
				if n and n ~= "Design" then
					local file, line = whereOf(kind)
					local entry = { name = n, file = file, line = line, key = f.key, ids = {}, kids = {} }
					visit(f.child, entry.kids, entry.ids)
					for _, id in entry.ids do table.insert(ids, id) end
					if #entry.ids > 0 or #entry.kids > 0 then table.insert(into, entry) end
				else
					visit(f.child, into, ids)
				end
			end
			f = f.sibling
		end
	end
	local gui = stateOf(R.playerGui).children[1]
	local top = gui and gui.children[1]
	local out = {}
	if not fibers then
		-- (without React, an instance's name says what it is)
		local function plain(st: any, into: any)
			for _, c in st.children do
				if c.gui then
					local entry = { name = c.name, ids = { c.id }, kids = {} }
					plain(c, entry.kids)
					table.insert(into, entry)
				end
			end
		end
		if gui then plain(gui, out) end
		return R.encode(out)
	end
	local f = top and fiberOf(top)
	while f and f.return_ do f = f.return_ end
	-- (React keeps two copies of its tree: the root knows which one is on screen)
	if f and f.stateNode and f.stateNode.current then f = f.stateNode.current end
	if f then visit(f.child, out, {}) end
	return R.encode(out)
end
function R.pick(x: number, y: number): string
	local list = R.at(x, y)
	local ids = {}
	for i = #list, 1, -1 do
		local st = list[i]
		-- (only what's seen: an empty frame isn't what anyone points at)
		local seen = get(st, "BackgroundTransparency") < 1 or st.info.props.ImageRectSize and get(st, "Image") ~= "" and get(st, "ImageTransparency") < 1 or st.info.props.TextSize and get(st, "Text") ~= ""
		if seen then table.insert(ids, st.id) end
	end
	return R.encode(ids)
end
function R.dump(): string
	local out = {}
	local function path(st) local s, p = st.name, st.parent while p and p.name ~= (design.gui or "App") do s = p.name .. "." .. s p = p.parent end return s end
	R.walk(stateOf(R.playerGui), function(st) if st.gui then local x, y = R.absolute(st) local tb = st.class == "TextLabel" and st.self.TextBounds table.insert(out, string.format("%s\t%.3f\t%.3f\t%.3f\t%.3f\t%s\t%s", path(st), x, y, st.w, st.h, tb and string.format("%.3f", tb.X) or "", tb and get(st, "Text") or "")) end end)
	return table.concat(out, "\n")
end
function R.count(): number
	local n = 0
	R.walk(stateOf(R.playerGui), function() n += 1 end)
	return n
end
return R
