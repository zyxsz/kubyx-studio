// Luau that the app runs in Studio for its tools. Answers are short, because an agent reads every word.

/** A value inside Luau source, whatever the text has in it. */
export const quote = (text: string) =>
	`"${text
		.replaceAll("\\", "\\\\")
		.replaceAll('"', '\\"')
		.replaceAll("\n", "\\n")
		.replaceAll("\r", "\\r")
		.replaceAll("\0", "\\0")}"`;

/** Finds "Workspace.Shop.Door", also when it begins with "game." or with the player's own things. */
const FIND = `
local function find(path)
	local parts = string.split(path, ".")
	local at = game
	if parts[1] == "game" then table.remove(parts, 1) end
	if parts[1] == "LocalPlayer" then
		at = game:GetService("Players").LocalPlayer
		table.remove(parts, 1)
	end
	local index = 1
	while index <= #parts do
		local name = parts[index]
		local child = at and at:FindFirstChild(name)
		if not child and at == game then
			local ok, service = pcall(game.GetService, game, name == "workspace" and "Workspace" or name)
			child = ok and service or nil
		end
		-- A name can have dots in it.
		local last = index
		while not child and last < #parts do
			last += 1
			name ..= "." .. parts[last]
			child = at and at:FindFirstChild(name)
		end
		if not child then return nil, at, parts[index] end
		at = child
		index = last + 1
	end
	return at
end
local function missing(path, at, name)
	local near = {}
	if at then
		for _, child in at:GetChildren() do
			if #near < 12 then table.insert(near, child.Name) end
		end
	end
	return "There's no \\"" .. tostring(name) .. "\\" in " .. (at and at:GetFullName() or "game") .. ". It has: " .. table.concat(near, ", ")
end
`;

export type LookInput = {
	path?: string;
	find?: string;
	class?: string;
	depth?: number;
	limit?: number;
};

const SERVICES = `{ "Workspace", "Players", "Lighting", "ReplicatedStorage", "ReplicatedFirst", "ServerScriptService", "ServerStorage", "StarterGui", "StarterPack", "StarterPlayer", "SoundService", "Teams" }`;

/** Shows a part of the game's tree, or searches it. Children that are alike share one line. */
export const lookLuau = ({
	path = "game",
	find = "",
	class: className = "",
	depth = 2,
	limit = 80,
}: LookInput) => `${FIND}
local root, at, name = find(${quote(path)})
if not root then return missing(${quote(path)}, at, name) end
local limit, count, lines = ${limit}, 0, {}
local function add(line)
	count += 1
	if count <= limit then table.insert(lines, line) end
end
local function about(item)
	local text = item.Name .. " (" .. item.ClassName .. ")"
	if item:IsA("BasePart") then
		local p, s = item.Position, item.Size
		text ..= string.format(" at %.1f, %.1f, %.1f size %.1f, %.1f, %.1f", p.X, p.Y, p.Z, s.X, s.Y, s.Z)
	elseif item:IsA("Model") and item ~= workspace then
		local ok, pivot = pcall(item.GetPivot, item)
		if ok then text ..= string.format(" at %.1f, %.1f, %.1f", pivot.X, pivot.Y, pivot.Z) end
	elseif item:IsA("ValueBase") then
		text ..= " = " .. tostring(item.Value)
	elseif item:IsA("TextLabel") or item:IsA("TextButton") or item:IsA("TextBox") then
		text ..= " says \\"" .. string.sub(item.Text, 1, 60) .. "\\""
	end
	local inside = #item:GetChildren()
	if inside > 0 then text ..= ", " .. inside .. " inside" end
	return text
end
local wanted, class = string.lower(${quote(find)}), ${quote(className)}
if wanted ~= "" or class ~= "" then
	local function search(from)
		for _, item in from:GetDescendants() do
			local ok, isMatch = pcall(function()
				return (wanted == "" or string.find(string.lower(item.Name), wanted, 1, true) ~= nil)
					and (class == "" or item.ClassName == class or item:IsA(class))
			end)
			if ok and isMatch then add(item:GetFullName() .. " | " .. about(item)) end
		end
	end
	if root == game then
		for _, service in ${SERVICES} do search(game:GetService(service)) end
	else search(root) end
	if count == 0 then return "Nothing found." end
else
	local function show(item, level)
		local groups, order = {}, {}
		local children = item == game and {} or item:GetChildren()
		if item == game then
			for _, service in ${SERVICES} do table.insert(children, game:GetService(service)) end
		end
		for _, child in children do
			local key = child.ClassName .. "\\0" .. child.Name
			if not groups[key] then
				groups[key] = { child = child, count = 0 }
				table.insert(order, key)
			end
			groups[key].count += 1
		end
		for _, key in order do
			local group = groups[key]
			add(string.rep("  ", level) .. (group.count > 1 and group.count .. "x " or "") .. about(group.child))
			if level + 1 < ${depth} and count < limit then show(group.child, level + 1) end
		end
	end
	if root ~= game then
		add(root:GetFullName() .. " | " .. about(root))
		for key, value in root:GetAttributes() do add("  attribute " .. key .. " = " .. tostring(value)) end
		local tags = root:GetTags()
		if #tags > 0 then add("  tags " .. table.concat(tags, ", ")) end
	end
	show(root, 0)
end
if count > limit then table.insert(lines, "… and " .. (count - limit) .. " more. Look at a smaller part, or raise the limit.") end
return table.concat(lines, "\\n")`;

