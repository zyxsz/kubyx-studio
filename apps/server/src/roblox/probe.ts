import { quote } from "./luau";

// What a playtest asks the running game, so it never has to guess: which part of a condition is false, whether anything still
// happens on the screen, and which button a click would hit.

const DECODE = (value: unknown) =>
	`game:GetService("HttpService"):JSONDecode(${quote(JSON.stringify(value))})`;

/** "a and b" as its parts, or nothing when it can't be split safely. */
export function partsOf(condition: string): string[] {
	if (
		/\breturn\b|\bfunction\b|\bif\b|\bor\b|["'`]/.test(blankStrings(condition))
	)
		return [];
	const parts: string[] = [];
	let depth = 0;
	let from = 0;
	const plain = blankStrings(condition);
	for (let at = 0; at < plain.length; at++) {
		const sign = plain[at] ?? "";
		if ("([{".includes(sign)) depth += 1;
		else if (")]}".includes(sign)) depth -= 1;
		else if (depth === 0 && /^\sand\s/.test(plain.slice(at, at + 5))) {
			parts.push(condition.slice(from, at).trim());
			from = at + 5;
			at += 4;
		}
	}
	parts.push(condition.slice(from).trim());
	return parts.length > 1 && parts.every(Boolean) ? parts : [];
}

/** Words in quotes say nothing about how it's built. What's inside becomes spaces, with nothing moved. */
const blankStrings = (text: string) =>
	text.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, (one) =>
		" ".repeat(one.length),
	);

export type Probe = {
	is: "yes" | "no" | "error";
	/** What it is instead, or the error. */
	value: string;
	/** For a condition with "and": what isn't true yet. */
	missing: string[];
};

const body = (condition: string) =>
	/\breturn\b/.test(condition) ? condition : `return ${condition}`;

/** Whether something is true right now, and if not, what about it isn't. */
export const probeLuau = (condition: string) => `
local function try(run)
	local ok, value = pcall(run)
	local text = tostring(value)
	if ok and typeof(value) == "Instance" then text = value:GetFullName() end
	return ok, ok and value, string.sub(text, 1, 200)
end
local ok, value, text = try(function() ${body(condition)}
end)
local missing = {}
if not (ok and value) then
${partsOf(condition)
	.map(
		(part) => `	do
		local ok, value, text = try(function() return ${part}
		end)
		if not (ok and value) then table.insert(missing, ${quote(part)} .. " is " .. text) end
	end`,
	)
	.join("\n")}
end
return game:GetService("HttpService"):JSONEncode({ is = ok and (value and "yes" or "no") or "error", value = text, missing = missing })`;

export function readProbe(text: string): Probe {
	try {
		const found = JSON.parse(text) as Probe;
		// Luau writes an empty list as an empty object or list.
		return {
			...found,
			missing: Array.isArray(found.missing) ? found.missing : [],
		};
	} catch {
		return { is: "error", value: text.trim().slice(0, 300), missing: [] };
	}
}

/**
 * What a player would see change: words on the screen without their numbers, how many things are shown, and where the character
 * is. The same twice in a row means that nothing happens.
 */
export const stirLuau = `
local player = game:GetService("Players").LocalPlayer
local gui = player and player:FindFirstChild("PlayerGui")
local shown, words = 0, {}
if gui then
	for _, screen in gui:GetChildren() do
		if screen:IsA("ScreenGui") and screen.Enabled then
			for _, item in screen:GetDescendants() do
				if item:IsA("GuiObject") and item.Visible then
					shown += 1
					if #words < 150 and (item:IsA("TextLabel") or item:IsA("TextButton")) and item.Text ~= "" then
						table.insert(words, (string.gsub(string.sub(item.Text, 1, 40), "%d", "")))
					end
				end
			end
		end
	end
end
local root = player and player.Character and player.Character:FindFirstChild("HumanoidRootPart")
local at = root and string.format("%d %d %d", root.Position.X, root.Position.Y, root.Position.Z) or "none"
return shown .. "|" .. at .. "|" .. #workspace:GetChildren() .. "|" .. table.concat(words, ",")`;

/** What a click is meant for: a place on the screen, a button's path, or the words on it. */
export type Aim =
	{ x: number; y: number } | { path: string } | { words: string };

export function toAim(on: string): Aim {
	const [x, y] = on.split(",").map(Number);
	if (
		/^[\d\s.,-]+$/.test(on) &&
		x !== undefined &&
		y !== undefined &&
		Number.isFinite(x) &&
		Number.isFinite(y)
	) {
		return { x, y };
	}
	return /^(game\.|Players\.|LocalPlayer\.)|\bPlayerGui\./.test(on)
		? { path: on }
		: { words: on.replace(/^["“]|["”]$/g, "") };
}

export type Aimed = {
	/** `world` is a place without any button. */
	is: "ready" | "missing" | "hidden" | "covered" | "off" | "world";
	x?: number;
	y?: number;
	name?: string;
	/** What lies over it. */
	by?: string;
	/** Buttons that could be pressed instead. */
	near: string[];
};

