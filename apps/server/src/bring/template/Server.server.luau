--!strict
-- The server begins here. A place's own services start together with the shared ones.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")

local Services = require(ReplicatedStorage.Shared.modules.startup.Services)

local folders: { Instance } = {}
for _, side in { "Server", "Place" } do
	local code = ServerScriptService:FindFirstChild(side)
	local services = code and code:FindFirstChild("services")
	if services then
		table.insert(folders, services)
	end
end
Services.run(folders)