/** Shows a script in Studio's own editor. */
export const openScriptLuau = (path: string, line: number) => `${FIND}
local item, at, name = find(${quote(path)})
if not item then return missing(${quote(path)}, at, name) end
local editor = game:GetService("ScriptEditorService")
local ok, problem = editor:OpenScriptDocumentAsync(item)
if not ok then return tostring(problem) end
local document = editor:FindScriptDocument(item)
if document then pcall(document.RequestSetSelectionAsync, document, ${line}, 1) end
return "ok"`;

/** Where the camera should stand to see a whole thing, from a little above. */
export const frameLuau = (path: string) => `${FIND}
local item, at, name = find(${quote(path)})
if not item then return missing(${quote(path)}, at, name) end
local frame, size
if item:IsA("Model") then frame, size = item:GetBoundingBox()
elseif item:IsA("BasePart") then frame, size = item.CFrame, item.Size
else
	local low, high
	for _, part in item:GetDescendants() do
		if part:IsA("BasePart") then
			local half = part.Size.Magnitude / 2 * Vector3.one
			low = low and low:Min(part.Position - half) or part.Position - half
			high = high and high:Max(part.Position + half) or part.Position + half
		end
	end
	if not low then return "There's nothing to see in " .. item:GetFullName() .. "." end
	frame, size = CFrame.new((low + high) / 2), high - low
end
local away = math.max(size.Magnitude * 0.95, 6)
local from = frame.Position + Vector3.new(0.62, 0.48, 0.62).Unit * away
return string.format("camera %f %f %f %f %f %f", from.X, from.Y, from.Z, frame.X, frame.Y, frame.Z)`;

/** Whether something is true right now, for steps that wait. Errors count as not yet. */
export const checkLuau = (condition: string) => `
local ok, value = pcall(function() ${/\breturn\b/.test(condition) ? condition : `return ${condition}`} end)
if ok then return value and "yes" or "no" end
return "error " .. tostring(value)`;

/**
 * Gives back what the code prints too, which Studio leaves out. Everything before the code stays on one line, so line
 * numbers in errors are the agent's own.
 */
export const withPrints = (code: string, before = "") =>
	`${before}local said = {} local function say(show, mark) return function(...) show(...) local words = table.pack(...) for at = 1, words.n do words[at] = tostring(words[at]) end table.insert(said, mark .. table.concat(words, " ")) end end local results = table.pack((function(print, warn) ${code}
end)(say(print, ""), say(warn, "warning: ")))
if #said == 0 then return table.unpack(results, 1, results.n) end
for at = 1, results.n do
	local value = results[at]
	local ok, json = pcall(function() return game:GetService("HttpService"):JSONEncode(value) end)
	table.insert(said, "returned " .. (type(value) == "table" and ok and json or tostring(value)))
end
return table.concat(said, "\\n")`;

/** So a change to the map can be undone as one step. */
export const EDIT_POINT = `game:GetService("ChangeHistoryService"):SetWaypoint("Kubyx") `;
