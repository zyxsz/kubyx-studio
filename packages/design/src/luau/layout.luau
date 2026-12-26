-- Where everything is and what it looks like, by Roblox's rules: UDim2, anchors, UIScale, padding, lists with flex,
-- grids, constraints, automatic sizes, scrolling. Only what changed is worked out again. Each frame the changes go to the
-- page as one text (R.flush).
local R = ...
local T = R.types
local Vector2, Enum = T.Vector2, T.Enum
local get, stateOf = R.get, R.stateOf
local G = R.getters
local floor, max, min, abs = math.floor, math.max, math.min, math.abs

R.view = { w = 1920, h = 1080, inset = 58, touch = false }

local dirty: { [any]: boolean } = {} -- its place or its children's have to be worked out again
local geo: { [any]: boolean } = {} -- moved: the page has to know
local look: { [any]: boolean } = {} -- drawn differently
local gone: { number } = {}
local watching: { [any]: number } = {} -- someone listens to its AbsolutePosition, AbsoluteSize, TextBounds...
local gen = 0

local function comp(st: any, class: string): any
	local c = st.comp and st.comp[class]
	return if c then c[1] else nil
end
R.comp = comp
-- The nearest thing above that has a size (a Folder in between is looked through)
local function boxed(st: any): any
	local p = st.parent
	while p and not p.gui and not p.info.isa.LayerCollector do p = p.parent end
	return p
end
local NONE = Enum.AutomaticSize.None
local function autoOf(st: any): any return st.gui and get(st, "AutomaticSize") or NONE end
local function arranges(st: any): boolean
	return st.comp ~= nil and (st.comp.UIListLayout ~= nil or st.comp.UIGridLayout ~= nil or st.comp.UIPageLayout ~= nil or st.comp.UITableLayout ~= nil)
end
local function flag(st: any)
	if not st.live then return end
	dirty[st] = true
	local p = boxed(st)
	while p and p.gui and (arranges(p) or autoOf(p) ~= NONE or p.class == "ScrollingFrame" and get(p, "AutomaticCanvasSize") ~= NONE) do
		dirty[p] = true
		p.dkids = true
		p = boxed(p)
	end
	if p and not p.gui and arranges(p) then dirty[p] = true; p.dkids = true end
end

-- ===== text =====
local measured, measuredN = {}, 0
local function fontKey(f: any): string
	return `{string.match(f.Family, "([^/]+)%.json$") or f.Family}|{f.Weight.Value}|{if f.Style.Name == "Italic" then "i" else "n"}`
end
-- (size in pixels as drawn; `width` nil: one line)
function R.measure(text: string, font: any, size: number, width: number?, rich: boolean?, line: number?): any
	if text == "" then return Vector2.zero end
	local fk = fontKey(font)
	local key = `{fk}|{size}|{width or ""}|{if rich then 1 else 0}|{text}`
	local m = measured[key]
	if not m then
		if measuredN > 6000 then measured, measuredN = {}, 0 end
		measuredN += 1
		local w, n = string.match(R.host.measure(text, fk, size, width or -1, rich == true), "^([^|]+)|(%d+)$")
		m = { tonumber(w), tonumber(n) }
		measured[key] = m
	end
	return Vector2.new(m[1], size * (1 + (m[2] - 1) * (line or 1)))
end
local function padOf(st: any): (number, number, number, number)
	local p = comp(st, "UIPadding")
	if not p then return 0, 0, 0, 0 end
	local s, w, h = st.cs or 1, st.w or 0, st.h or 0
	local l, r, t, b = get(p, "PaddingLeft"), get(p, "PaddingRight"), get(p, "PaddingTop"), get(p, "PaddingBottom")
	return l.Scale * w + l.Offset * s, t.Scale * h + t.Offset * s, r.Scale * w + r.Offset * s, b.Scale * h + b.Offset * s
end
-- The size its letters are drawn at: whole, as Roblox's are
local function drawnSize(st: any): number
	local s = st.cs or 1
	if get(st, "TextScaled") then
		local l, t, r, b = padOf(st)
		local w, h = max(0, (st.w or 0) - l - r), max(0, (st.h or 0) - t - b)
		local limit = comp(st, "UITextSizeConstraint")
		local lo, hi = 1, if limit then get(limit, "MaxTextSize") * s else 100 * s
		hi = max(1, floor(min(hi, h)))
		local text, font = get(st, "Text"), get(st, "FontFace")
		while lo < hi do
			local mid = (lo + hi + 1) // 2
			local m = R.measure(text, font, mid, w, get(st, "RichText"), get(st, "LineHeight"))
			if m.X <= w + 0.5 and m.Y <= h + 0.5 then lo = mid else hi = mid - 1 end
		end
		return if limit then max(lo, get(limit, "MinTextSize") * s) else lo
	end
	return max(1, floor(get(st, "TextSize") * s + 1e-6))
