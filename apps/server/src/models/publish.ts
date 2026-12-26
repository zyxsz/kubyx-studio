import type { Plan } from "@kubyx-studio/viewer/plan";
import { quote } from "../roblox/luau";
import { firstClip } from "./motion";

// Puts a model together in Studio. Its meshes are on Roblox by then, each of them once and called m0, m1 and so on. Everything
// else is in the plan: Roblox would lose the materials, the copies and the movement.

/** Studio takes long scripts, but not without an end. */
const AT_ONCE = 700;

/** Where the pieces wait until all of them are there. */
const FOLDER = "KubyxBuilding";

const PRELUDE = `
local storage = game:GetService("ServerStorage")
local http = game:GetService("HttpService")
local function place(spot) return CFrame.new(table.unpack(spot)) end
local function try(run) return pcall(run) end
`;

const withData = (data: unknown, code: string) =>
	`${PRELUDE}local data = http:JSONDecode(${quote(JSON.stringify(data))})\n${code}`;

/** Loads the uploaded meshes and checks that all of them came. */
const LOAD = `
local old = storage:FindFirstChild("${FOLDER}")
if old then old:Destroy() end
local loaded, objects
for attempt = 1, 6 do
	loaded, objects = pcall(function() return game:GetObjects("rbxassetid://" .. data.asset) end)
	if loaded then break end
	task.wait(attempt)
end
if not loaded then error("Studio couldn't load the uploaded meshes: " .. tostring(objects), 0) end
local folder = Instance.new("Folder")
folder.Name = "${FOLDER}"
local forms = Instance.new("Folder")
forms.Name = "Forms"
forms.Parent = folder
local found = {}
local function look(one)
	if one:IsA("MeshPart") and one.Name:match("^m%d+$") then found[one.Name] = one end
	for _, child in one:GetChildren() do look(child) end
end
for _, object in objects do look(object) end
local missing = {}
for index, mesh in data.meshes do
	local form = found["m" .. (index - 1)]
	if form then
		-- Its own turn stays with it. The place in the file says nothing.
		form:SetAttribute("KubyxTurn", form.CFrame.Rotation)
		for _, child in form:GetChildren() do
			if not child:IsA("SurfaceAppearance") then child:Destroy() end
		end
		form.Anchored = true
		form.Massless = false
		local size = Vector3.new(table.unpack(mesh.size))
		local kind = data.solid and "Box" or math.max(size.X, size.Y, size.Z) > 24 and "PreciseConvexDecomposition" or "Hull"
		try(function() form.CollisionFidelity = Enum.CollisionFidelity[kind] end)
		form.Parent = forms
	else
		table.insert(missing, "m" .. (index - 1))
	end
end
if #missing > 0 then
	error("Roblox didn't keep these meshes: " .. table.concat(missing, ", "), 0)
end
local model = Instance.new("Model")
model.Name = data.title
model.Parent = folder
folder.Parent = storage
return "loaded"
`;

const PARTS = `
local folder = storage:FindFirstChild("${FOLDER}")
if not folder then error("The pieces are gone. Publish it again.", 0) end
local model = folder:FindFirstChildOfClass("Model")
local groups = {}
for _, group in model:GetChildren() do if group:IsA("Folder") then groups[group.Name] = group end end
for _, one in data.parts do
	local mesh = data.meshes[one.mesh + 1]
	local look = data.looks[one.look + 1]
	local form = folder.Forms["m" .. one.mesh]
	local part = form:Clone()
	local turn = part:GetAttribute("KubyxTurn")
	part:SetAttribute("KubyxTurn", nil)
	part.Name = one.name
	part.Size = Vector3.new(table.unpack(mesh.size)) * Vector3.new(table.unpack(one.scale))
	part.CFrame = place(one.at) * turn
	part.Color = mesh.hasPicture and Color3.new(1, 1, 1) or Color3.new(table.unpack(look.color))
	part.Material = Enum.Material[look.material]
	part.Transparency = look.transparency
	part.CastShadow = look.castsShadow
	part.CanCollide = data.collides and look.transparency < 0.5
	if look.isThin then try(function() part.DoubleSided = true end) end
	if one.joint then part:SetAttribute("KubyxJoint", one.joint) end
	local parent = model
	if one.group then
		parent = groups[one.group]
		if not parent then
			parent = Instance.new("Folder")
			parent.Name = one.group
			parent.Parent = model
			groups[one.group] = parent
		end
	end
	part.Parent = parent
end
return "placed"
`;

