--!strict
-- Each player's side begins here. A place's own services start together with the shared ones.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Services = require(ReplicatedStorage:WaitForChild("Shared").modules.startup.Services)

-- The game copies each folder to the player by itself, and one may come later than the others.
local all = game:GetService("StarterPlayer"):WaitForChild("StarterPlayerScripts")
local scripts = script.Parent.Parent.Parent
local folders: { Instance } = {}
for _, side in { "Client", "Place" } do
	if not all:FindFirstChild(side) then
		continue
	end
	local services = scripts:WaitForChild(side):FindFirstChild("services")
	if services then
		table.insert(folders, services)
	end
end
if #folders == 0 then
	warn("No client services were found, so this player has no interface.")
end
Services.run(folders)
