--!strict
-- A player's side of the messages. The server's side has the rules: modules/net/Net in the server's code.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Net = {}

local function remote(name: string): any
	return ReplicatedStorage:WaitForChild("Remotes"):WaitForChild(name)
end

function Net.fire(name: string, ...: any)
	remote(name):FireServer(...)
end

--- Waits for the answer. It's nil when the server didn't like the question.
function Net.ask(name: string, ...: any): ...any
	return remote(name):InvokeServer(...)
end

function Net.on(name: string, run: (...any) -> ()): RBXScriptConnection
	return remote(name).OnClientEvent:Connect(run)
end

return Net