const FINISH = `
local folder = storage:FindFirstChild("${FOLDER}")
if not folder then error("The pieces are gone. Publish it again.", 0) end
local model = folder:FindFirstChildOfClass("Model")
local function helper(name, size, at, parent)
	local part = Instance.new("Part")
	part.Name = name
	part.Size = size
	part.CFrame = at
	part.Transparency = 1
	part.Anchored = true
	part.CanCollide = false
	part.CanQuery = false
	part.CanTouch = false
	part.CastShadow = false
	part.TopSurface = Enum.SurfaceType.Smooth
	part.BottomSurface = Enum.SurfaceType.Smooth
	part.Parent = parent
	return part
end
local function group(name, list, draw)
	if #list == 0 then return end
	local own = Instance.new("Folder")
	own.Name = name
	own.Parent = model
	for _, one in list do draw(one, own) end
end
group("Solids", data.solids, function(one, own)
	local part = helper("Solid", Vector3.new(table.unpack(one.size)), place(one.at), own)
	part.CanCollide = true
	part.CanQuery = true
	if one.isRound then
		part.Shape = Enum.PartType.Cylinder
		part.Size = Vector3.new(one.size[2], one.size[1], one.size[3])
		part.CFrame = place(one.at) * CFrame.Angles(0, 0, math.pi / 2)
	end
end)
group("Lights", data.lights, function(one, own)
	local light = Instance.new("PointLight")
	light.Color = Color3.new(table.unpack(one.color))
	light.Range = math.min(60, one.range)
	light.Brightness = one.brightness
	light.Parent = helper("Light", Vector3.one * 0.2, place(one.at), own)
end)
for _, at in data.spawns do
	-- Only a mark: the game may have its own way to let players in.
	helper("Spawn", Vector3.new(4, 1, 4), place(at), model)
end

local pivot = CFrame.identity
if #data.joints > 0 then
	local root = helper("Root", Vector3.one, CFrame.identity, model)
	local holders = {}
	for index, joint in data.joints do
		holders[index] = helper(joint.name, Vector3.one * 0.2, place(joint.at), model)
	end
	for index, joint in data.joints do
		local above = joint.parent and holders[joint.parent + 1] or root
		local motor = Instance.new("Motor6D")
		motor.Name = holders[index].Name
		motor.Part0 = above
		motor.Part1 = holders[index]
		motor.C0 = above.CFrame:ToObjectSpace(holders[index].CFrame)
		motor.Parent = above
		holders[index].Anchored = false
	end
	for _, part in model:GetDescendants() do
		if part:IsA("MeshPart") then
			local joint = part:GetAttribute("KubyxJoint")
			part:SetAttribute("KubyxJoint", nil)
			local weld = Instance.new("WeldConstraint")
			weld.Part0 = joint and holders[joint + 1] or root
			weld.Part1 = part
			weld.Parent = part
			part.Anchored = false
			part.Massless = true
		end
	end
	model.PrimaryPart = root
	-- A script moves them, and it has to find all of them.
	model.ModelStreamingMode = Enum.ModelStreamingMode.Atomic
	if data.motion then model:SetAttribute("Motion", data.motion) end
	if data.playing then model:SetAttribute("Playing", data.playing) end
end

-- One that was published before gives its place, its name and where it belongs to the new one.
local before
for _, one in game:GetService("CollectionService"):GetTagged("KubyxModel") do
	if one:GetAttribute("KubyxModel") == data.id and one:IsDescendantOf(workspace) then before = one break end
end
model.WorldPivot = pivot
model:SetAttribute("KubyxModel", data.id)
game:GetService("CollectionService"):AddTag(model, "KubyxModel")
if data.at then model:PivotTo(CFrame.new(table.unpack(data.at)))
elseif before then model:PivotTo(before:GetPivot()) end
if before then
	model.Name = before.Name
	-- What the game told the old one goes on.
	for name, value in before:GetAttributes() do
		if name ~= "Motion" and (name ~= "Playing" or data.motion) then model:SetAttribute(name, value) end
	end
	for _, tag in before:GetTags() do model:AddTag(tag) end
end
model.Parent = before and before.Parent or workspace
if before then before:Destroy() end
folder:Destroy()
return model:GetFullName()
`;

export const CLEAN = `${PRELUDE}local left = storage:FindFirstChild("${FOLDER}") if left then left:Destroy() end`;

/** "Palm 12 Wood" belongs to the palms. */
const groupOf = (name: string) => name.match(/^(.*\D) \d+( [A-Z]\w+)?$/)?.[1];

/** The scripts that put it together, to run one after another. The last one says where the model is. */
export function assemble({
	id,
	title,
	asset,
	at,
	plan,
	motion = null,
}: {
	id: string;
	title: string;
	/** Of the uploaded file. */
	asset: string;
	at?: number[];
	plan: Plan;
	/** The name of the file with its movements. */
	motion?: string | null;
}) {
	const { meshes, looks, parts, solids, lights, spawns, joints } = plan;
	const counts = new Map<string, number>();
	for (const { name } of parts) {
		const group = groupOf(name);
		if (group) counts.set(group, (counts.get(group) ?? 0) + 1);
	}
	const grouped = parts.map((part) => {
		const group = groupOf(part.name);
		return group && joints.length === 0 && (counts.get(group) ?? 0) > 1
			? { ...part, group }
			: part;
	});
	const scripts = [
		withData({ asset, title, meshes, solid: solids.length > 0 }, LOAD),
	];
	for (let start = 0; start < grouped.length; start += AT_ONCE) {
		scripts.push(
			withData(
				{
					meshes,
					looks,
					parts: grouped.slice(start, start + AT_ONCE),
					collides: solids.length === 0,
				},
				PARTS,
			),
		);
	}
	scripts.push(
		withData(
			{
				id,
				at,
				solids,
				lights,
				spawns,
				joints,
				motion,
				playing: motion && firstClip(plan),
			},
			FINISH,
		),
	);
	return scripts;
}
