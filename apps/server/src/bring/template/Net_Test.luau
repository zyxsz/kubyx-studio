--!strict
-- Runs with `lune run test`, without Studio. That works for every module that needs nothing from Roblox.
local Check = require("../{code}/common/modules/net/Check")
local RateLimit = require("../{code}/common/modules/net/RateLimit")

return function(t: any)
	t.test("numbers that break comparisons are refused", function()
		local isAmount = Check.whole(1, 99)
		t.equal(isAmount(5), true)
		t.equal(isAmount(0 / 0), false)
		t.equal(isAmount(math.huge), false)
		t.equal(isAmount(-1), false)
		t.equal(isAmount(1.5), false)
		t.equal(isAmount("5"), false)
	end)

	t.test("tables have exactly the fields they should", function()
		local isOffer = Check.shape({ item = Check.text(20), note = Check.maybe(Check.text(5)) })
		t.equal(isOffer({ item = "Sword" }), true)
		t.equal(isOffer({ item = "Sword", price = 0 }), false)
		t.equal(isOffer({}), false)
		t.equal(Check.list(Check.boolean, 2)({ true, false, true }), false)
	end)

	t.test("too many messages aren't heard until some time went by", function()
		local who = {}
		t.equal(RateLimit.take(who, "Buy", 2, 1, 10), true)
		t.equal(RateLimit.take(who, "Buy", 2, 1, 10), true)
		t.equal(RateLimit.take(who, "Buy", 2, 1, 10), false)
		t.equal(RateLimit.take(who, "Buy", 2, 1, 11), true)
		t.equal(RateLimit.take({}, "Buy", 2, 1, 10), true)
	end)
end
