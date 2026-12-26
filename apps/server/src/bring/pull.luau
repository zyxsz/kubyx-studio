-- Reads a whole game out of Studio for the app. The answer of one call is short, so what's found is kept in `shared`
-- and handed over in pieces. Nothing in the place changes. `args` comes from the app.
local Http = game:GetService("HttpService")
local Encoding = game:GetService("EncodingService")
local Serialization = game:GetService("SerializationService")
local SERVICES = {
	"Workspace",
	"Lighting",
	"MaterialService",
	"ReplicatedFirst",
	"ReplicatedStorage",
	"ServerScriptService",
	"ServerStorage",
	"StarterGui",
	"StarterPack",
	"StarterPlayer",
	"Teams",
	"SoundService",
	"TextChatService",
	"LocalizationService",
}

local kept = shared.kubyxPull or {}
shared.kubyxPull = kept

local function clean(text: string): string
	return if utf8.len(text) then text else (string.gsub(text, "[\128-\255]", "?"))
end

-- What a value is, so it can be written down and set again.
local function plain(value: any): any
	local kind = typeof(value)
	if kind == "number" then
		if value ~= value or math.abs(value) == math.huge then return nil end
		return { "number", value }
	elseif kind == "boolean" then return { kind, value }
	elseif kind == "string" then return { kind, clean(value) }
	elseif kind == "EnumItem" then return { kind, tostring(value.EnumType), value.Name }
	elseif kind == "Color3" then return { kind, value.R, value.G, value.B }
	elseif kind == "Vector3" then return { kind, value.X, value.Y, value.Z }
	elseif kind == "Vector2" then return { kind, value.X, value.Y }
	end
	return nil
end

-- The settings of the services themselves, which belong to no model file.
local function settingsOf(service: Instance)
	local found = {}
	local ok, properties = pcall(function()
		return game:GetService("ReflectionService"):GetPropertiesOfClass(service.ClassName)
	end)
	if not ok then return found end
	for _, property in properties do
		local name = property.Name
		if name ~= "Name" and name ~= "Archivable" and name ~= "InsertPoint" then
			local isRead, value = pcall(function() return (service :: any)[name] end)
			local text = if isRead then plain(value) else nil
			if text then found[name] = text end
		end
	end
	return found
end

local function isOwn(service: Instance, child: Instance): boolean
	return not (service == workspace and (child:IsA("Terrain") or child:IsA("Camera")))
end

-- Every place has these two, and they can't be made or moved.
local function isFixed(child: Instance): boolean
	return child.ClassName == "StarterPlayerScripts" or child.ClassName == "StarterCharacterScripts"
end

local function keep(data: buffer)
	kept.data = data
	return tostring(buffer.len(data))
end

