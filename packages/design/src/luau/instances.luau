-- Signals, the task scheduler, instances and services. What an instance has comes from Roblox's own API dump, so a
-- name or a value Roblox would refuse is refused here too. What's known but not simulated is noted (R.note), not faked.
local R = ...
local T = R.types
local typeof = R.typeof
local Vector2, Vector3, UDim, UDim2, Color3, Enum = T.Vector2, T.Vector3, T.UDim, T.UDim2, T.Color3, T.Enum

-- ===== time =====
R.now = 1000 -- (the lab's clock: it can be slowed, stopped and stepped)
local noted = {}
function R.note(kind: string, text: string)
	if not noted[text] then
		noted[text] = true
		R.host.note(kind, text)
	end
end
local function report(err: any)
	R.host.error(tostring(err))
end
R.report = report

-- ===== threads =====
local idle: thread? = nil
local function runner(fn, ...)
	local mine = idle
	idle = nil
	fn(...)
	idle = mine
end
local function loop()
	while true do runner(coroutine.yield()) end
end
local function traced(co: thread, ok: boolean, err: any)
	if not ok then report(tostring(err) .. "\n" .. debug.traceback(co)) end
end
local function spawnFn(fn: any, ...)
	if not idle then
		idle = coroutine.create(loop)
		coroutine.resume(idle :: thread)
	end
	local co = idle :: thread
	traced(co, coroutine.resume(co, fn, ...))
	return co
end
local cancelled = setmetatable({}, { __mode = "k" }) :: any
local function resume(what: any, ...)
	if type(what) == "function" then return spawnFn(what, ...) end
	if cancelled[what] or coroutine.status(what) ~= "suspended" then return what end
	traced(what, coroutine.resume(what, ...))
	return what
end
R.resume = resume

local deferred, timers = {}, {}
local task = {}
function task.spawn(what, ...)
	if type(what) == "function" then
		-- (its own thread, so it can be cancelled)
		local co = coroutine.create(what)
		traced(co, coroutine.resume(co, ...))
		return co
	end
	return resume(what, ...)
end
function task.defer(what, ...)
	local co = if type(what) == "function" then coroutine.create(what) else what
	table.insert(deferred, { co, table.pack(...) })
	return co
end
function task.delay(seconds, what, ...)
	local co = if type(what) == "function" then coroutine.create(what) else what
	table.insert(timers, { at = R.now + math.max(seconds or 0, 0), co = co, args = table.pack(...) })
	return co
end
function task.wait(seconds)
	local from = R.now
	table.insert(timers, { at = from + math.max(seconds or 0, 0), co = coroutine.running(), args = table.pack() , from = from })
	return coroutine.yield()
end
function task.cancel(co)
	cancelled[co] = true
	if coroutine.status(co) == "suspended" then pcall(coroutine.close, co) end
end
function task.synchronize() end
function task.desynchronize() end
R.task = task
function R.runDeferred()
	for _ = 1, 50 do
		if #deferred == 0 then return end
		local now = deferred
		deferred = {}
		for _, d in now do resume(d[1], table.unpack(d[2], 1, d[2].n)) end
	end
end
function R.runTimers()
	local due, later = {}, {}
	for _, t in timers do table.insert(if t.at <= R.now + 1e-9 then due else later, t) end
	timers = later
	table.sort(due, function(a, b) return a.at < b.at end)
	for _, t in due do
		if t.from then resume(t.co, R.now - t.from) else resume(t.co, table.unpack(t.args, 1, t.args.n)) end
	end
end

-- ===== signals =====
local Signal, Connection = {}, {}
Signal.__rtype, Connection.__rtype = "RBXScriptSignal", "RBXScriptConnection"
Signal.__index, Connection.__index = Signal, Connection
function Connection.Disconnect(self)
	if self.Connected then
		self.Connected = false
		local list = self.signal.list
		local at = table.find(list, self)
		if at then
			list = table.clone(list)
			table.remove(list, at)
			self.signal.list = list
			if self.signal.watch then self.signal.watch(#list) end
		end
	end
end
Connection.disconnect = Connection.Disconnect
local function newSignal(watch: any?): any
	return setmetatable({ list = {}, watch = watch }, Signal)
end
R.newSignal = newSignal
function Signal.Connect(self, fn)
	local c = setmetatable({ Connected = true, fn = fn, signal = self }, Connection)
	local list = table.clone(self.list)
	table.insert(list, c)
	self.list = list
	if self.watch then self.watch(#list) end
	return c
end
Signal.connect = Signal.Connect
Signal.ConnectParallel = Signal.Connect
function Signal.Once(self, fn)
	local c
	c = self:Connect(function(...)
		c:Disconnect()
		fn(...)
	end)
	return c
end
function Signal.Wait(self)
	local co = coroutine.running()
	self:Once(function(...) resume(co, ...) end)
	return coroutine.yield()
end
Signal.wait = Signal.Wait
local function fire(signal: any, ...)
	for _, c in signal.list do
		if c.Connected then spawnFn(c.fn, ...) end
	end
end
R.fire = fire
function Signal.Fire(self, ...) fire(self, ...) end

-- ===== classes =====
local infos = {}
-- (the dump has no defaults for the abstract classes: these are what Instance.new gives)
local GUI = {
	Active = false, AnchorPoint = Vector2.zero, BackgroundColor3 = Color3.fromRGB(163, 162, 165), BackgroundTransparency = 0,
	BorderColor3 = Color3.fromRGB(27, 42, 53), BorderSizePixel = 1, ClipsDescendants = false, Interactable = true, LayoutOrder = 0,
	Position = UDim2.new(), Size = UDim2.new(), Rotation = 0, Selectable = false, Visible = true, ZIndex = 1,
}
local OWN = {
	TextLabel = { Text = "Label", TextColor3 = Color3.fromRGB(27, 42, 53) }, TextButton = { Text = "Button", Active = true, Selectable = true, AutoButtonColor = true },
	ImageButton = { Active = true, Selectable = true, AutoButtonColor = true }, TextBox = { Active = true, Selectable = true },
	ScrollingFrame = { ClipsDescendants = true }, CanvasGroup = { ClipsDescendants = true },
	Camera = { ViewportSize = Vector2.new(1920, 1080), FieldOfView = 70 }, ScreenGui = { Enabled = true, ResetOnSpawn = true, DisplayOrder = 0, IgnoreGuiInset = false, ZIndexBehavior = Enum.ZIndexBehavior.Sibling },
} :: any
local function infoOf(name: string): any
	local info = infos[name]
	if info then return info end
	local raw = R.api.classes[name]
	if not raw then return nil end
	local base = if raw.super ~= "<<<ROOT>>>" then infoOf(raw.super) else nil
	info = { name = name, isa = {}, props = {}, methods = {}, events = {}, defaults = {}, service = raw.service, fixed = raw.fixed }
	if base then
		for _, k in { "isa", "props", "methods", "events" } do
			for a, b in base[k] do info[k][a] = b end
		end
	end
	info.isa[name] = true
	for _, k in { "props", "methods", "events" } do
		for a, b in raw[k] do info[k][a] = b end
	end
	infos[name] = info
	return info
end
R.infoOf = infoOf
local function defaultOf(info: any, key: string): any
	local d = info.defaults[key]
	if d == nil then
		local own = OWN[info.name]
		local real = R.api.defaults[info.name]
		if key == "FontFace" then d = T.Font.new("rbxasset://fonts/families/LegacyArial.json")
		elseif real and real[key] ~= nil and info.props[key] then d = R.parse(info.props[key][1], real[key], true)
		elseif own and own[key] ~= nil then d = own[key]
		elseif info.isa.GuiObject and GUI[key] ~= nil then d = GUI[key]
		else
			local p = info.props[key]
			d = R.parse(p[1], p[2])
			if key == "FontFace" then d = T.Font.new("rbxasset://fonts/families/LegacyArial.json") end
		end
		info.defaults[key] = if d == nil then R else d
		return d
	end
	return if d == R then nil else d
end

local NUMBERS = { float = true, int = true, double = true, int64 = true }
local function coerce(kind: string, v: any, where: string): any
	if v == nil then
		if NUMBERS[kind] or kind == "bool" or string.sub(kind, 1, 5) == "Enum." then error(`invalid argument #3 to {where} ({kind} expected, got nil)`, 0) end
		return nil
	end
	local t = typeof(v)
	if NUMBERS[kind] then
		if t == "string" and tonumber(v) then v = tonumber(v) elseif t ~= "number" then error(`Unable to assign property {where}. number expected, got {t}`, 0) end
		return if kind == "int" then (if v >= 0 then math.floor(v) else math.ceil(v)) else v
	elseif kind == "string" or kind == "ContentId" or kind == "Content" then
		if t == "number" then return tostring(v) elseif t ~= "string" and kind == "string" then error(`Unable to assign property {where}. string expected, got {t}`, 0) end
		return v
	elseif kind == "bool" then
		if t ~= "boolean" then error(`Unable to assign property {where}. bool expected, got {t}`, 0) end
	elseif string.sub(kind, 1, 5) == "Enum." then
		local e = Enum[string.sub(kind, 6)]
		if t == "EnumItem" then
			if v.EnumType ~= e then error(`Unable to assign property {where}. {kind} expected, got {tostring(v)}`, 0) end
			return v
		end
		local item = if t == "string" then e:FromName(v) else e:FromValue(v)
		if not item then error(`Unable to assign property {where}. {kind} expected, got {tostring(v)}`, 0) end
		return item
	elseif T[kind] and type(T[kind]) == "table" and t ~= kind and kind ~= "Font" then
		error(`Unable to assign property {where}. {kind} expected, got {t}`, 0)
	end
	return v
end

-- ===== instances =====
local Methods = {}
local ids = 0
local wrap: (st: any) -> any
local MT: any
local function make(className: string): any
	local info = infoOf(className)
	ids += 1
	local st: any = { class = className, info = info, props = {}, children = {}, name = className, id = ids, gui = info.isa.GuiObject or false }
	local self = setmetatable({ st }, MT)
	st.self = self
	return self, st
end
R.make = make
local function stateOf(inst: any): any return rawget(inst, 1) end
R.stateOf = stateOf

local function eventOf(st: any, key: string): any
	st.events = st.events or {}
	local s = st.events[key]
	if not s then
		s = newSignal(function(n)
			if R.onListen then R.onListen(st, key, n) end
		end)
		st.events[key] = s
	end
	return s
end
R.eventOf = eventOf
local function changed(st: any, key: string)
	local events = st.events
	if events then
		local one = events["\0" .. key]
		if one and #one.list > 0 then fire(one) end
		local any = events.Changed
		if any and #any.list > 0 then fire(any, key) end
	end
end
R.changed = changed

-- (counts up with each arrival, so of two siblings the later one has the higher number)
local arrivals = 0
local function setParent(st: any, parent: any?)
	local old = st.parent
	local new = if parent then stateOf(parent) else nil
	if old == new then return end
	if new then
		local a = new
		while a do
			if a == st then error(`Attempt to set parent of {st.name} to itself or its descendant`, 0) end
			a = a.parent
		end
	end
	if old then
		local at = table.find(old.children, st)
		if at then table.remove(old.children, at) end
		if R.onDetach then R.onDetach(st, old) end
		if old.events and old.events.ChildRemoved then fire(old.events.ChildRemoved, st.self) end
		local up = old
		while up do
			if up.events and up.events.DescendantRemoving then fire(up.events.DescendantRemoving, st.self) end
			up = up.parent
		end
	end
	st.parent = new
	if new then
		table.insert(new.children, st)
		arrivals += 1
		st.arrival = arrivals
		if R.onAttach then R.onAttach(st, new) end
		if new.events and new.events.ChildAdded then fire(new.events.ChildAdded, st.self) end
		local up = new
		while up do
			if up.events and up.events.DescendantAdded then fire(up.events.DescendantAdded, st.self) end
			up = up.parent
		end
	end
	changed(st, "Parent")
	if st.events and st.events.AncestryChanged then fire(st.events.AncestryChanged, st.self, parent) end
end

local function findChild(st: any, name: string): any
	for _, c in st.children do if c.name == name then return c.self end end
	return nil
end
local function pathOf(st: any): string
	local out = st.name
	local p = st.parent
	while p and p.class ~= "DataModel" do out = p.name .. "." .. out; p = p.parent end
	return out
end
R.pathOf = pathOf

local GETTERS: any = {} -- worked out when read (AbsoluteSize...): filled in by layout.luau
R.getters = GETTERS

MT = {
	__rtype = "Instance",
	__tostring = function(self) return stateOf(self).name end,
	__index = function(self, key)
		local st = rawget(self, 1)
		if key == nil then error("nil index", 2) end
		if type(key) ~= "string" then return nil end
		local v = st.props[key]
		if v ~= nil then return v end
		if key == "Name" then return st.name elseif key == "Parent" then return if st.parent then st.parent.self else nil elseif key == "ClassName" then return st.class end
		local get = GETTERS[key]
		if get then
			local r, handled = get(st)
			if handled then return r end
		end
		local own = st.own
		if own and own[key] ~= nil then return own[key] end
		local m = Methods[key]
		if m and (st.info.methods[key] or m.always) then return m.fn end
		local info = st.info
		local p = info.props[key]
		if p then return defaultOf(info, key) end
		if info.events[key] then return eventOf(st, key) end
		local child = findChild(st, key)
		if child then return child end
		if type(info.methods[key]) == "string" then
			return function() error(`The current thread cannot call '{key}' (lacking capability {info.methods[key]})`, 2) end
		end
		if info.methods[key] then
			return function()
				R.note("skipped", `{st.class}:{key}()`)
				return nil
			end
		end
		error(`{key} is not a valid member of {st.class} "{pathOf(st)}"`, 2)
	end,
	__newindex = function(self, key, v)
		local st = rawget(self, 1)
		if key == "Parent" then
			if st.dead and v ~= nil then error(`The Parent property of {st.name} is locked`, 2) end
			return setParent(st, v)
		elseif key == "Name" then
			if st.name ~= v then
				st.name = tostring(v)
				changed(st, "Name")
				if st.gui and R.onProp then R.onProp(st, "Name") end
			end
			return
		end
		local p = st.info.props[key]
		if not p then
			if st.own then st.own[key] = v; return end
			error(`{tostring(key)} is not a valid member of {st.class} "{pathOf(st)}"`, 2)
		end
		if p[3] and not st.own then error(`Unable to assign property {key}. Property is read only`, 2) end
		if type(v) ~= "function" then
			local ok, value = pcall(coerce, p[1], v, key)
			if not ok then error(value, 2) end
			v = value
		end
		local old = st.props[key]
		if old == nil then old = defaultOf(st.info, key) end
		if old == v and (v ~= nil or st.props[key] == nil) then
			if st.props[key] == nil then st.props[key] = v end
			return
		end
		st.props[key] = v
		if R.onProp then R.onProp(st, key, v) end
		changed(st, key)
		-- (a part's place is one thing with two names)
		if st.info.isa.BasePart and v ~= nil then
			if key == "CFrame" and st.props.Position ~= v.Position then
				st.props.Position = v.Position
				changed(st, "Position")
			elseif key == "Position" then
				local before = st.props.CFrame or T.CFrame.identity
				if before.Position ~= v then
					st.props.CFrame = T.CFrame.new(v) * before.Rotation
					changed(st, "CFrame")
				end
			end
		end
	end,
}
function R.get(st: any, key: string): any
	local v = st.props[key]
	if v ~= nil then return v end
	return defaultOf(st.info, key)
end

-- (`always`: also where the dump has it on a class this one isn't)
local function method(name: string, fn: any, always: boolean?) Methods[name] = { fn = fn, always = always } end
R.method = method
method("IsA", function(self, name) return stateOf(self).info.isa[name] == true end)
method("GetChildren", function(self)
	local out = {}
	for i, c in stateOf(self).children do out[i] = c.self end
	return out
end)
local function walk(st: any, fn: (any) -> ())
	for _, c in st.children do
		fn(c)
		walk(c, fn)
	end
end
R.walk = walk
method("GetDescendants", function(self)
	local out = {}
	walk(stateOf(self), function(c) table.insert(out, c.self) end)
	return out
end)
method("FindFirstChild", function(self, name, deep)
	local st = stateOf(self)
	local direct = findChild(st, name)
	if direct or not deep then return direct end
	local found
	walk(st, function(c) if not found and c.name == name then found = c.self end end)
	return found
end)
method("FindFirstChildOfClass", function(self, class)
	for _, c in stateOf(self).children do if c.class == class then return c.self end end
	return nil
end)
method("FindFirstChildWhichIsA", function(self, class, deep)
	local st, found = stateOf(self), nil
	for _, c in st.children do if c.info.isa[class] then return c.self end end
	if deep then walk(st, function(c) if not found and c.info.isa[class] then found = c.self end end) end
	return found
end)
local function ancestor(test)
	return function(self, what)
		local p = stateOf(self).parent
		while p do
			if test(p, what) then return p.self end
			p = p.parent
		end
		return nil
	end
end
method("FindFirstAncestor", ancestor(function(p, n) return p.name == n end))
method("FindFirstAncestorOfClass", ancestor(function(p, n) return p.class == n end))
method("FindFirstAncestorWhichIsA", ancestor(function(p, n) return p.info.isa[n] end))
method("FindFirstDescendant", function(self, name) return self:FindFirstChild(name, true) end)
method("IsDescendantOf", function(self, other)
	local p, o = stateOf(self).parent, if other then stateOf(other) else nil
	while p do
		if p == o then return true end
		p = p.parent
	end
	return other == nil and stateOf(self).parent == nil
end)
method("IsAncestorOf", function(self, other) return other:IsDescendantOf(self) end)
method("GetFullName", function(self) return pathOf(stateOf(self)) end)
method("WaitForChild", function(self, name, timeout)
	local st = stateOf(self)
	local child = findChild(st, name)
	if child then return child end
	-- (the server or the map would make it: nothing here will, so what waits gets a stand-in at once)
	if timeout then return nil end
	R.note("missing", `{pathOf(st)}.{name}`)
	local ghost, gst = make(if string.find(name, "Function$") then "RemoteFunction" elseif st.class == "Folder" or string.find(name, "Event$") then "RemoteEvent" else "Folder")
	gst.name = name
	gst.own = {}
	ghost.Parent = self
	return ghost
end)
method("Destroy", function(self)
	local st = stateOf(self)
	if st.dead then return end
	if st.events and st.events.Destroying then fire(st.events.Destroying) end
	setParent(st, nil)
	st.dead = true
	for _, c in table.clone(st.children) do c.self:Destroy() end
	if st.tags then for tag in st.tags do self:RemoveTag(tag) end end
	if st.events then
		for _, s in st.events do
			for _, c in s.list do c.Connected = false end
			s.list = {}
			if s.watch then s.watch(0) end
		end
	end
end)
method("Remove", function(self) setParent(stateOf(self), nil) end)
method("ClearAllChildren", function(self) for _, c in table.clone(stateOf(self).children) do c.self:Destroy() end end)
method("Clone", function(self)
	local function copy(st: any): any
		local new, nst = make(st.class)
		nst.name = st.name
		for k, v in st.props do new[k] = v end
		nst.attrs = if st.attrs then table.clone(st.attrs) else nil
		if st.tags then for tag in st.tags do new:AddTag(tag) end end
		for _, c in st.children do copy(c).Parent = new end
		return new
	end
	return copy(stateOf(self))
end)
method("GetPropertyChangedSignal", function(self, key)
	local st = stateOf(self)
	if not st.info.props[key] and not st.own then error(`{key} is not a valid property name.`, 2) end
	return eventOf(st, "\0" .. key)
end)
method("GetAttribute", function(self, key) local a = stateOf(self).attrs; return if a then a[key] else nil end)
method("GetAttributes", function(self) return table.clone(stateOf(self).attrs or {}) end)
method("SetAttribute", function(self, key, v)
	local st = stateOf(self)
	st.attrs = st.attrs or {}
	if st.attrs[key] ~= v then
		st.attrs[key] = v
		if st.events then
			if st.events["\1" .. key] then fire(st.events["\1" .. key]) end
			if st.events.AttributeChanged then fire(st.events.AttributeChanged, key) end
		end
	end
end)
method("GetAttributeChangedSignal", function(self, key) return eventOf(stateOf(self), "\1" .. key) end)
local tagged, tagAdded, tagRemoved = {}, {}, {}
method("AddTag", function(self, tag)
	local st = stateOf(self)
	st.tags = st.tags or {}
	if not st.tags[tag] then
		st.tags[tag] = true
		tagged[tag] = tagged[tag] or {}
		tagged[tag][self] = true
		if tagAdded[tag] then fire(tagAdded[tag], self) end
	end
end)
method("RemoveTag", function(self, tag)
	local st = stateOf(self)
	if st.tags and st.tags[tag] then
		st.tags[tag] = nil
		tagged[tag][self] = nil
		if tagRemoved[tag] then fire(tagRemoved[tag], self) end
	end
end)
method("HasTag", function(self, tag) local t = stateOf(self).tags; return t ~= nil and t[tag] == true end)
method("GetTags", function(self)
	local out = {}
	for t in stateOf(self).tags or {} do table.insert(out, t) end
	return out
end)
method("IsLoaded", function() return true end)
method("GetDebugId", function(self) return tostring(stateOf(self).id) end)

local Instance = {}
function Instance.new(class: string, parent: any?)
	local info = infoOf(class)
	if not info or info.fixed or info.service then error(`Unable to create an Instance of type "{tostring(class)}"`, 2) end
	local self = make(class)
	if parent then self.Parent = parent end
	return self
end
Instance.fromExisting = function(i) return i:Clone() end
T.Instance = Instance

-- ===== services =====
local game, gst = make("DataModel")
gst.name = "Game"
R.game = game
local services = {}
local function service(name: string): any
	local s = services[name]
	if not s then
		if not infoOf(name) then error(`'{name}' is not a valid Service name`, 3) end
		s = make(name)
		services[name] = s
		s.Parent = game
	end
	return s
end
R.service = service
method("GetService", function(_, name) return service(name) end, true)
method("FindService", function(_, name) return service(name) end, true)
method("BindToClose", function() end, true)
gst.own = { PlaceId = 0, GameId = 0, JobId = "lab", CreatorId = 0, PrivateServerId = "", PrivateServerOwnerId = 0 }

local function own(name: string, members: any): any
	local s = service(name)
	stateOf(s).own = members
	return s
end
-- A named method for one service only (its own table wins over the general ones)
local workspace = service("Workspace")
stateOf(workspace).name = "Workspace"
local camera = make("Camera")
stateOf(camera).own = {}
camera.Parent = workspace
stateOf(workspace).own = { CurrentCamera = camera, GetServerTimeNow = function() return R.now + 1766600000 end, Gravity = 196.2, DistributedGameTime = 0, Terrain = make("Terrain") }
R.camera, R.workspace = camera, workspace
gst.own.Workspace = workspace
gst.own.workspace = workspace

local Run = {}
for _, n in { "PreRender", "PreAnimation", "PreSimulation", "PostSimulation", "Heartbeat", "RenderStepped", "Stepped" } do Run[n] = newSignal() end
local binds = {}
own("RunService", {
	PreRender = Run.PreRender, PreAnimation = Run.PreAnimation, PreSimulation = Run.PreSimulation, PostSimulation = Run.PostSimulation,
	Heartbeat = Run.Heartbeat, RenderStepped = Run.RenderStepped, Stepped = Run.Stepped,
	IsStudio = function() return true end, IsClient = function() return true end, IsServer = function() return false end,
	IsRunning = function() return true end, IsRunMode = function() return false end, IsEdit = function() return false end,
	BindToRenderStep = function(_, name, order, fn) table.insert(binds, { name = name, order = if typeof(order) == "EnumItem" then order.Value else order, fn = fn }); table.sort(binds, function(a, b) return a.order < b.order end) end,
	UnbindFromRenderStep = function(_, name) for i = #binds, 1, -1 do if binds[i].name == name then table.remove(binds, i) end end end,
})
R.run = Run
function R.runBinds(dt: number) for _, b in table.clone(binds) do spawnFn(b.fn, dt) end end

own("GuiService", {
	GetGuiInset = function() return Vector2.new(0, R.view.inset), Vector2.zero end, TopbarInset = T.Rect.new(0, 0, 0, 0), IsTenFootInterface = function() return false end,
	ReducedMotionEnabled = false, PreferredTransparency = 1, MenuIsOpen = false, SelectedObject = nil, AutoSelectGuiEnabled = true, GuiNavigationEnabled = true,
	PreferredTextSize = Enum.PreferredTextSize.Medium, Select = function() end,
})
own("TextService", {
	GetTextSize = function(_, text, size, fontItem, frame)
		local b = R.measure(text, T.Font.fromEnum(fontItem), size, if frame.X > 0 then frame.X else nil, false, 1)
		return Vector2.new(math.ceil(b.X), math.ceil(b.Y))
	end,
	GetTextBoundsAsync = function(_, params)
		return R.measure(params.Text, params.Font, params.Size, if params.Width > 0 then params.Width else nil, params.RichText, 1)
	end,
})
T.Instance = Instance
own("HttpService", {
	JSONEncode = function(_, v) return R.encode(v) end, JSONDecode = function(_, s) return R.decode(s) end,
	GenerateGUID = function(_, braces) ids += 1; local s = string.format("%08x-0000-4000-8000-%012x", ids, ids); return if braces == false then s else `\{{s}}` end,
	UrlEncode = function(_, s) return s end, HttpEnabled = false,
})
own("CollectionService", {
	AddTag = function(_, i, t) i:AddTag(t) end, RemoveTag = function(_, i, t) i:RemoveTag(t) end, HasTag = function(_, i, t) return i:HasTag(t) end, GetTags = function(_, i) return i:GetTags() end,
	GetTagged = function(_, t) local out = {}; for i in tagged[t] or {} do table.insert(out, i) end; return out end,
	GetInstanceAddedSignal = function(_, t) tagAdded[t] = tagAdded[t] or newSignal(); return tagAdded[t] end,
	GetInstanceRemovedSignal = function(_, t) tagRemoved[t] = tagRemoved[t] or newSignal(); return tagRemoved[t] end,
})
local waiting = {}
local token = 0
own("ContentProvider", {
	RequestQueueSize = 0,
	PreloadAsync = function(_, list, each)
		local pics = {}
		for _, i in list do
			local id = if type(i) == "string" then i elseif typeof(i) == "Instance" and i:IsA("ImageLabel") then i.Image else ""
			if id ~= "" then table.insert(pics, id) end
		end
		token += 1
		waiting[token] = coroutine.running()
		R.host.preload(token, R.encode(pics))
		coroutine.yield()
		if each then for _, p in pics do each(p, Enum.AssetFetchStatus.Success) end end
	end,
	GetAssetFetchStatus = function() return Enum.AssetFetchStatus.Success end,
})
function R.preloaded(t: number)
	local co = waiting[t]
	waiting[t] = nil
	if co then resume(co) end
end

-- Tweens
own("TweenService", {
	GetValue = function(_, k, style, dir) return R.ease(k, style.Name, dir.Name) end,
	Create = function(_, inst, info, goal)
		local tween, st = make("Tween")
		local done = newSignal()
		local conn, from
		local function stop(state)
			if conn then conn:Disconnect(); conn = nil end
			st.own.PlaybackState = state
			fire(done, state)
		end
		st.own = {
			Instance = inst, TweenInfo = info, Completed = done, PlaybackState = Enum.PlaybackState.Begin,
			Cancel = function() if conn then stop(Enum.PlaybackState.Cancelled) end end,
			Pause = function() if conn then conn:Disconnect(); conn = nil end; st.own.PlaybackState = Enum.PlaybackState.Paused end,
			Play = function()
				if conn then conn:Disconnect() end
				from = {}
				for k in goal do from[k] = inst[k] end
				local start = R.now + info.DelayTime
				st.own.PlaybackState = Enum.PlaybackState.Playing
				local rounds = if info.RepeatCount < 0 then math.huge else info.RepeatCount + 1
				conn = Run.PreSimulation:Connect(function()
					local t = R.now - start
					if t < 0 then return end
					local one = math.max(info.Time, 1e-6) * (if info.Reverses then 2 else 1)
					local over = t >= one * rounds
					local k = (if over then one else t % one) / math.max(info.Time, 1e-6)
					if info.Reverses and k > 1 then k = 2 - k end
					k = R.ease(math.clamp(k, 0, 1), info.EasingStyle.Name, info.EasingDirection.Name)
					for key, to in goal do inst[key] = R.lerp(from[key], to, k) end
					if over then stop(Enum.PlaybackState.Completed) end
				end)
			end,
		}
		return tween
	end,
})

-- The player
local Players = service("Players")
local player, pst = make("Player")
pst.name = "Player"
player.Parent = Players
local gui = make("PlayerGui")
gui.Parent = player
make("PlayerScripts").Parent = player
make("Backpack").Parent = player
pst.own = {
	UserId = 1, DisplayName = "Player", LocaleId = "en-us", AccountAge = 400, Character = nil, MembershipType = Enum.MembershipType.None, Team = nil,
	PlayerGui = gui, GetMouse = function() local m, s = make("Mouse"); s.own = { X = 0, Y = 0, Icon = "" }; return m end, IsFriendsWith = function() return false end,
	GetNetworkPing = function() return 0.05 end, HasAppearanceLoaded = function() return true end, IsInGroup = function() return false end, GetRankInGroup = function() return 0 end,
}
stateOf(Players).own = {
	LocalPlayer = player, GetPlayers = function() return { player } end, MaxPlayers = 8, GetPlayerByUserId = function(_, id) return if id == 1 then player else nil end,
	GetPlayerFromCharacter = function() return nil end, GetUserThumbnailAsync = function() return "", true end, GetNameFromUserIdAsync = function() return "Player" end, RespawnTime = 5,
}
R.player, R.playerGui = player, gui

own("Debris", { AddItem = function(_, i, t) task.delay(t or 10, function() i:Destroy() end) end })
own("SoundService", { PlayLocalSound = function(_, s) R.host.event("sound", s.Name, "") end, RespectFilteringEnabled = true })
own("StarterGui", { SetCore = function() end, GetCore = function() return nil end, SetCoreGuiEnabled = function() end, GetCoreGuiEnabled = function() return true end })
own("MarketplaceService", {
	PromptProductPurchase = function(_, _, id) R.host.event("purchase", "product " .. tostring(id), "") end,
	PromptGamePassPurchase = function(_, _, id) R.host.event("purchase", "game pass " .. tostring(id), "") end,
	UserOwnsGamePassAsync = function() return false end, GetProductInfo = function(_, id) return { PriceInRobux = 0, Name = tostring(id) } end,
	PromptProductPurchaseFinished = newSignal(), PromptGamePassPurchaseFinished = newSignal(), PromptPurchaseFinished = newSignal(),
})
local locale = own("LocalizationService", { RobloxLocaleId = "en-us", SystemLocaleId = "en-us" })
function R.setLocale(id: string)
	pst.own.LocaleId = id
	stateOf(locale).own.RobloxLocaleId, stateOf(locale).own.SystemLocaleId = id, id
end
own("Stats", { FrameTime = 1 / 60, RenderCPUFrameTime = 0, GetTotalMemoryUsageMb = function() return 0 end })
for _, name in { "ReplicatedStorage", "ReplicatedFirst", "ServerStorage", "ServerScriptService", "StarterPlayer", "Lighting", "SoundService", "ProximityPromptService" } do service(name) end
stateOf(service("SoundService")).own.Name = nil

-- What the game would tell the server is shown in the lab
method("FireServer", function(self, ...) R.host.event("server", stateOf(self).name, R.encode({ ... })) end)
method("InvokeServer", function(self, ...) R.host.event("server", stateOf(self).name, R.encode({ ... })); return nil end)
method("Fire", function(self, ...) fire(eventOf(stateOf(self), "Event"), ...) end)
method("Play", function(self) if self:IsA("Sound") then R.host.event("sound", self.Name, self.SoundId) end end)
method("Stop", function() end)
method("GetBoundingBox", function() return T.CFrame.identity, Vector3.one end)
method("GetPivot", function() return T.CFrame.identity end)
method("PivotTo", function() end)
