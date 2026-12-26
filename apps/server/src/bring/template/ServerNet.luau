--!strict
-- The only door between players' devices and the server. Every message has a name, a rule for each of its arguments,
-- and a limit for how often it may come. Whatever breaks a rule never reaches the game.
--
--   Net.listen("BuyItem", { args = { Check.keyOf(Shop.ITEMS), Check.whole(1, 99) } }, function(player, item, amount) end)
--   Net.answer("GetOffers", { args = {}, rate = 1 }, function(player) return offers end)
--   Net.send(player, "CoinsChanged", coins)
--
-- A rule only says what a message looks like. The service still decides whether this player owns it, can pay for it, is
-- close enough and is allowed to.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local Check = require(ReplicatedStorage.Shared.modules.net.Check)
local RateLimit = require(ReplicatedStorage.Shared.modules.net.RateLimit)

export type Rule = {
	--- One check for each argument, in their order.
	args: { Check.Check },
	--- How many may come at once. 10 if it's left out.
	burst: number?,
	--- How many a second after that. 5 if it's left out.
	rate: number?,
}

-- All messages of a player together.
local TOTAL_BURST, TOTAL_RATE = 120, 60

local folder = Instance.new("Folder")
folder.Name = "Remotes"
folder.Parent = ReplicatedStorage

local Net = {}

local function remote(class: string, name: string): any
	local known = folder:FindFirstChild(name)
	if known then
		assert(known.ClassName == class, `"{name}" is a {known.ClassName} already`)
		return known
	end
	local new = Instance.new(class :: any)
	new.Name = name
	new.Parent = folder
	return new
end

local function isAllowed(player: Player, name: string, rule: Rule, ...: any): boolean
	if player.Parent ~= Players then
		return false
	end
	local now = os.clock()
	local isInTime = RateLimit.take(player, "*", TOTAL_BURST, TOTAL_RATE, now)
		and RateLimit.take(player, name, rule.burst or 10, rule.rate or 5, now)
	local problem = if not isInTime then "came too often" else nil
	if not problem and select("#", ...) > #rule.args then
		problem = "has too many arguments"
	end
	if not problem then
		for index, check in rule.args do
			if not check((select(index, ...))) then
				problem = `has a wrong argument {index}`
				break
			end
		end
	end
	if problem and RunService:IsStudio() then
		warn(`"{name}" from {player.Name} {problem}`)
	end
	return problem == nil
end

--- A player's device says something.
function Net.listen(name: string, rule: Rule, run: (player: Player, ...any) -> ())
	remote("RemoteEvent", name).OnServerEvent:Connect(function(player: Player, ...: any)
		if isAllowed(player, name, rule, ...) then
			run(player, ...)
		end
	end)
end

--- A player's device asks something. Whoever breaks the rule gets nil.
function Net.answer(name: string, rule: Rule, run: (player: Player, ...any) -> ...any)
	remote("RemoteFunction", name).OnServerInvoke = function(player: Player, ...: any)
		if not isAllowed(player, name, rule, ...) then
			return nil
		end
		return run(player, ...)
	end
end

--- Makes the messages that only the server sends, so players can wait for them from the start.
function Net.says(names: { string })
	for _, name in names do
		remote("RemoteEvent", name)
	end
end

function Net.send(player: Player, name: string, ...: any)
	remote("RemoteEvent", name):FireClient(player, ...)
end

function Net.sendAll(name: string, ...: any)
	remote("RemoteEvent", name):FireAllClients(...)
end

return Net
