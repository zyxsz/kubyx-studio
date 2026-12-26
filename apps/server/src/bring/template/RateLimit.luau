--!strict
-- How often something may happen. A bucket holds `burst`, and fills up again by `rate` each second. Whoever sends
-- faster than that isn't heard, however fast their device is made to be.
local RateLimit = {}

type Bucket = { left: number, at: number }
-- A player who leaves takes their buckets along.
local buckets: { [any]: { [string]: Bucket } } = setmetatable({}, { __mode = "k" }) :: any

function RateLimit.take(who: any, what: string, burst: number, rate: number, now: number): boolean
	local own = buckets[who]
	if not own then
		own = {}
		buckets[who] = own
	end
	local bucket = own[what]
	if not bucket then
		own[what] = { left = burst - 1, at = now }
		return true
	end
	local left = math.min(burst, bucket.left + math.max(now - bucket.at, 0) * rate)
	bucket.at = now
	bucket.left = if left >= 1 then left - 1 else left
	return left >= 1
end

return RateLimit