/** Finds a button that a player could press right now, and listens whether it reacts. */
export const aimLuau = (aim: Aim) => `
local aim = ${DECODE(aim)}
local gui = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui", 5)
if not gui then return '{"is":"missing","near":[]}' end
local function isShown(item)
	local at = item
	while at and at ~= gui do
		if at:IsA("GuiObject") and not at.Visible then return false end
		if at:IsA("LayerCollector") and not at.Enabled then return false end
		at = at.Parent
	end
	return at == gui and item.AbsoluteSize.X > 1 and item.AbsoluteSize.Y > 1
end
local function middle(item) return item.AbsolutePosition + item.AbsoluteSize / 2 end
local function wordsOf(item)
	if item:IsA("TextButton") and item.Text ~= "" then return item.Text end
	for _, child in item:GetDescendants() do
		if child:IsA("TextLabel") and child.Text ~= "" and child.Visible then return child.Text end
	end
	return ""
end
local function name(item)
	local words = wordsOf(item)
	return if words ~= "" then item.Name .. " “" .. string.sub(words, 1, 40) .. "”" else item.Name
end
local view = workspace.CurrentCamera.ViewportSize
local buttons = {}
for _, item in gui:GetDescendants() do
	if item:IsA("GuiButton") then table.insert(buttons, item) end
end
local near = {}
for _, item in buttons do
	local at = middle(item)
	if #near < 10 and isShown(item) and at.X > 0 and at.Y > 0 and at.X < view.X and at.Y < view.Y + 60 then
		table.insert(near, string.format("%s at %d, %d", name(item), at.X, at.Y))
	end
end
local function answer(is, more)
	local out = more or {}
	out.is = is
	out.near = near
	return game:GetService("HttpService"):JSONEncode(out)
end
local function top(x, y)
	for _, item in gui:GetGuiObjectsAtPosition(x, y) do
		if item:IsA("GuiButton") or item.Active then return item end
	end
	return nil
end
local target
if aim.x then
	target = top(aim.x, aim.y)
	while target and not target:IsA("GuiButton") do target = target:FindFirstAncestorWhichIsA("GuiButton") end
	if not target then return answer("world", { x = aim.x, y = aim.y }) end
else
	local fits = {}
	for _, item in buttons do
		if aim.path then
			local wanted = string.match(aim.path, "PlayerGui%.(.+)$") or aim.path
			local full = item:GetFullName()
			if string.sub(full, -#wanted) == wanted then table.insert(fits, item) end
		elseif string.lower(wordsOf(item)) == string.lower(aim.words) or item.Name == aim.words then
			table.insert(fits, 1, item)
		elseif string.find(string.lower(wordsOf(item)), string.lower(aim.words), 1, true) then
			table.insert(fits, item)
		end
	end
	for _, item in fits do
		if isShown(item) then target = item break end
	end
	if not target then return answer(#fits > 0 and "hidden" or "missing") end
end
local at = if aim.x then Vector2.new(aim.x, aim.y) else middle(target)
local about = { x = at.X, y = at.Y, name = name(target) }
local over = top(at.X, at.Y)
if over and over ~= target and not over:IsDescendantOf(target) and not target:IsDescendantOf(over) then
	about.by = over:GetFullName()
	return answer("covered", about)
end
if not target.Active or not target.Interactable then return answer("off", about) end
shared.KubyxPressed = false
if shared.KubyxPress then shared.KubyxPress:Disconnect() end
shared.KubyxPress = target.Activated:Connect(function() shared.KubyxPressed = true end)
return answer("ready", about)`;

/** Whether the button from before reacted. A button that's gone did too. */
export const pressedLuau = `
for _ = 1, 10 do
	if shared.KubyxPressed then break end
	task.wait(0.05)
end
if shared.KubyxPress then shared.KubyxPress:Disconnect() shared.KubyxPress = nil end
return shared.KubyxPressed and "yes" or "no"`;

export function readAimed(text: string): Aimed {
	try {
		const found = JSON.parse(text) as Aimed;
		return { ...found, near: Array.isArray(found.near) ? found.near : [] };
	} catch {
		throw new Error(text.trim().slice(0, 400) || "The screen didn't answer.");
	}
}

/** Says where a script can't be read, without running any of it. */
export const compileLuau = (code: string) => `
local source = ${quote(code)}
local ok, run, problem = pcall(function() return loadstring(source) end)
if ok and run then return "ok" end
if ok and problem then return "problem " .. tostring(problem) end
return "unknown"`;

/** Paths a script writes out in full, such as game.ReplicatedStorage.Shared.Pets. Only the ones that begin in a service. */
export function pathsIn(code: string): string[] {
	const found = code
		.replace(/--[^\n]*/g, "")
		.replace(/game:GetService\(\s*["'](\w+)["']\s*\)/g, "game.$1")
		.matchAll(
			/\bgame\.((?:ReplicatedStorage|ReplicatedFirst|ServerStorage|ServerScriptService|StarterGui|StarterPlayer)(?:\.[A-Za-z_]\w*)+)/g,
		);
	return [...new Set([...found].map(([, path = ""]) => path))].slice(0, 40);
}

/** Which of these paths aren't in the place. What lies in a module or is a property counts as there. */
export const pathsLuau = (paths: string[]) => `
local out = {}
for _, path in ${DECODE(paths)} do
	local names = string.split(path, ".")
	local at = game:GetService(names[1])
	for index = 2, #names do
		local child = at:FindFirstChild(names[index])
		if not child then
			local isProperty = pcall(function() return (at :: any)[names[index]] end)
			if not isProperty then table.insert(out, path .. " (nothing called “" .. names[index] .. "” in " .. at:GetFullName() .. ")") end
			break
		end
		at = child
	end
end
return table.concat(out, "\\n")`;
