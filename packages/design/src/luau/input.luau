-- The mouse, a finger and the keyboard, as the game's code hears them. As tested in Play in a real game: hover reaches
-- everything under the mouse, a click only the button on top, and nothing under what isn't Interactable.
local R = ...
local T = R.types
local Vector2, Vector3, Enum = T.Vector2, T.Vector3, T.Enum
local get, stateOf, fire, eventOf = R.get, R.stateOf, R.fire, R.eventOf

local UIS = R.service("UserInputService")
local began, ended, moved = R.newSignal(), R.newSignal(), R.newSignal()
local lastType = R.newSignal()
local mouse = { x = -1000, y = -1000 } -- on the whole screen, the top bar included
local keys = {}
local own = {
	InputBegan = began, InputEnded = ended, InputChanged = moved, LastInputTypeChanged = lastType,
	WindowFocused = R.newSignal(), WindowFocusReleased = R.newSignal(), TextBoxFocused = R.newSignal(), TextBoxFocusReleased = R.newSignal(), JumpRequest = R.newSignal(),
	TouchEnabled = false, MouseEnabled = true, KeyboardEnabled = true, GamepadEnabled = false, VREnabled = false, MouseIconEnabled = true,
	MouseBehavior = Enum.MouseBehavior.Default, MouseDeltaSensitivity = 1, PreferredInput = Enum.PreferredInput.KeyboardAndMouse,
	GetMouseLocation = function() return Vector2.new(mouse.x, mouse.y) end,
	GetLastInputType = function() return if R.view.touch then Enum.UserInputType.Touch else Enum.UserInputType.MouseMovement end,
	IsKeyDown = function(_, k) return keys[k.Name] == true end, IsMouseButtonPressed = function(_, b) return keys[b.Name] == true end,
	GetKeysPressed = function() return {} end, GetFocusedTextBox = function() return nil end, GetConnectedGamepads = function() return {} end, GetGamepadConnected = function() return false end,
	GetStringForKeyCode = function(_, k) return if #k.Name == 1 then k.Name else "" end, GetImageForKeyCode = function() return "" end, GetMouseDelta = function() return Vector2.zero end,
}
stateOf(UIS).own = own
function R.setTouch(on: boolean)
	R.view.touch = on
	own.TouchEnabled, own.MouseEnabled, own.KeyboardEnabled = on, not on, not on
	own.PreferredInput = Enum.PreferredInput[if on then "Touch" else "KeyboardAndMouse"]
end

local Input = setmetatable({}, {})
local function inputObject(kind: any, state: string, key: any, z: number?): any
	local signal = R.newSignal()
	return setmetatable({
		UserInputType = kind, UserInputState = Enum.UserInputState[state], KeyCode = key or Enum.KeyCode.Unknown,
		Position = Vector3.new(mouse.x, mouse.y - R.view.inset, z or 0), Delta = Vector3.zero, Changed = signal,
		GetPropertyChangedSignal = function() return signal end, IsModifierKeyDown = function() return false end,
	}, { __rtype = "InputObject" })
end

-- Actions bound by key
local actions = {}
stateOf(R.service("ContextActionService")).own = {
	BindAction = function(_, name, fn, _, ...) table.insert(actions, { name = name, fn = fn, keys = { ... }, rank = 2000 }) end,
	BindActionAtPriority = function(_, name, fn, _, rank, ...) table.insert(actions, { name = name, fn = fn, keys = { ... }, rank = rank }) end,
	BindCoreAction = function() end, UnbindCoreAction = function() end, SetTitle = function() end, SetImage = function() end, GetButton = function() return nil end,
	UnbindAction = function(_, name) for i = #actions, 1, -1 do if actions[i].name == name then table.remove(actions, i) end end end,
	GetAllBoundActionInfo = function() return {} end, GetBoundActionInfo = function() return {} end,
	LocalToolEquipped = R.newSignal(), LocalToolUnequipped = R.newSignal(),
}
local function act(item: any, state: string, input: any): boolean
	local best = {}
	for i, a in actions do
		for _, k in a.keys do
			if k == item then table.insert(best, { a, i }); break end
		end
	end
	table.sort(best, function(a, b) return if a[1].rank ~= b[1].rank then a[1].rank > b[1].rank else a[2] > b[2] end)
	for _, b in best do
		local result
		R.resume(function() result = b[1].fn(b[1].name, Enum.UserInputState[state], input) end)
		if result ~= Enum.ContextActionResult.Pass then return true end
	end
	return false