if args.do_ == "scripts" then
	local scripts, sources, remotes, counts, outline = {}, {}, {}, {}, {}
	local settings, most = {}, 4000
	local function look(item: Instance, path: { string })
		for _, child in item:GetChildren() do
			local own = table.clone(path)
			table.insert(own, clean(child.Name))
			if child:IsA("LuaSourceContainer") then
				local isRead, source = pcall(function() return (child :: any).Source end)
				source = if isRead then source else ""
				table.insert(sources, source)
				table.insert(scripts, {
					path = own,
					class = child.ClassName,
					bytes = #source,
					isRead = isRead,
					isOff = if child:IsA("BaseScript") then not child.Enabled else nil,
					runs = if child.ClassName == "Script" then (child :: any).RunContext.Name else nil,
					inside = item.ClassName,
					tags = if #child:GetTags() > 0 then child:GetTags() else nil,
				})
			elseif child:IsA("BaseRemoteEvent") or child:IsA("RemoteFunction") or child:IsA("BindableEvent")
				or child:IsA("BindableFunction") then
				table.insert(remotes, { path = own, class = child.ClassName })
			end
			look(child, own)
		end
	end
	-- The tree, with things that are alike on one line.
	local function show(item: Instance, level: number)
		if #outline >= most or level > 7 then return end
		local groups, order = {}, {}
		for _, child in item:GetChildren() do
			-- Coin1, Coin2 and so on are alike too.
			local key = child.ClassName .. "\0" .. string.gsub(child.Name, "%d+$", "")
			if not groups[key] then
				groups[key] = { child = child, count = 0 }
				table.insert(order, key)
			end
			groups[key].count += 1
		end
		for _, key in order do
			if #outline >= most then return end
			local group = groups[key]
			local many = #group.child:GetDescendants()
			table.insert(outline, string.rep("  ", level) .. (if group.count > 1 then group.count .. "x " else "")
				.. clean(group.child.Name) .. " (" .. group.child.ClassName .. ")" .. (if many > 0 then ", " .. many .. " inside" else ""))
			show(group.child, level + 1)
		end
	end
	for _, name in SERVICES do
		local isThere, service = pcall(game.GetService, game, name)
		if isThere and service then
			look(service, { name })
			settings[name] = settingsOf(service)
			counts[name] = #service:GetDescendants()
			if counts[name] > 0 then
				table.insert(outline, name)
				show(service, 1)
			end
		end
	end
	local about = Http:JSONEncode({
		name = clean(game.Name),
		placeId = game.PlaceId,
		universeId = game.GameId,
		scripts = scripts,
		remotes = remotes,
		counts = counts,
		settings = settings,
		outline = outline,
		cells = workspace.Terrain:CountCells(),
	})
	local all = buffer.create(4)
	buffer.writeu32(all, 0, #about)
	local whole = buffer.fromstring(buffer.tostring(all) .. about .. table.concat(sources))
	return keep(Encoding:CompressBuffer(whole, Enum.CompressionAlgorithm.Zstd, 6))
elseif args.do_ == "model" then
	-- One model file with everything at these paths. A service gives its children.
	local roots, homes = {}, {}
	for _, path in args.paths do
		if path == "Workspace.Terrain" then
			if workspace.Terrain:CountCells() > 0 then
				table.insert(roots, workspace.Terrain:CopyRegion(workspace.Terrain.MaxExtents))
				table.insert(homes, "Terrain")
			end
			continue
		end
		local at: Instance? = game
		local parts = string.split(path, ".")
		if parts[1] == "game" then table.remove(parts, 1) end
		local index = 1
		while at and index <= #parts do
			local name, last = parts[index], index
			local child: Instance? = nil
			if at == game then
				local isThere, service = pcall(game.GetService, game, name)
				child = if isThere then service else nil
			else
				child = at:FindFirstChild(name)
				-- A name can have dots in it.
				while not child and last < #parts do
					last += 1
					name ..= "." .. parts[last]
					child = at:FindFirstChild(name)
				end
			end
			at = child
			index = last + 1
		end
		if not at or at == game then return "missing " .. path end
		if at.Parent == game then
			for _, child in at:GetChildren() do
				if isFixed(child) then
					for _, inside in child:GetChildren() do
						if inside.Archivable then
							table.insert(roots, inside)
							table.insert(homes, at.ClassName .. "." .. child.Name)
						end
					end
				elseif child.Archivable and isOwn(at, child) then
					table.insert(roots, child)
					table.insert(homes, at.ClassName)
				end
			end
		else
			table.insert(roots, at)
			table.insert(homes, "")
		end
	end
	if #roots == 0 then return "nothing" end
	kept.homes = homes
	return keep(Serialization:SerializeInstancesAsync(roots))
elseif args.do_ == "homes" then
	return Http:JSONEncode(kept.homes or {})
elseif args.do_ == "piece" then
	local size = math.min(args.size, buffer.len(kept.data) - args.from)
	local piece = buffer.create(size)
	buffer.copy(piece, 0, kept.data, args.from, size)
	return buffer.tostring(Encoding:Base64Encode(piece))
elseif args.do_ == "push" then
	-- The other way: a model file comes in, in pieces.
	if args.at == 0 then kept.pushed = buffer.create(args.whole) end
	local piece = Encoding:Base64Decode(buffer.fromstring(args.text))
	buffer.copy(kept.pushed, args.at, piece)
	return "ok"
elseif args.do_ == "fill" then
	-- Makes this empty place the same as the one that was read.
	local roots = Serialization:DeserializeInstancesAsync(kept.pushed)
	kept.pushed = nil
	if #roots ~= #args.homes then return "Only " .. #roots .. " of " .. #args.homes .. " things came in." end
	for name in args.settings do
		local isThere, service = pcall(game.GetService, game, name)
		if isThere and service then
			for _, child in service:GetChildren() do
				if isFixed(child) then child:ClearAllChildren()
				elseif isOwn(service, child) then pcall(function() child.Parent = nil end) end
			end
		end
	end
	for index, root in roots do
		local home = args.homes[index]
		if home == "Terrain" then
			local extents = workspace.Terrain.MaxExtents
			workspace.Terrain:PasteRegion(root :: any, extents.Min, false)
		else
			local isIn = pcall(function()
				local parts = string.split(home, ".")
				local parent: Instance = game:GetService(parts[1])
				root.Parent = if parts[2] then parent:WaitForChild(parts[2], 5) else parent
			end)
			if not isIn then warn("Couldn't move " .. root.Name .. " into " .. home) end
		end
		if index % 200 == 0 then task.wait() end
	end
	local function real(value: any): any
		local kind = value[1]
		if kind == "EnumItem" then
			for _, item in (Enum :: any)[string.gsub(value[2], "^Enum%.", "")]:GetEnumItems() do
				if item.Name == value[3] then return item end
			end
			return nil
		elseif kind == "Color3" then return Color3.new(value[2], value[3], value[4])
		elseif kind == "Vector3" then return Vector3.new(value[2], value[3], value[4])
		elseif kind == "Vector2" then return Vector2.new(value[2], value[3])
		end
		return value[2]
	end
	for name, properties in args.settings do
		local isThere, service = pcall(game.GetService, game, name)
		if isThere and service then
			for property, value in properties do
				-- Most of them can't be set, or are the same already.
				pcall(function() (service :: any)[property] = real(value) end)
			end
		end
	end
	return "ok"
elseif args.do_ == "forget" then
	shared.kubyxPull = nil
	return "ok"
end
return "unknown"