end
local function boundsOf(st: any): any
	local l, _, r = padOf(st)
	local wrap = get(st, "TextWrapped") or get(st, "TextScaled")
	local w = st.w or get(st, "Size").X.Offset
	return R.measure(get(st, "Text"), get(st, "FontFace"), drawnSize(st), if wrap then max(0, w - l - r) else nil, get(st, "RichText"), get(st, "LineHeight"))
end

-- ===== sizes and places =====
local layoutChildren
local placeFree

local function contentBox(st: any): (number, number, number, number, number)
	if not st.gui then
		local h = R.view.h - (if get(st, "IgnoreGuiInset") then 0 else R.view.inset)
		local scale = comp(st, "UIScale")
		st.cs = if scale then get(scale, "Scale") else 1
		st.w, st.h = R.view.w, h
		local l, t, r, b = padOf(st)
		return st.w - l - r, st.h - t - b, l, t, st.cs
	end
	local l, t, r, b = padOf(st)
	local w, h = st.w, st.h
	if st.class == "ScrollingFrame" then
		w, h = max(st.canvasW or 0, w), max(st.canvasH or 0, h)
	end
	return w - l - r, h - t - b, l, t, st.cs
end

local function extents(st: any): (number, number)
	local x, y = 0, 0
	local l, t, r, b = padOf(st)
	for _, c in st.children do
		if c.gui and get(c, "Visible") then
			x = max(x, (c.lx or 0) + (c.w or 0))
			y = max(y, (c.ly or 0) + (c.h or 0))
		end
	end
	return (if x > 0 then x + r else l + r), (if y > 0 then y + b else t + b)
end

-- `force`: the box given by a list's flex or a grid's cell
local function sizeOf(st: any, cw: number, ch: number, ps: number, fw: number?, fh: number?): (number, number)
	local scale = comp(st, "UIScale")
	local own = if scale then get(scale, "Scale") else 1
	local cs = ps * own
	local size = get(st, "Size")
	local rule = get(st, "SizeConstraint").Name
	local rx, ry = cw, ch
	if rule == "RelativeXX" then ry = cw elseif rule == "RelativeYY" then rx = ch end
	local w = fw or max(0, (size.X.Scale * rx + size.X.Offset * ps) * own)
	local h = fh or max(0, (size.Y.Scale * ry + size.Y.Offset * ps) * own)
	local auto = get(st, "AutomaticSize").Name
	if auto ~= "None" and not (fw and fh) then
		local ax, ay = (auto == "X" or auto == "XY") and not fw, (auto == "Y" or auto == "XY") and not fh
		st.w, st.h, st.cs = w, h, cs
		local tw, th = 0, 0
		if st.info.props.TextSize and not get(st, "TextScaled") then
			local l, t, r, b = padOf(st)
			local wrap = get(st, "TextWrapped")
			local m = R.measure(get(st, "Text"), get(st, "FontFace"), drawnSize(st), if wrap and not ax then max(0, w - l - r) else nil, get(st, "RichText"), get(st, "LineHeight"))
			tw, th = math.ceil(m.X) + l + r, m.Y + t + b
		end
		st.dkids = true
		layoutChildren(st)
		local ex, ey = extents(st)
		if ax then w = max(w, tw, ex) end
		if ay then h = max(h, th, ey) end
	end
	local limits = comp(st, "UISizeConstraint")
	if limits then
		local lo, hi = get(limits, "MinSize"), get(limits, "MaxSize")
		w, h = math.clamp(w, lo.X * cs, max(lo.X, hi.X) * cs), math.clamp(h, lo.Y * cs, max(lo.Y, hi.Y) * cs)
	end
	local aspect = comp(st, "UIAspectRatioConstraint")
	if aspect then
		local k = get(aspect, "AspectRatio")
		if get(aspect, "AspectType").Name == "ScaleWithParentSize" then
			if get(aspect, "DominantAxis").Name == "Width" then w = min(cw, ch * k); h = w / k else h = min(ch, cw / k); w = h * k end
		elseif w / max(h, 1e-6) > k then w = h * k else h = w / k end
	end
	st.nextCs = cs
	return w, h
end

local function settle(st: any, x: number, y: number, w: number, h: number)
	dirty[st] = nil
	local cs = st.nextCs
	local resized = st.pw ~= w or st.ph ~= h or st.pcs ~= cs
	if resized or st.lx ~= x or st.ly ~= y then
		gen += 1
		geo[st] = true
		if st.pcs ~= cs then look[st] = true end
	end
	st.lx, st.ly, st.w, st.h, st.cs = x, y, w, h, cs
	st.pw, st.ph, st.pcs = w, h, cs
	if resized or st.dkids then
		st.dkids = nil
		layoutChildren(st)
	end
