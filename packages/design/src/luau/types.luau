-- Roblox's data types, as tables with a metatable that says which one it is (R.type and R.typeof read it).
local R = ...
local rawtype, rawtypeof = type, typeof

local function kindOf(v: any): string?
	local mt = getmetatable(v)
	return if rawtype(mt) == "table" then rawget(mt, "__rtype") else nil
end
function R.type(...)
	local v = ...
	local t = rawtype(v)
	if t ~= "table" then
		if t == "nil" and select("#", ...) == 0 then error("missing argument #1", 2) end
		return t
	end
	return if kindOf(v) then "userdata" else "table"
end
function R.typeof(...)
	local v = ...
	local t = rawtype(v)
	if t ~= "table" then return rawtypeof(v) end
	return kindOf(v) or "table"
end
local typeof = R.typeof

-- A type: `fields` are stored, `props` are worked out when asked, `methods` are called with `:`
local function define(name: string, def: any)
	local props, methods = def.props or {}, def.methods or {}
	local mt = {
		__rtype = name,
		__index = function(self, key)
			local m = methods[key]
			if m then return m end
			local p = props[key]
			if p then return p(self) end
			error(`{tostring(key)} is not a valid member of {name}`, 2)
		end,
		__newindex = function(_, key)
			error(`{name}.{tostring(key)} cannot be assigned to`, 2)
		end,
		__eq = def.eq,
		__add = def.add, __sub = def.sub, __mul = def.mul, __div = def.div, __unm = def.unm, __idiv = def.idiv,
		__tostring = def.tostring or function() return name end,
	}
	return function(t: any) return setmetatable(t, mt) end
end

local function num(n: number): string
	return if n == math.floor(n) then tostring(n) else string.format("%.6g", n)
end