end

-- ===== what's under a point =====
-- (children in the order they're drawn: by ZIndex, then as they came)
local function drawn(st: any): { any }
	local list, sorted, last = {}, true, -math.huge
	local function add(p: any)
		for _, c in p.children do
			if c.gui then
				local z = get(c, "ZIndex")
				if z < last then sorted = false end
				last = z
				table.insert(list, c)
			elseif not c.info.isa.UIBase then
				add(c)
			end
		end
	end
	add(st)
	if not sorted then
		local at = {}
		for i, c in list do at[c] = i end
		table.sort(list, function(a, b)
			local x, y = get(a, "ZIndex"), get(b, "ZIndex")
			return if x ~= y then x < y else at[a] < at[b]
		end)
	end
	return list
end
-- `x`, `y` from the parent's corner. Calls `each` for all that hold the point, bottom to top
local function under(st: any, x: number, y: number, each: (any) -> ())
	if not get(st, "Visible") or not get(st, "Interactable") then return end
	x -= st.lx or 0
	y -= st.ly or 0
	local w, h = st.w or 0, st.h or 0
	local r = get(st, "Rotation")
	if r ~= 0 then
		local c, s = math.cos(math.rad(-r)), math.sin(math.rad(-r))
		local dx, dy = x - w / 2, y - h / 2
		x, y = w / 2 + dx * c - dy * s, h / 2 + dx * s + dy * c
	end
	local inside = x >= 0 and y >= 0 and x < w and y < h
	if inside then each(st) end
	if not inside and get(st, "ClipsDescendants") then return end
	if #st.children > 0 then
		local sx, sy = 0, 0
		if st.class == "ScrollingFrame" then
			local c = get(st, "CanvasPosition")
			sx, sy = c.X, c.Y
		end
		for _, c in drawn(st) do under(c, x + sx, y + sy, each) end
	end
end
local function screens(): { any }
	local list = {}
	for _, c in stateOf(R.playerGui).children do
		if c.live and get(c, "Enabled") then table.insert(list, c) end
	end
	table.sort(list, function(a, b) return get(a, "DisplayOrder") < get(b, "DisplayOrder") end)
	return list
end
local function at(x: number, y: number): { any }
	R.resolve()
	local out = {}
	for _, s in screens() do
		local top = if get(s, "IgnoreGuiInset") then 0 else R.view.inset
		for _, c in drawn(s) do under(c, x, y - top, function(st) table.insert(out, st) end) end
	end
	return out
end
R.at = at

-- ===== the mouse =====
local over: { [any]: boolean } = {}
local held: any = nil
local shape = ""
local function send(st: any, name: string, ...)
	local s = st.events and st.events[name]
	if s then fire(s, ...) end
end
local function guiState(st: any, name: string)
	if st.info.isa.GuiButton then
		st.props.GuiState = Enum.GuiState[name]
		R.changed(st, "GuiState")
	end
end
local function topButton(list: { any }): any
	for i = #list, 1, -1 do
		if list[i].info.isa.GuiButton or list[i].class == "TextBox" then return list[i] end
	end
	return nil
end
local function hover()
	local list = at(mouse.x, mouse.y)
	local now = {}
	for _, st in list do now[st] = true end
	local x, y = mouse.x, mouse.y - R.view.inset
	for st in over do
		if not now[st] then
			over[st] = nil
			guiState(st, "Idle")
			send(st, "MouseLeave", x, y)
			send(st, "InputEnded", inputObject(Enum.UserInputType.MouseMovement, "End"))
		end
	end
	for _, st in list do
		if not over[st] then
			over[st] = true
			guiState(st, "Hover")
			send(st, "MouseEnter", x, y)
			send(st, "InputBegan", inputObject(Enum.UserInputType.MouseMovement, "Change"))
		end
	end
	local want = if topButton(list) then "pointer" else "default"
	if want ~= shape then
		shape = want
		R.host.cursor(want)
	end
	return list
end
local function click(state: string, button: any)
	local input = inputObject(button, state)
	keys[button.Name] = state == "Begin"
	local list = if R.view.touch and state == "End" then at(mouse.x, mouse.y) else hover()
	local top = topButton(list)
	local first = button == Enum.UserInputType.MouseButton1 or button == Enum.UserInputType.Touch
	if state == "Begin" then
		held = top
		for i = #list, 1, -1 do
			send(list[i], "InputBegan", input)
			if list[i] == top then break end
		end
		if top and first then
			guiState(top, "Press")
			send(top, "MouseButton1Down", mouse.x, mouse.y - R.view.inset)
		end
		fire(began, input, top ~= nil)
	else
		for i = #list, 1, -1 do
			send(list[i], "InputEnded", input)
			if list[i] == top then break end
		end
		if top and first then
			send(top, "MouseButton1Up", mouse.x, mouse.y - R.view.inset)
			guiState(top, "Hover")
		end
		if first and top and top == held then
			send(top, "MouseButton1Click")
			send(top, "Activated", input, 1)
			R.host.event("click", R.pathOf(top), "")
		end
		if first then held = nil end
		fire(ended, input, top ~= nil)
	end
end
local function wheel(d: number)
	local list = hover()
	for i = #list, 1, -1 do
		local st = list[i]
		if st.class == "ScrollingFrame" and get(st, "ScrollingEnabled") then
			local _, my = R.scrollRange(st)
			local mx = R.scrollRange(st)
			local c = get(st, "CanvasPosition")
			if my > 0 then st.self.CanvasPosition = Vector2.new(c.X, math.clamp(c.Y + d, 0, my)); break
			elseif mx > 0 then st.self.CanvasPosition = Vector2.new(math.clamp(c.X + d, 0, mx), c.Y); break end
		end
		send(st, if d > 0 then "MouseWheelBackward" else "MouseWheelForward", mouse.x, mouse.y - R.view.inset)
	end
	fire(moved, inputObject(Enum.UserInputType.MouseWheel, "Change", nil, if d > 0 then -1 else 1), false)
end
local function key(name: string, down: boolean)
	local ok, code = pcall(function() return Enum.KeyCode[name] end)
	if not ok or keys[name] == down then return end
	keys[name] = down
	local input = inputObject(Enum.UserInputType.Keyboard, if down then "Begin" else "End", code)
	local sunk = act(code, if down then "Begin" else "End", input)
	fire(if down then began else ended, input, sunk)
end

function R.input(list: { any })
	for _, e in list do
		if e.k == "move" then
			local before = Vector3.new(mouse.x, mouse.y, 0)
			mouse.x, mouse.y = e.x, e.y
			local over_ = hover()
			local input = inputObject(if R.view.touch then Enum.UserInputType.Touch else Enum.UserInputType.MouseMovement, "Change")
			input.Delta = Vector3.new(mouse.x, mouse.y, 0) - before
			for _, st in over_ do
				send(st, "MouseMoved", mouse.x, mouse.y - R.view.inset)
				send(st, "InputChanged", input)
			end
			fire(moved, input, false)
		elseif e.k == "down" or e.k == "up" then
			mouse.x, mouse.y = e.x, e.y
			local b = if R.view.touch then Enum.UserInputType.Touch else Enum.UserInputType[if e.b == 2 then "MouseButton2" elseif e.b == 1 then "MouseButton3" else "MouseButton1"]
			click(if e.k == "down" then "Begin" else "End", b)
			if R.view.touch and e.k == "up" then
				mouse.x, mouse.y = -1000, -1000
				hover()
			end
		elseif e.k == "wheel" then
			mouse.x, mouse.y = e.x, e.y
			wheel(e.d)
		elseif e.k == "key" then
			key(e.c, e.v)
		elseif e.k == "leave" then
			mouse.x, mouse.y = -1000, -1000
			hover()
		end
	end
end
-- (what moves under a still mouse is hovered too)
function R.rehover()
	if mouse.x > -1000 and not R.view.touch then hover() end
end
