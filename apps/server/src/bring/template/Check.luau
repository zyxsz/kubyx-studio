--!strict
-- What a value from a player's device has to look like. Anyone can send anything, so every argument of every message
-- goes through one of these before the game sees it. Whether the player may do it is still up to the service.
export type Check = (value: any) -> boolean

local Check = {}

--- A real number, and never NaN or endless, which would break every comparison after it.
function Check.number(min: number, max: number): Check
	return function(value)
		return type(value) == "number" and value == value and value >= min and value <= max
	end
end

function Check.whole(min: number, max: number): Check
	local isNumber = Check.number(min, max)
	return function(value)
		return isNumber(value) and value % 1 == 0
	end
end

function Check.text(maxBytes: number): Check
	return function(value)
		return type(value) == "string" and #value <= maxBytes and utf8.len(value) ~= nil
	end
end

function Check.boolean(value: any): boolean
	return type(value) == "boolean"
end

function Check.oneOf(options: { any }): Check
	return function(value)
		return value ~= nil and table.find(options, value) ~= nil
	end
end

--- The name of something in a table, such as an item in the shop.
function Check.keyOf(options: { [any]: any }): Check
	return function(value)
		return type(value) == "string" and options[value] ~= nil
	end
end

--- Something in the game. What the server doesn't have arrives as nil.
function Check.instance(class: string, inside: Instance?): Check
	return function(value)
		if typeof(value) ~= "Instance" then
			return false
		end
		local item = value :: Instance
		return (item :: any):IsA(class) and (inside == nil or item:IsDescendantOf(inside))
	end
end

function Check.list(check: Check, most: number): Check
	return function(value)
		if type(value) ~= "table" then
			return false
		end
		local count = 0
		for key, one in value do
			count += 1
			if count > most or type(key) ~= "number" or not check(one) then
				return false
			end
		end
		return count == #value
	end
end

--- A table with exactly these fields.
function Check.shape(fields: { [string]: Check }): Check
	return function(value)
		if type(value) ~= "table" then
			return false
		end
		for key in value do
			if fields[key] == nil then
				return false
			end
		end
		for key, check in fields do
			if not check(value[key]) then
				return false
			end
		end
		return true
	end
end

function Check.maybe(check: Check): Check
	return function(value)
		return value == nil or check(value)
	end
end

return Check