-- Vector2
local Vector2 = {}
local v2
v2 = define("Vector2", {
	props = {
		Magnitude = function(a) return math.sqrt(a.X * a.X + a.Y * a.Y) end,
		Unit = function(a) local m = a.Magnitude; return v2({ X = a.X / m, Y = a.Y / m }) end,
	},
	methods = {
		Lerp = function(a, b, k) return v2({ X = a.X + (b.X - a.X) * k, Y = a.Y + (b.Y - a.Y) * k }) end,
		Dot = function(a, b) return a.X * b.X + a.Y * b.Y end,
		Cross = function(a, b) return a.X * b.Y - a.Y * b.X end,
		Min = function(a, b) return v2({ X = math.min(a.X, b.X), Y = math.min(a.Y, b.Y) }) end,
		Max = function(a, b) return v2({ X = math.max(a.X, b.X), Y = math.max(a.Y, b.Y) }) end,
		Abs = function(a) return v2({ X = math.abs(a.X), Y = math.abs(a.Y) }) end,
		Floor = function(a) return v2({ X = math.floor(a.X), Y = math.floor(a.Y) }) end,
		Ceil = function(a) return v2({ X = math.ceil(a.X), Y = math.ceil(a.Y) }) end,
	},
	eq = function(a, b) return a.X == b.X and a.Y == b.Y end,
	add = function(a, b) return v2({ X = a.X + b.X, Y = a.Y + b.Y }) end,
	sub = function(a, b) return v2({ X = a.X - b.X, Y = a.Y - b.Y }) end,
	mul = function(a, b)
		if rawtype(a) == "number" then return v2({ X = a * b.X, Y = a * b.Y }) end
		if rawtype(b) == "number" then return v2({ X = a.X * b, Y = a.Y * b }) end
		return v2({ X = a.X * b.X, Y = a.Y * b.Y })
	end,
	div = function(a, b)
		if rawtype(a) == "number" then return v2({ X = a / b.X, Y = a / b.Y }) end
		if rawtype(b) == "number" then return v2({ X = a.X / b, Y = a.Y / b }) end
		return v2({ X = a.X / b.X, Y = a.Y / b.Y })
	end,
	idiv = function(a, b)
		if rawtype(b) == "number" then return v2({ X = a.X // b, Y = a.Y // b }) end
		return v2({ X = a.X // b.X, Y = a.Y // b.Y })
	end,
	unm = function(a) return v2({ X = -a.X, Y = -a.Y }) end,
	tostring = function(a) return `{num(a.X)}, {num(a.Y)}` end,
})
function Vector2.new(x: number?, y: number?) return v2({ X = x or 0, Y = y or 0 }) end
Vector2.zero, Vector2.one = Vector2.new(0, 0), Vector2.new(1, 1)
Vector2.xAxis, Vector2.yAxis = Vector2.new(1, 0), Vector2.new(0, 1)

-- Vector3
local Vector3 = {}
local v3
v3 = define("Vector3", {
	props = {
		Magnitude = function(a) return math.sqrt(a.X * a.X + a.Y * a.Y + a.Z * a.Z) end,
		Unit = function(a) local m = a.Magnitude; return v3({ X = a.X / m, Y = a.Y / m, Z = a.Z / m }) end,
	},
	methods = {
		Lerp = function(a, b, k) return v3({ X = a.X + (b.X - a.X) * k, Y = a.Y + (b.Y - a.Y) * k, Z = a.Z + (b.Z - a.Z) * k }) end,
		Dot = function(a, b) return a.X * b.X + a.Y * b.Y + a.Z * b.Z end,
		Cross = function(a, b) return v3({ X = a.Y * b.Z - a.Z * b.Y, Y = a.Z * b.X - a.X * b.Z, Z = a.X * b.Y - a.Y * b.X }) end,
		Abs = function(a) return v3({ X = math.abs(a.X), Y = math.abs(a.Y), Z = math.abs(a.Z) }) end,
		Floor = function(a) return v3({ X = math.floor(a.X), Y = math.floor(a.Y), Z = math.floor(a.Z) }) end,
		Ceil = function(a) return v3({ X = math.ceil(a.X), Y = math.ceil(a.Y), Z = math.ceil(a.Z) }) end,
		Min = function(a, b) return v3({ X = math.min(a.X, b.X), Y = math.min(a.Y, b.Y), Z = math.min(a.Z, b.Z) }) end,
		Max = function(a, b) return v3({ X = math.max(a.X, b.X), Y = math.max(a.Y, b.Y), Z = math.max(a.Z, b.Z) }) end,
		FuzzyEq = function(a, b, e) return (a - b).Magnitude <= (e or 1e-5) end,
	},
	eq = function(a, b) return a.X == b.X and a.Y == b.Y and a.Z == b.Z end,
	add = function(a, b) return v3({ X = a.X + b.X, Y = a.Y + b.Y, Z = a.Z + b.Z }) end,
	sub = function(a, b) return v3({ X = a.X - b.X, Y = a.Y - b.Y, Z = a.Z - b.Z }) end,
	mul = function(a, b)
		if rawtype(a) == "number" then return v3({ X = a * b.X, Y = a * b.Y, Z = a * b.Z }) end
		if rawtype(b) == "number" then return v3({ X = a.X * b, Y = a.Y * b, Z = a.Z * b }) end
		return v3({ X = a.X * b.X, Y = a.Y * b.Y, Z = a.Z * b.Z })
	end,
	div = function(a, b)
		if rawtype(b) == "number" then return v3({ X = a.X / b, Y = a.Y / b, Z = a.Z / b }) end
		return v3({ X = a.X / b.X, Y = a.Y / b.Y, Z = a.Z / b.Z })
	end,
	unm = function(a) return v3({ X = -a.X, Y = -a.Y, Z = -a.Z }) end,
	tostring = function(a) return `{num(a.X)}, {num(a.Y)}, {num(a.Z)}` end,
})
function Vector3.new(x: number?, y: number?, z: number?) return v3({ X = x or 0, Y = y or 0, Z = z or 0 }) end
Vector3.zero, Vector3.one = Vector3.new(), Vector3.new(1, 1, 1)
Vector3.xAxis, Vector3.yAxis, Vector3.zAxis = Vector3.new(1, 0, 0), Vector3.new(0, 1, 0), Vector3.new(0, 0, 1)

-- UDim, UDim2. (an offset is a whole number in Roblox: its fraction is dropped)
local function whole(n: number): number
	return if n >= 0 then math.floor(n) else math.ceil(n)
end
local UDim, UDim2 = {}, {}
local ud
ud = define("UDim", {
	eq = function(a, b) return a.Scale == b.Scale and a.Offset == b.Offset end,
	add = function(a, b) return ud({ Scale = a.Scale + b.Scale, Offset = a.Offset + b.Offset }) end,
	sub = function(a, b) return ud({ Scale = a.Scale - b.Scale, Offset = a.Offset - b.Offset }) end,
	unm = function(a) return ud({ Scale = -a.Scale, Offset = -a.Offset }) end,
	tostring = function(a) return `{num(a.Scale)}, {num(a.Offset)}` end,
})
function UDim.new(s: number?, o: number?) return ud({ Scale = s or 0, Offset = whole(o or 0) }) end
local ud2
local function make2(xs, xo, ys, yo)
	return ud2({ X = ud({ Scale = xs, Offset = xo }), Y = ud({ Scale = ys, Offset = yo }) })
end
ud2 = define("UDim2", {
	props = { Width = function(a) return a.X end, Height = function(a) return a.Y end },
	methods = {
		Lerp = function(a, b, k)
			return make2(a.X.Scale + (b.X.Scale - a.X.Scale) * k, whole(a.X.Offset + (b.X.Offset - a.X.Offset) * k),
				a.Y.Scale + (b.Y.Scale - a.Y.Scale) * k, whole(a.Y.Offset + (b.Y.Offset - a.Y.Offset) * k))
		end,
	},
	eq = function(a, b) return a.X == b.X and a.Y == b.Y end,
	add = function(a, b) return ud2({ X = a.X + b.X, Y = a.Y + b.Y }) end,
	sub = function(a, b) return ud2({ X = a.X - b.X, Y = a.Y - b.Y }) end,
	unm = function(a) return ud2({ X = -a.X, Y = -a.Y }) end,
	tostring = function(a) return `\{{tostring(a.X)}}, \{{tostring(a.Y)}}` end,
})
function UDim2.new(a: any, b: any, c: any, d: any)
	if rawtype(a) == "table" then return ud2({ X = a, Y = b or UDim.new() }) end
	return make2(a or 0, whole(b or 0), c or 0, whole(d or 0))
end
function UDim2.fromScale(x: number, y: number) return make2(x or 0, 0, y or 0, 0) end
function UDim2.fromOffset(x: number, y: number) return make2(0, whole(x or 0), 0, whole(y or 0)) end

-- Color3
local Color3 = {}
local c3
local function hsv(c)
	local r, g, b = c.R, c.G, c.B
	local hi, lo = math.max(r, g, b), math.min(r, g, b)
	local d = hi - lo
	local h = 0
	if d > 0 then
		if hi == r then h = ((g - b) / d) % 6 elseif hi == g then h = (b - r) / d + 2 else h = (r - g) / d + 4 end
		h /= 6
	end
	return h, if hi > 0 then d / hi else 0, hi
end
c3 = define("Color3", {
	props = {},
	methods = {
		Lerp = function(a, b, k) return c3({ R = a.R + (b.R - a.R) * k, G = a.G + (b.G - a.G) * k, B = a.B + (b.B - a.B) * k }) end,
		ToHSV = hsv,
		ToHex = function(a)
			local function h(n) return string.format("%02x", math.round(math.clamp(n, 0, 1) * 255)) end
			return h(a.R) .. h(a.G) .. h(a.B)
		end,
	},
	eq = function(a, b) return a.R == b.R and a.G == b.G and a.B == b.B end,
	tostring = function(a) return `{num(a.R)}, {num(a.G)}, {num(a.B)}` end,
})
function Color3.new(r: number?, g: number?, b: number?) return c3({ R = r or 0, G = g or 0, B = b or 0 }) end
function Color3.fromRGB(r: number?, g: number?, b: number?) return c3({ R = (r or 0) / 255, G = (g or 0) / 255, B = (b or 0) / 255 }) end
function Color3.fromHex(s: string)
	s = string.gsub(s, "#", "")
	if #s == 3 then s = string.gsub(s, "(.)", "%1%1") end
	local r, g, b = string.match(s, "^(%x%x)(%x%x)(%x%x)$")
	if not r then error("Unable to convert characters to hex value", 2) end
	return Color3.fromRGB(tonumber(r, 16), tonumber(g, 16), tonumber(b, 16))
end
function Color3.fromHSV(h: number, s: number, v: number)
	local i = math.floor(h * 6)
	local f = h * 6 - i
	local p, q, t = v * (1 - s), v * (1 - f * s), v * (1 - (1 - f) * s)
	i %= 6
	if i == 0 then return Color3.new(v, t, p) elseif i == 1 then return Color3.new(q, v, p) elseif i == 2 then return Color3.new(p, v, t)
	elseif i == 3 then return Color3.new(p, q, v) elseif i == 4 then return Color3.new(t, p, v) end
	return Color3.new(v, p, q)
end
Color3.toHSV = hsv

-- Rect
local Rect = {}
local rect = define("Rect", {
	props = {
		Width = function(a) return a.Max.X - a.Min.X end,
		Height = function(a) return a.Max.Y - a.Min.Y end,
	},
	eq = function(a, b) return a.Min == b.Min and a.Max == b.Max end,
})
function Rect.new(a: any, b: any, c: any, d: any)
	if rawtype(a) == "table" then return rect({ Min = a, Max = b }) end
	return rect({ Min = Vector2.new(a, b), Max = Vector2.new(c, d) })
end

-- Sequences
local function lerpAny(a, b, k) return if rawtype(a) == "number" then a + (b - a) * k else a:Lerp(b, k) end
local keyC, keyN = define("ColorSequenceKeypoint", {}), define("NumberSequenceKeypoint", {})
local ColorSequenceKeypoint = { new = function(t, v) return keyC({ Time = t, Value = v }) end }
local NumberSequenceKeypoint = { new = function(t, v, e) return keyN({ Time = t, Value = v, Envelope = e or 0 }) end }
local function sequence(name: string, point: any)
	local mk = define(name, {
		eq = function(a, b)
			if #a.Keypoints ~= #b.Keypoints then return false end
			for i, k in a.Keypoints do
				local o = b.Keypoints[i]
				if k.Time ~= o.Time or k.Value ~= o.Value then return false end
			end
			return true
		end,
	})
	return {
		new = function(a, b)
			if rawtype(a) == "table" and not kindOf(a) then return mk({ Keypoints = a }) end
			return mk({ Keypoints = { point.new(0, a), point.new(1, if b == nil then a else b) } })
		end,
	}
end
local ColorSequence, NumberSequence = sequence("ColorSequence", ColorSequenceKeypoint), sequence("NumberSequence", NumberSequenceKeypoint)
local range = define("NumberRange", { eq = function(a, b) return a.Min == b.Min and a.Max == b.Max end })
local NumberRange = { new = function(a, b) return range({ Min = a, Max = b or a }) end }

-- Enums: an item is made the first time it's named, and a name Roblox doesn't have is an error, as there
local Enum = {}
-- (kept under names no item can have: Enum.SortOrder.Name is an item)
local NAME, VALUES = "\0name", "\0values"
local enumItem = define("EnumItem", {
	eq = rawequal,
	methods = { IsA = function(a, n) return rawget(a.EnumType, NAME) == n end },
	tostring = function(a) return `Enum.{rawget(a.EnumType, NAME)}.{a.Name}` end,
})
local enums = {}
local enumMt = {
	__rtype = "Enum",
	__tostring = function(self) return rawget(self, NAME) end,
	__index = function(self, key)
		if key == "GetEnumItems" then
			return function()
				local all = {}
				for name in rawget(self, VALUES) do table.insert(all, self[name]) end
				table.sort(all, function(a, b) return a.Value < b.Value end)
				return all
			end
		elseif key == "FromName" then
			return function(_, name) return if rawget(self, VALUES)[name] then self[name] else nil end
		elseif key == "FromValue" then
			return function(_, v)
				for name, value in rawget(self, VALUES) do if value == v then return self[name] end end
				return nil
			end
		end
		local value = rawget(self, VALUES)[key]
		if value == nil then error(`{tostring(key)} is not a valid member of "Enum.{rawget(self, NAME)}"`, 2) end
		local item = enumItem({ Name = key, Value = value, EnumType = self })
		-- (an old name is the same item as the new one)
		for other, v in rawget(self, VALUES) do
			local made = if v == value then rawget(self, other) else nil
			if made then item = made end
		end
		rawset(self, key, item)
		return item
	end,
}
setmetatable(Enum, {
	__rtype = "Enums",
	__index = function(_, name)
		local e = enums[name]
		if not e then
			local values = R.api.enums[name]
			if not values then error(`{tostring(name)} is not a valid member of "Enum"`, 2) end
			e = setmetatable({ [NAME] = name, [VALUES] = values }, enumMt)
			enums[name] = e
		end
		return e
	end,
})

-- Font
local Font = {}
local font = define("Font", {
	props = { Bold = function(a) return a.Weight.Value >= 600 end },
	eq = function(a, b) return a.Family == b.Family and a.Weight == b.Weight and a.Style == b.Style end,
	tostring = function(a) return `Font \{ Family = {a.Family}, Weight = {a.Weight.Name}, Style = {a.Style.Name} }` end,
})
function Font.new(family: string, weight: any, style: any)
	return font({ Family = family, Weight = weight or Enum.FontWeight.Regular, Style = style or Enum.FontStyle.Normal })
end
local FACES = { SemiBold = "SemiBold", ExtraBold = "ExtraBold", Bold = "Bold", Medium = "Medium", Light = "Light", Black = "Heavy" }
local FAMILY = { SourceSans = "SourceSansPro", GothamSSm = "GothamSSm", Gotham = "GothamSSm", Legacy = "LegacyArial", Arial = "Arial", ArialBold = "Arial" }
function Font.fromEnum(item: any)
	local name = item.Name
	local weight = "Regular"
	for suffix, w in FACES do
		if #name > #suffix and string.sub(name, -#suffix) == suffix and (suffix ~= "Bold" or not string.find(name, "ExtraBold$") and not string.find(name, "SemiBold$")) then
			weight = w
			name = string.sub(name, 1, -#suffix - 1)
			break
		end
	end
	if name == "Legacy" then return Font.new("rbxasset://fonts/families/LegacyArial.json") end
	return Font.new(`rbxasset://fonts/families/{FAMILY[name] or name}.json`, Enum.FontWeight[weight])
end
function Font.fromName(name: string, weight: any, style: any) return Font.new(`rbxasset://fonts/families/{name}.json`, weight, style) end
function Font.fromId(id: number, weight: any, style: any) return Font.new(`rbxassetid://{id}`, weight, style) end

-- TweenInfo and easing
local info = define("TweenInfo", {})
local TweenInfo = {
	new = function(t, style, dir, count, reverses, delay)
		return info({ Time = t or 1, EasingStyle = style or Enum.EasingStyle.Quad, EasingDirection = dir or Enum.EasingDirection.Out,
			RepeatCount = count or 0, Reverses = reverses or false, DelayTime = delay or 0 })
	end,
}
local EASE = {
	Linear = function(t) return t end,
	Sine = function(t) return 1 - math.cos(t * math.pi / 2) end,
	Quad = function(t) return t * t end,
	Cubic = function(t) return t * t * t end,
	Quart = function(t) return t ^ 4 end,
	Quint = function(t) return t ^ 5 end,
	Exponential = function(t) return if t <= 0 then 0 else 2 ^ (10 * t - 10) end,
	Circular = function(t) return 1 - math.sqrt(1 - t * t) end,
	Back = function(t) return t * t * (2.70158 * t - 1.70158) end,
	Elastic = function(t) return if t <= 0 then 0 elseif t >= 1 then 1 else -(2 ^ (10 * t - 10)) * math.sin((t * 10 - 10.75) * 2 * math.pi / 3) end,
	Bounce = function(t)
		t = 1 - t
		local n, d = 7.5625, 2.75
		local out
		if t < 1 / d then out = n * t * t
		elseif t < 2 / d then t -= 1.5 / d; out = n * t * t + 0.75
		elseif t < 2.5 / d then t -= 2.25 / d; out = n * t * t + 0.9375
		else t -= 2.625 / d; out = n * t * t + 0.984375 end
		return 1 - out
	end,
}
function R.ease(t: number, style: string, dir: string): number
	local f = EASE[style] or EASE.Quad
	if dir == "In" then return f(t) elseif dir == "Out" then return 1 - f(1 - t) end
	return if t < 0.5 then f(t * 2) / 2 else 1 - f(2 - t * 2) / 2
end
R.lerp = function(a: any, b: any, k: number): any
	local t = typeof(a)
	if t == "number" then return a + (b - a) * k
	elseif t == "boolean" or t == "string" or t == "EnumItem" then return if k >= 1 then b else a
	elseif t == "UDim" then return UDim.new(a.Scale + (b.Scale - a.Scale) * k, a.Offset + (b.Offset - a.Offset) * k)
	elseif t == "Rect" then return Rect.new(a.Min:Lerp(b.Min, k), a.Max:Lerp(b.Max, k)) end
	return a:Lerp(b, k)
end

-- CFrame: enough for code that works one out. Nothing in 3D is drawn
local CFrame = {}
local cf
local function parts(a) return a.p[1], a.p[2], a.p[3], a.p[4], a.p[5], a.p[6], a.p[7], a.p[8], a.p[9], a.p[10], a.p[11], a.p[12] end
local function mulCF(a, b)
	local x, y, z, r0, r1, r2, r3, r4, r5, r6, r7, r8 = parts(a)
	if typeof(b) == "Vector3" then
		return Vector3.new(x + r0 * b.X + r1 * b.Y + r2 * b.Z, y + r3 * b.X + r4 * b.Y + r5 * b.Z, z + r6 * b.X + r7 * b.Y + r8 * b.Z)
	end
	local bx, by, bz, s0, s1, s2, s3, s4, s5, s6, s7, s8 = parts(b)
	return CFrame.new(x + r0 * bx + r1 * by + r2 * bz, y + r3 * bx + r4 * by + r5 * bz, z + r6 * bx + r7 * by + r8 * bz,
		r0 * s0 + r1 * s3 + r2 * s6, r0 * s1 + r1 * s4 + r2 * s7, r0 * s2 + r1 * s5 + r2 * s8,
		r3 * s0 + r4 * s3 + r5 * s6, r3 * s1 + r4 * s4 + r5 * s7, r3 * s2 + r4 * s5 + r5 * s8,
		r6 * s0 + r7 * s3 + r8 * s6, r6 * s1 + r7 * s4 + r8 * s7, r6 * s2 + r7 * s5 + r8 * s8)
end
cf = define("CFrame", {
	props = {
		X = function(a) return a.p[1] end, Y = function(a) return a.p[2] end, Z = function(a) return a.p[3] end,
		Position = function(a) return Vector3.new(a.p[1], a.p[2], a.p[3]) end,
		Rotation = function(a) return CFrame.new(0, 0, 0, a.p[4], a.p[5], a.p[6], a.p[7], a.p[8], a.p[9], a.p[10], a.p[11], a.p[12]) end,
		RightVector = function(a) return Vector3.new(a.p[4], a.p[7], a.p[10]) end,
		UpVector = function(a) return Vector3.new(a.p[5], a.p[8], a.p[11]) end,
		LookVector = function(a) return Vector3.new(-a.p[6], -a.p[9], -a.p[12]) end,
	},
	methods = {
		Inverse = function(a)
			local x, y, z, r0, r1, r2, r3, r4, r5, r6, r7, r8 = parts(a)
			return CFrame.new(-(r0 * x + r3 * y + r6 * z), -(r1 * x + r4 * y + r7 * z), -(r2 * x + r5 * y + r8 * z), r0, r3, r6, r1, r4, r7, r2, r5, r8)
		end,
		Lerp = function(a, b, k) return if k >= 0.5 then b else a end,
		GetComponents = function(a) return parts(a) end,
		PointToWorldSpace = mulCF, ToWorldSpace = mulCF,
		ToObjectSpace = function(a, b) return mulCF(a:Inverse(), b) end,
		PointToObjectSpace = function(a, v) return mulCF(a:Inverse(), v) end,
		VectorToWorldSpace = function(a, v) return mulCF(a.Rotation, v) end,
		VectorToObjectSpace = function(a, v) return mulCF(a.Rotation:Inverse(), v) end,
	},
	mul = mulCF,
	add = function(a, v) return mulCF(CFrame.new(v.X, v.Y, v.Z), a) end,
	sub = function(a, v) return mulCF(CFrame.new(-v.X, -v.Y, -v.Z), a) end,
	eq = function(a, b)
		for i = 1, 12 do if a.p[i] ~= b.p[i] then return false end end
		return true
	end,
})
function CFrame.new(x: any, y: any, z: any, ...)
	if rawtype(x) == "table" then
		if y and rawtype(y) == "table" then return CFrame.lookAt(x, y) end
		return cf({ p = { x.X, x.Y, x.Z, 1, 0, 0, 0, 1, 0, 0, 0, 1 } })
	end
	if select("#", ...) == 9 then return cf({ p = { x, y, z, ... } }) end
	return cf({ p = { x or 0, y or 0, z or 0, 1, 0, 0, 0, 1, 0, 0, 0, 1 } })
end
CFrame.identity = CFrame.new()
function CFrame.fromMatrix(at, x, y, z)
	z = z or x:Cross(y).Unit
	return CFrame.new(at.X, at.Y, at.Z, x.X, y.X, z.X, x.Y, y.Y, z.Y, x.Z, y.Z, z.Z)
end
function CFrame.lookAt(at, to, up)
	local b = (at - to).Unit
	local r = (up or Vector3.yAxis):Cross(b).Unit
	local u = b:Cross(r)
	return CFrame.new(at.X, at.Y, at.Z, r.X, u.X, b.X, r.Y, u.Y, b.Y, r.Z, u.Z, b.Z)
end
CFrame.lookAlong = function(at, dir, up) return CFrame.lookAt(at, at + dir, up) end
function CFrame.Angles(x: number, y: number, z: number)
	local cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
	return mulCF(mulCF(CFrame.new(0, 0, 0, 1, 0, 0, 0, cx, -sx, 0, sx, cx), CFrame.new(0, 0, 0, cy, 0, sy, 0, 1, 0, -sy, 0, cy)), CFrame.new(0, 0, 0, cz, -sz, 0, sz, cz, 0, 0, 0, 1))
end
CFrame.fromEulerAnglesXYZ = CFrame.Angles
function CFrame.fromOrientation(x: number, y: number, z: number) return CFrame.Angles(0, y, 0) * CFrame.Angles(x, 0, 0) * CFrame.Angles(0, 0, z) end
CFrame.fromEulerAnglesYXZ = CFrame.fromOrientation
function CFrame.fromAxisAngle(axis: any, a: number)
	local u, c, s = axis.Unit, math.cos(a), math.sin(a)
	local x, y, z, t = u.X, u.Y, u.Z, 1 - c
	return CFrame.new(0, 0, 0, t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c)
end

-- Random, the same numbers each time for a seed (not Roblox's own numbers)
local Random = {}
function Random.new(seed: number?)
	local s = math.floor(math.abs(seed or 12345)) % 2147483647
	if s == 0 then s = 1 end
	local function nextOne(): number
		s = s * 48271 % 2147483647
		return (s - 1) / 2147483646
	end
	local mk = define("Random", {
		methods = {
			NextNumber = function(_, a, b) return if a then a + (b - a) * nextOne() else nextOne() end,
			NextInteger = function(_, a, b) return math.min(b, a + math.floor(nextOne() * (b - a + 1))) end,
			NextUnitVector = function() return Vector3.new(nextOne() - 0.5, nextOne() - 0.5, nextOne() - 0.5).Unit end,
			Shuffle = function(_, t) for i = #t, 2, -1 do local j = 1 + math.floor(nextOne() * i); t[i], t[j] = t[j], t[i] end end,
			Clone = function() return Random.new(s) end,
		},
	})
	return mk({})
end

-- Others that game code names at the top of a module: a bag of whatever it's given
local function bag(name: string)
	local mk = function(t) return setmetatable(t, { __rtype = name }) end
	return setmetatable({}, { __index = function() return function(...) return mk({ args = { ... } }) end end })
end
local BrickColor = { new = function(n) return setmetatable({ Name = tostring(n), Color = Color3.new(0.64, 0.64, 0.65) }, { __rtype = "BrickColor" }) end }

R.types = {
	Vector2 = Vector2, Vector3 = Vector3, UDim = UDim, UDim2 = UDim2, Color3 = Color3, Rect = Rect, Enum = Enum, Font = Font,
	ColorSequence = ColorSequence, ColorSequenceKeypoint = ColorSequenceKeypoint, NumberSequence = NumberSequence, NumberSequenceKeypoint = NumberSequenceKeypoint,
	NumberRange = NumberRange, TweenInfo = TweenInfo, CFrame = CFrame, Random = Random, BrickColor = BrickColor,
	RaycastParams = bag("RaycastParams"), OverlapParams = bag("OverlapParams"), PhysicalProperties = bag("PhysicalProperties"), Region3 = bag("Region3"),
	Ray = bag("Ray"), DateTime = nil, Content = {
		none = "", fromUri = function(s) return s end, fromAssetId = function(n) return "rbxassetid://" .. n end,
	},
}
R.lerpAny, R.define = lerpAny, define

-- A property's default, from the text in the API dump
local function numbers(s: string): { number }
	local out = {}
	for n in string.gmatch(s, "%-?[%d%.]+[eE]?%-?%d*") do table.insert(out, tonumber(n)) end
	return out
end
function R.parse(kind: string, text: any): any
	local enumName = string.match(kind, "^Enum%.(.+)$")
	if enumName then
		if text and R.api.enums[enumName][text] ~= nil then return Enum[enumName][text] end
		return Enum[enumName]:GetEnumItems()[1]
	end
	if not text then
		if kind == "string" or kind == "ContentId" then return "" elseif kind == "bool" then return false end
		return if kind == "float" or kind == "int" or kind == "double" or kind == "int64" then 0 elseif kind == "Vector2" then Vector2.zero elseif kind == "Vector3" then Vector3.zero else nil
	end
	if kind == "bool" then return text == "true"
	elseif kind == "string" or kind == "ContentId" or kind == "Content" then return text
	elseif kind == "float" or kind == "int" or kind == "double" or kind == "int64" then return tonumber(text) or 0 end
	local n = numbers(text)
	if kind == "Color3" then return Color3.new(n[1], n[2], n[3])
	elseif kind == "UDim2" then return UDim2.new(n[1], n[2], n[3], n[4])
	elseif kind == "UDim" then return UDim.new(n[1], n[2])
	elseif kind == "Vector2" then return Vector2.new(n[1], n[2])
	elseif kind == "Vector3" then return Vector3.new(n[1], n[2], n[3])
	elseif kind == "Rect" then return Rect.new(n[1], n[2], n[3], n[4])
	elseif kind == "CFrame" then return CFrame.identity
	elseif kind == "NumberRange" then return NumberRange.new(n[1], n[2])
	elseif kind == "ColorSequence" then return ColorSequence.new(Color3.new(1, 1, 1))
	elseif kind == "NumberSequence" then return NumberSequence.new(0) end
	return nil
end

-- JSON
local ESC = { ['"'] = '\\"', ["\\"] = "\\\\", ["\n"] = "\\n", ["\r"] = "\\r", ["\t"] = "\\t" }
local function quote(s: string): string
	return '"' .. string.gsub(s, '[%c"\\]', function(c) return ESC[c] or string.format("\\u%04x", string.byte(c)) end) .. '"'
end
R.quote = quote
local function encode(v: any): string
	local t = rawtype(v)
	if t == "string" then return quote(v)
	elseif t == "number" then return if v ~= v or v == math.huge or v == -math.huge then "null" elseif v == math.floor(v) and math.abs(v) < 1e15 then string.format("%d", v) else string.format("%.10g", v)
	elseif t == "boolean" then return tostring(v)
	elseif t ~= "table" or kindOf(v) then return if v == nil then "null" else quote(tostring(v)) end
	local out = {}
	if #v > 0 or next(v) == nil then
		for i = 1, #v do out[i] = encode(v[i]) end
		return "[" .. table.concat(out, ",") .. "]"
	end
	for k, x in v do table.insert(out, quote(tostring(k)) .. ":" .. encode(x)) end
	return "{" .. table.concat(out, ",") .. "}"
end
R.encode = encode
local UNESC = { n = "\n", r = "\r", t = "\t", b = "\b", f = "\f", ["/"] = "/", ["\\"] = "\\", ['"'] = '"' }
function R.decode(s: string): any
	local i = 1
	local value
	local function skip() i = string.find(s, "[^ \t\r\n]", i) or #s + 1 end
	local function str(): string
		local out = {}
		i += 1
		while true do
			local j = string.find(s, '["\\]', i)
			if not j then error("Can't parse JSON", 0) end
			table.insert(out, string.sub(s, i, j - 1))
			if string.byte(s, j) == 34 then i = j + 1; break end
			local c = string.sub(s, j + 1, j + 1)
			if c == "u" then
				local code = tonumber(string.sub(s, j + 2, j + 5), 16) :: number
				i = j + 6
				if code >= 0xD800 and code < 0xDC00 and string.sub(s, i, i + 1) == "\\u" then
					local low = tonumber(string.sub(s, i + 2, i + 5), 16) :: number
					code = 0x10000 + (code - 0xD800) * 1024 + (low - 0xDC00)
					i += 6
				end
				table.insert(out, utf8.char(code))
			else
				table.insert(out, UNESC[c] or c)
				i = j + 2
			end
		end
		return table.concat(out)
	end
	function value(): any
		skip()
		local c = string.sub(s, i, i)
		if c == '"' then return str()
		elseif c == "{" then
			local out = {}
			i += 1
			skip()
			if string.sub(s, i, i) == "}" then i += 1; return out end
			while true do
				skip()
				local k = str()
				skip()
				i += 1
				out[k] = value()
				skip()
				local d = string.sub(s, i, i)
				i += 1
				if d ~= "," then return out end
			end
		elseif c == "[" then
			local out = {}
			i += 1
			skip()
			if string.sub(s, i, i) == "]" then i += 1; return out end
			local n = 0
			while true do
				n += 1
				out[n] = value()
				skip()
				local d = string.sub(s, i, i)
				i += 1
				if d ~= "," then return out end
			end
		end
		local word = string.match(s, "^[%w%+%-%.]+", i)
		if not word then error("Can't parse JSON", 0) end
		i += #word
		if word == "true" then return true elseif word == "false" then return false elseif word == "null" then return nil end
		return tonumber(word)
	end
	return value()
end
