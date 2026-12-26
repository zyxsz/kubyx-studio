--!strict
-- Each player's side begins here. A place's own services start together with the shared ones.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Services = require(ReplicatedStorage:WaitForChild("Shared").modules.startup.Services)

local scripts = script.Parent.Parent.Parent
local folders: { Instance } = {}
for _, side in { "Client", "Place" } do
	local code = scripts:FindFirstChild(side)
	local services = code and code:FindFirstChild("services")
	if services then
		table.insert(folders, services)
	end
end
Services.run(folders)