end

function placeFree(st: any, cw: number, ch: number, ox: number, oy: number, ps: number)
	local w, h = sizeOf(st, cw, ch, ps)
	local p, a = get(st, "Position"), get(st, "AnchorPoint")
	settle(st, ox + p.X.Scale * cw + p.X.Offset * ps - a.X * w, oy + p.Y.Scale * ch + p.Y.Offset * ps - a.Y * h, w, h)
end

local function ordered(st: any, layout: any): { any }
	local list = {}
	for i, c in st.children do
		if c.gui and get(c, "Visible") then table.insert(list, { c, i }) end
	end
	local byName = get(layout, "SortOrder").Name == "Name"
	table.sort(list, function(a, b)
		if byName then
			if a[1].name ~= b[1].name then return a[1].name < b[1].name end
		else
			local x, y = get(a[1], "LayoutOrder"), get(b[1], "LayoutOrder")
			if x ~= y then return x < y end
		end
		return a[2] < b[2]
	end)
	for i, e in list do list[i] = e[1] end
	return list
end
local function start(align: string, free: number): number
	return if align == "Center" then free / 2 elseif align == "Right" or align == "Bottom" then free else 0
end

local function arrangeList(st: any, layout: any, cw: number, ch: number, ox: number, oy: number, ps: number)
	local kids = ordered(st, layout)
	local across = get(layout, "FillDirection").Name == "Horizontal"
	local padding = get(layout, "Padding")
	local main, cross = if across then cw else ch, if across then ch else cw
	local gap = padding.Scale * main + padding.Offset * ps
	local flex = get(layout, if across then "HorizontalFlex" else "VerticalFlex").Name
	local crossFlex = get(layout, if across then "VerticalFlex" else "HorizontalFlex").Name
	local alignMain = get(layout, if across then "HorizontalAlignment" else "VerticalAlignment").Name
	local alignCross = get(layout, if across then "VerticalAlignment" else "HorizontalAlignment").Name
	local itemLine = get(layout, "ItemLineAlignment").Name
	local lines, line = {}, { used = 0, thick = 0 }
	for _, c in kids do
		local w, h = sizeOf(c, cw, ch, ps)
		local m, k = if across then w else h, if across then h else w
		if get(layout, "Wraps") and #line > 0 and line.used + gap + m > main + 0.5 then
			table.insert(lines, line)
			line = { used = 0, thick = 0 }
		end
		line.used += m + (if #line > 0 then gap else 0)
		line.thick = max(line.thick, k)
		table.insert(line, { c, m, k })
	end
	if #line > 0 then table.insert(lines, line) end
	local all, wide = 0, 0
	for i, l in lines do
		all += l.thick + (if i > 1 then gap else 0)
		wide = max(wide, l.used)
	end
	local at = start(alignCross, cross - all)
	if crossFlex == "Fill" and #lines == 1 then lines[1].thick = cross; at = 0; all = cross end
	for _, l in lines do
		local free = main - l.used
		-- (what grows or shrinks: UIFlexItem, or the whole list's flex)
		local grow, shrink = 0, 0
		for _, item in l do
			if type(item) ~= "table" then continue end
			local f = comp(item[1], "UIFlexItem")
			local mode = if f then get(f, "FlexMode").Name elseif flex == "Fill" then "Fill" else "None"
			item.g = if mode == "Grow" or mode == "Fill" then 1 elseif mode == "Custom" then get(f, "GrowRatio") else 0
			item.s = if mode == "Shrink" or mode == "Fill" then 1 elseif mode == "Custom" then get(f, "ShrinkRatio") else 0
			grow += item.g
			shrink += item.s * item[2]
		end
		local used = l.used
		if free > 0 and grow > 0 then
			for _, item in ipairs(l) do item.grown = item[2] + free * item.g / max(grow, 1); used += free * item.g / max(grow, 1) end
		elseif free < 0 and shrink > 0 then
			for _, item in ipairs(l) do item.grown = max(0, item[2] + free * item.s * item[2] / shrink) end
			used = main
		end
		free = main - used
		local n = #l
		local x, between = start(alignMain, free), gap
		if free > 0 then
			if flex == "SpaceBetween" and n > 1 then x = 0; between = gap + free / (n - 1)
			elseif flex == "SpaceAround" then x = free / n / 2; between = gap + free / n
			elseif flex == "SpaceEvenly" then x = free / (n + 1); between = gap + free / (n + 1) end
		end
		for _, item in ipairs(l) do
			local c, m, k = item[1], item.grown or item[2], item[3]
			local lineRule = itemLine
			local f = comp(c, "UIFlexItem")
			if f and get(f, "ItemLineAlignment").Name ~= "Automatic" then lineRule = get(f, "ItemLineAlignment").Name end
			local stretch = lineRule == "Stretch" or crossFlex == "Fill"
			if stretch then k = l.thick end
			if item.grown or stretch then
				if across then sizeOf(c, cw, ch, ps, m, k) else sizeOf(c, cw, ch, ps, k, m) end
			end
			local rule = if lineRule == "Start" then "Left" elseif lineRule == "Center" then "Center" elseif lineRule == "End" then "Right" else alignCross
			local y = at + start(rule, l.thick - k)
			if across then settle(c, ox + x, oy + y, m, k) else settle(c, ox + y, oy + x, k, m) end
			x += m + between
		end
		at += l.thick + gap
	end
	local size = if across then Vector2.new(wide, all) else Vector2.new(all, wide)
	if crossFlex == "Fill" and #lines > 0 then
		size = if across then Vector2.new(wide, cross) else Vector2.new(cross, wide)
	end
	if layout.content ~= size then
		layout.content = size
		table.insert(R.late, { layout, "AbsoluteContentSize" })
	end
end

local function arrangeGrid(st: any, layout: any, cw: number, ch: number, ox: number, oy: number, ps: number)
	local kids = ordered(st, layout)
	local cell, pad = get(layout, "CellSize"), get(layout, "CellPadding")
	local w, h = cell.X.Scale * cw + cell.X.Offset * ps, cell.Y.Scale * ch + cell.Y.Offset * ps
	local gx, gy = pad.X.Scale * cw + pad.X.Offset * ps, pad.Y.Scale * ch + pad.Y.Offset * ps
	local across = get(layout, "FillDirection").Name == "Horizontal"
	local most = get(layout, "FillDirectionMaxCells")
	local fit = if across then floor((cw + gx + 0.01) / max(w + gx, 1e-3)) else floor((ch + gy + 0.01) / max(h + gy, 1e-3))
	local per = max(1, if most > 0 then min(most, fit) else fit)
	local n = #kids
	local cols = if across then min(per, n) else math.ceil(n / per)
	local rows = if across then math.ceil(n / per) else min(per, n)
	local tw, th = max(0, cols * (w + gx) - gx), max(0, rows * (h + gy) - gy)
	local x0, y0 = start(get(layout, "HorizontalAlignment").Name, cw - tw), start(get(layout, "VerticalAlignment").Name, ch - th)
	local corner = get(layout, "StartCorner").Name
	for i, c in kids do
		local a, b = (i - 1) % per, (i - 1) // per
		local col, row = if across then a else b, if across then b else a
		if string.find(corner, "Right") then col = cols - 1 - col end
		if string.find(corner, "Bottom") then row = rows - 1 - row end
		sizeOf(c, cw, ch, ps, w, h)
		settle(c, ox + x0 + col * (w + gx), oy + y0 + row * (h + gy), w, h)
	end
	local size = Vector2.new(tw, th)
	if layout.content ~= size then
		layout.content = size
		table.insert(R.late, { layout, "AbsoluteContentSize" })
	end
end

R.late = {}
function layoutChildren(st: any)
	local cw, ch, ox, oy, ps = contentBox(st)
	local function all()
		local list, grid = comp(st, "UIListLayout"), comp(st, "UIGridLayout")
		if list then arrangeList(st, list, cw, ch, ox, oy, ps)
		elseif grid then arrangeGrid(st, grid, cw, ch, ox, oy, ps)
		else
			local function kids(p: any)
				for _, c in p.children do
					if c.gui then placeFree(c, cw, ch, ox, oy, ps) elseif not c.info.isa.UIBase then kids(c) end
				end
			end
			kids(st)
		end
	end
	if st.class == "ScrollingFrame" then
		local size = get(st, "CanvasSize")
		st.canvasW, st.canvasH = size.X.Scale * st.w + size.X.Offset * st.cs, size.Y.Scale * st.h + size.Y.Offset * st.cs
		cw, ch, ox, oy, ps = contentBox(st)
		all()
		local auto = get(st, "AutomaticCanvasSize").Name
		if auto ~= "None" then
			local ex, ey = extents(st)
			if auto ~= "Y" then st.canvasW = max(st.canvasW, ex) end
			if auto ~= "X" then st.canvasH = max(st.canvasH, ey) end
		end
		R.clampScroll(st)
		return
	end
	all()
end

local function scrollOf(st: any): (number, number)
	if st.class ~= "ScrollingFrame" then return 0, 0 end
	local c = get(st, "CanvasPosition")
	return c.X, c.Y
end
function R.scrollRange(st: any): (number, number)
	return max(0, (st.canvasW or 0) - st.w), max(0, (st.canvasH or 0) - st.h)
end
function R.clampScroll(st: any)
	local mx, my = R.scrollRange(st)
	local c = get(st, "CanvasPosition")
	if c.X > mx or c.Y > my or c.X < 0 or c.Y < 0 then st.self.CanvasPosition = Vector2.new(math.clamp(c.X, 0, mx), math.clamp(c.Y, 0, my)) end
end

local function resolve()
	for _ = 1, 20 do
		if not next(dirty) then return end
		local list = {}
		for st in dirty do table.insert(list, st) end
		if #list > 1 then table.sort(list, function(a, b) return (a.depth or 0) < (b.depth or 0) end) end
		for _, st in list do
			if dirty[st] then
				dirty[st] = nil
				if not st.live then continue end
				if not st.gui then
					layoutChildren(st)
				else
					local p = boxed(st)
					if p then
						if arranges(p) then
							-- (its list puts it in its place)
							layoutChildren(p)
						else
							placeFree(st, contentBox(p))
						end
					end
				end
			end
		end
	end
end
R.resolve = resolve

-- ===== absolute values, read by the game's code =====
local function absolute(st: any): (number, number, number)
	if st.absGen == gen then return st.ax, st.ay, st.ar end
	local x, y, r
	if not st.gui then
		x, y, r = 0, if get(st, "IgnoreGuiInset") then -R.view.inset else 0, 0
	else
		local p = boxed(st)
		r = get(st, "Rotation")
		if not p then
			x, y = st.lx or 0, st.ly or 0
		else
			local px, py, pr = absolute(p)
			local sx, sy = scrollOf(p)
			local lx, ly, w, h = (st.lx or 0) - sx, (st.ly or 0) - sy, st.w or 0, st.h or 0
			if pr == 0 then
				x, y = px + lx, py + ly
			else
				local dx, dy = lx + w / 2 - p.w / 2, ly + h / 2 - p.h / 2
				local c, s = math.cos(math.rad(pr)), math.sin(math.rad(pr))
				x, y = px + p.w / 2 + dx * c - dy * s - w / 2, py + p.h / 2 + dx * s + dy * c - h / 2
			end
			r += pr
		end
	end
	st.absGen, st.ax, st.ay, st.ar = gen, x, y, r
	return x, y, r
end
R.absolute = absolute
function G.AbsolutePosition(st)
	if not st.gui and not st.info.isa.LayerCollector then return end
	resolve()
	local x, y = absolute(st)
	return Vector2.new(x, y), true
end
function G.AbsoluteSize(st)
	if st.gui then
		resolve()
		return Vector2.new(st.w or 0, st.h or 0), true
	elseif st.info.isa.LayerCollector then
		return Vector2.new(R.view.w, R.view.h - (if get(st, "IgnoreGuiInset") then 0 else R.view.inset)), true
	end
	return
end
function G.AbsoluteRotation(st)
	if not st.gui then return end
	resolve()
	local _, _, r = absolute(st)
	return r, true
end
function G.TextBounds(st)
	if not st.info.props.TextSize then return end
	resolve()
	return boundsOf(st), true
end
function G.TextFits(st)
	if not st.info.props.TextSize then return end
	resolve()
	local b = boundsOf(st)
	return b.X <= (st.w or 0) + 0.5 and b.Y <= (st.h or 0) + 0.5, true
end
function G.ContentText(st) if st.info.props.TextSize then return string.gsub(get(st, "Text"), "<[^>]+>", ""), true end return end
function G.AbsoluteContentSize(st)
	resolve()
	return st.content or Vector2.zero, true
end
function G.AbsoluteCanvasSize(st) if st.class == "ScrollingFrame" then resolve(); return Vector2.new(max(st.canvasW or 0, st.w or 0), max(st.canvasH or 0, st.h or 0)), true end return end
function G.AbsoluteWindowSize(st) if st.class == "ScrollingFrame" then resolve(); return Vector2.new(st.w or 0, st.h or 0), true end return end
function G.IsLoaded(st) if st.info.isa.ImageLabel or st.info.isa.ImageButton then return true, true end return end

-- ===== what changed =====
local function guiAbove(st: any): any
	while st and not st.gui do st = st.parent end
	return st
end
local PLACE = { Position = true, Size = true, AnchorPoint = true, AutomaticSize = true, SizeConstraint = true, Visible = true, LayoutOrder = true }
local WORDS = { Text = true, TextSize = true, FontFace = true, LineHeight = true, RichText = true, TextWrapped = true }
local renaming = false
function R.onProp(st: any, key: string, v: any)
	if key == "Font" and v and st.info.props.TextSize then
		if not renaming then st.self.FontFace = T.Font.fromEnum(v) end
		return
	end
	if not st.live then return end
	if st.gui then
		if PLACE[key] then
			flag(st)
			if key == "Visible" then geo[st] = true end
		elseif key == "Rotation" then
			gen += 1
			geo[st] = true
			return
		elseif key == "ZIndex" then
			geo[st] = true
			return
		elseif key == "CanvasPosition" then
			gen += 1
			look[st] = true
			for _, c in st.children do if c.gui then geo[c] = true end end
			return
		elseif key == "CanvasSize" or key == "AutomaticCanvasSize" then
			st.dkids = true
			dirty[st] = true
			look[st] = true
		elseif key == "Interactable" or key == "Name" then
			return
		else
			look[st] = true
			if WORDS[key] and get(st, "AutomaticSize") ~= NONE then flag(st) end
		end
	elseif st.info.isa.UIBase then
		local owner = guiAbove(st)
		if owner then look[owner] = true end
		local p = st.parent
		if p and (st.info.isa.UILayout or st.info.isa.UIConstraint or st.class == "UIPadding" or st.class == "UIScale" or st.class == "UIFlexItem") then
			if p.gui then
				if st.class ~= "UIFlexItem" then p.dkids = true end
				flag(p)
			else
				dirty[p] = true
			end
		end
	elseif st.info.isa.LayerCollector then
		geo[st] = true
		dirty[st] = true
	end
end

local function wake(st: any, depth: number)
	st.live, st.depth = true, depth
	if st.gui then
		dirty[st], geo[st], look[st] = true, true, true
		st.pw = nil
	elseif st.info.isa.LayerCollector then
		dirty[st], geo[st] = true, true
	end
	for _, c in st.children do wake(c, depth + 1) end
end
local function sleep(st: any)
	st.live = false
	if st.gui or st.info.isa.LayerCollector then table.insert(gone, st.id) end
	dirty[st], geo[st], look[st] = nil, nil, nil
	for _, c in st.children do sleep(c) end
end
function R.onAttach(st: any, parent: any)
	if st.info.isa.UIBase then
		parent.comp = parent.comp or {}
		local list = parent.comp[st.class]
		if not list then
			list = {}
			parent.comp[st.class] = list
		end
		table.insert(list, st)
	end
	if parent.live or parent.self == R.playerGui and st.class == "ScreenGui" then
		wake(st, (parent.depth or 0) + 1)
		if st.gui then flag(st) elseif st.info.isa.UIBase then R.onProp(st, "Enabled") end
	end
end
function R.onDetach(st: any, parent: any)
	if st.info.isa.UIBase then
		local list = parent.comp and parent.comp[st.class]
		local at = list and table.find(list, st)
		if at then
			table.remove(list, at)
			if #list == 0 then parent.comp[st.class] = nil end
		end
	end
	if st.live then
		if st.info.isa.UIBase then
			local owner = guiAbove(parent)
			if owner then
				look[owner] = true
				owner.dkids = true
				flag(owner)
			end
		elseif st.gui then
			flag(st)
		end
		sleep(st)
	end
end

local ABS = { ["\0AbsolutePosition"] = "AbsolutePosition", ["\0AbsoluteSize"] = "AbsoluteSize", ["\0AbsoluteRotation"] = "AbsoluteRotation", ["\0TextBounds"] = "TextBounds", ["\0TextFits"] = "TextFits", ["\0AbsoluteCanvasSize"] = "AbsoluteCanvasSize", ["\0AbsoluteWindowSize"] = "AbsoluteWindowSize", ["\0AbsoluteContentSize"] = "AbsoluteContentSize" }
function R.onListen(st: any, key: string, n: number)
	local name = ABS[key]
	if not name then return end
	st.watch = st.watch or {}
	st.watch[name] = if n > 0 then st.watch[name] or false else nil
	watching[st] = if next(st.watch) ~= nil then 1 else nil
end
-- Tells the code that listens what moved, until nothing moves any more
local function tell()
	for _ = 1, 6 do
		resolve()
		local list = {}
		for st in watching do
			if st.live then
				for name, last in st.watch do
					local v = G[name](st)
					if last ~= v and not (last and type(v) ~= "number" and last == v) then
						st.watch[name] = v
						table.insert(list, { st, name })
					end
				end
			end
		end
		for _, l in R.late do table.insert(list, l) end
		R.late = {}
		if #list == 0 then return end
		for _, l in list do R.changed(l[1], l[2]) end
		R.runDeferred()
	end
end
R.tell = tell

function R.resize(w: number, h: number, inset: number)
	R.view.w, R.view.h, R.view.inset = w, h, inset
	gen += 1
	stateOf(R.camera).props.ViewportSize = Vector2.new(w, h)
	R.changed(stateOf(R.camera), "ViewportSize")
	for _, c in stateOf(R.playerGui).children do
		if c.live then
			dirty[c], geo[c] = true, true
			for _, k in c.children do if k.gui then k.pw = nil end end
		end
	end
end

-- ===== the page =====
local f = string.format
local function n(v: number): string
	return if v == floor(v) then f("%d", v) else (string.gsub(f("%.3f", v), "%.?0+$", ""))
end
local function rgb(c: any): string
	return f("%d,%d,%d", math.round(math.clamp(c.R, 0, 1) * 255), math.round(math.clamp(c.G, 0, 1) * 255), math.round(math.clamp(c.B, 0, 1) * 255))
end
local function alpha(t: number): string return n(math.clamp(1 - t, 0, 1)) end
local function udim(u: any, s: number): string return `[{n(u.Scale)},{n(u.Offset * s)}]` end
local function gradient(g: any): string
	local stops, clear = {}, {}
	for _, k in get(g, "Color").Keypoints do table.insert(stops, `[{f("%.5g", k.Time)},"{rgb(k.Value)}"]`) end
	for _, k in get(g, "Transparency").Keypoints do table.insert(clear, `[{f("%.5g", k.Time)},{alpha(k.Value)}]`) end
	local o = get(g, "Offset")
	return `\{"c":[{table.concat(stops, ",")}],"a":[{table.concat(clear, ",")}],"r":{n(get(g, "Rotation"))},"o":[{f("%.5g", o.X)},{f("%.5g", o.Y)}],"k":"{get(g, "Type").Name}","s":{n(get(g, "Scale"))},"m":"{get(g, "TileMode").Name}"}`
end
local function grad(st: any): string
	local g = comp(st, "UIGradient")
	return if g and get(g, "Enabled") then `,"g":{gradient(g)}` else ""
end
local function strokes(st: any, forText: boolean): string
	local list = {}
	for _, s in st.comp and st.comp.UIStroke or {} do
		local onText = st.info.props.TextSize ~= nil and get(s, "ApplyStrokeMode").Name == "Contextual"
		if get(s, "Enabled") and onText == forText and get(s, "Transparency") < 1 then
			local k = get(s, "Thickness")
			local scaled = get(s, "StrokeSizingMode").Name == "ScaledSize"
			k = if scaled then k * (if forText then drawnSize(st) else min(st.w, st.h)) else k * st.cs
			local o = get(s, "BorderOffset")
			table.insert(list, `\{"w":{n(k)},"c":"{rgb(get(s, "Color"))}","a":{alpha(get(s, "Transparency"))},"p":"{get(s, "BorderStrokePosition").Name}","o":{n(o.Scale * min(st.w, st.h) + o.Offset * st.cs)},"j":"{get(s, "LineJoinMode").Name}"{grad(s)}}`)
		end
	end
	return "[" .. table.concat(list, ",") .. "]"
end
local function shadows(st: any): string
	local list = {}
	for _, s in st.comp and st.comp.UIShadow or {} do
		if get(s, "Enabled") then
			local o, sp = get(s, "Offset"), get(s, "Spread")
			local side = min(st.w, st.h)
			local b = get(s, "BlurRadius")
			table.insert(list, `\{"m":"{get(s, "Mode").Name}","x":{n(o.X.Scale * st.w + o.X.Offset * st.cs)},"y":{n(o.Y.Scale * st.h + o.Y.Offset * st.cs)},"b":{n(b.Scale * side + b.Offset * st.cs)},"s":{n(sp.X.Scale * st.w + sp.X.Offset * st.cs)},"c":"{rgb(get(s, "Color"))}","a":{alpha(get(s, "Transparency"))},"i":{tostring(get(s, "Inset"))}}`)
		end
	end
	return "[" .. table.concat(list, ",") .. "]"
end
local function lookOf(st: any): string
	local out = { `"k":"{st.class}"` }
	local function add(s: string) table.insert(out, s) end
	local bt = get(st, "BackgroundTransparency")
	if bt < 1 then add(`"bg":["{rgb(get(st, "BackgroundColor3"))}",{alpha(bt)}]`) end
	local corner = comp(st, "UICorner")
	if corner then
		local all = get(corner, "CornerRadius")
		local function one(key: string) return udim(corner.props[key] or all, st.cs) end
		add(`"rad":[{one("TopLeftRadius")},{one("TopRightRadius")},{one("BottomRightRadius")},{one("BottomLeftRadius")}]`)
	end
	local border = get(st, "BorderSizePixel")
	if border > 0 and bt < 1 and not corner and not comp(st, "UIStroke") then add(`"bd":[{border},"{rgb(get(st, "BorderColor3"))}"]`) end
	if st.comp then
		if st.comp.UIStroke then add(`"st":{strokes(st, false)}`) end
		if st.comp.UIShadow then add(`"sh":{shadows(st)}`) end
	end
	local g = grad(st)
	if g ~= "" then add(string.sub(g, 2)) end
	if get(st, "ClipsDescendants") then add('"clip":1') end
	if st.info.isa.GuiButton then add('"btn":1') end
	if st.info.props.ImageRectSize and get(st, "Image") ~= "" and get(st, "ImageTransparency") < 1 then
		local o, z = get(st, "ImageRectOffset"), get(st, "ImageRectSize")
		local sc = get(st, "SliceCenter")
		local tile = get(st, "TileSize")
		add(`"img":\{"id":{R.quote(get(st, "Image"))},"c":"{rgb(get(st, "ImageColor3"))}","a":{alpha(get(st, "ImageTransparency"))},"f":"{get(st, "ScaleType").Name}","o":[{n(o.X)},{n(o.Y)}],"z":[{n(z.X)},{n(z.Y)}],"sc":[{n(sc.Min.X)},{n(sc.Min.Y)},{n(sc.Max.X)},{n(sc.Max.Y)}],"ss":{n(get(st, "SliceScale") * st.cs)},"t":[{udim(tile.X, st.cs)},{udim(tile.Y, st.cs)}],"px":{tostring(get(st, "ResampleMode").Name == "Pixelated")}}`)
	end
	if st.info.props.TextSize and get(st, "Text") ~= "" and get(st, "TextTransparency") < 1 or st.info.props.TextSize and get(st, "Text") ~= "" and st.comp and st.comp.UIStroke then
		local l, t, r, b = padOf(st)
		add(`"tx":\{"t":{R.quote(get(st, "Text"))},"f":"{fontKey(get(st, "FontFace"))}","s":{n(drawnSize(st))},"c":"{rgb(get(st, "TextColor3"))}","a":{alpha(get(st, "TextTransparency"))},"x":"{get(st, "TextXAlignment").Name}","y":"{get(st, "TextYAlignment").Name}","w":{tostring(get(st, "TextWrapped") or get(st, "TextScaled"))},"lh":{n(get(st, "LineHeight"))},"r":{tostring(get(st, "RichText"))},"tr":"{get(st, "TextTruncate").Name}","p":[{n(l)},{n(t)},{n(r)},{n(b)}],"m":{n(get(st, "MaxVisibleGraphemes"))},"st":{strokes(st, true)}}`)
	end
	if st.class == "CanvasGroup" then add(`"grp":{alpha(get(st, "GroupTransparency"))},"grc":"{rgb(get(st, "GroupColor3"))}"`) end
	if st.class == "ScrollingFrame" then
		local c = get(st, "CanvasPosition")
		add(`"bar":\{"t":{n(get(st, "ScrollBarThickness"))},"c":"{rgb(get(st, "ScrollBarImageColor3"))}","a":{alpha(get(st, "ScrollBarImageTransparency"))},"x":{n(c.X)},"y":{n(c.Y)},"w":{n(st.canvasW or 0)},"h":{n(st.canvasH or 0)}}`)
	end
	if st.class == "ViewportFrame" then add('"vp":1') end
	return "{" .. table.concat(out, ",") .. "}"
end
function R.flush(): string
	resolve()
	local out = {}
	for st in geo do
		if st.live and not st.gui then
			table.insert(out, f('{"i":%d,"p":0,"s":%d,"z":%d,"x":0,"y":%s,"w":%s,"h":%s,"v":%s}', st.id, st.arrival or 0, get(st, "DisplayOrder"), n(if get(st, "IgnoreGuiInset") then 0 else R.view.inset), n(R.view.w), n(R.view.h - (if get(st, "IgnoreGuiInset") then 0 else R.view.inset)), tostring(get(st, "Enabled"))))
		elseif st.live then
			local p = boxed(st)
			local sx, sy = scrollOf(p)
			table.insert(out, f('{"i":%d,"p":%d,"s":%d,"z":%d,"x":%s,"y":%s,"w":%s,"h":%s,"r":%s,"v":%s%s}', st.id, p.id, st.arrival or 0, get(st, "ZIndex"), n((st.lx or 0) - sx), n((st.ly or 0) - sy), n(st.w or 0), n(st.h or 0), n(get(st, "Rotation")), tostring(get(st, "Visible")),
				if look[st] then `,"l":{lookOf(st)}` else ""))
		end
		look[st] = nil
	end
	for st in look do
		if st.live and st.gui then table.insert(out, `\{"i":{st.id},"l":{lookOf(st)}}`) end
	end
	geo, look = {}, {}
	local dead = gone
	gone = {}
	if #out == 0 and #dead == 0 then return "" end
	return `\{"g":[{table.concat(dead, ",")}],"n":[{table.concat(out, ",")}]}`
end
