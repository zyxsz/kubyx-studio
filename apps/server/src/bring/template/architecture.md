# How it's built

```
{tree}
```

## Where each folder is in the game

| On disk         | In the game                                                                                                |
| --------------- | ---------------------------------------------------------------------------------------------------------- |
| `{code}/server` | `ServerScriptService.Server`. Players never get this code                                                  |
| `{code}/client` | `StarterPlayer.StarterPlayerScripts.Client`. Every player gets it, so it holds no secrets and no decisions |
| `{code}/common` | `ReplicatedStorage.Shared`. Rules, numbers and helpers for both sides                                      |
| {places}        | `Packages`                                                                                                 | `ReplicatedStorage.Packages`, from `wally.toml` |
| `assets/shared` | `ReplicatedStorage.Assets`                                                                                 |
| `assets/server` | `ServerStorage.Assets`                                                                                     |

A folder with `init.luau` is one module, and its other files are its private parts. Rojo owns these folders: a file that's deleted here disappears in Studio too.

## Services

A service is one thing the game does, such as the shop or the pets. It's a module in `services` with the same name on both sides if it has both.

```luau
local ShopService = {}

function ShopService:init() end -- prepare, without using other services
function ShopService:start() end -- begin, all others are ready

return ShopService
```

`startup` finds every service by itself. One that breaks says so in the output, and the others go on.

- One module, one job. Past about 500 lines, split it along its real seams into a folder with `init.luau`.
- One owner for each state. Others ask it.
- Numbers and rules in `common`, so both sides and the tests use the same ones.
- Clean up connections, threads and instances when their owner goes away.
- `--!strict` in new files.

## Messages

Players' devices and the server only talk through `modules/net/Net`. On the server every message has a check for each argument, and a limit for how often it may come:

```luau
Net.listen("BuyItem", { args = { Check.keyOf(Shop.ITEMS), Check.whole(1, 99) } }, function(player, item, amount)
	-- What it looks like is right. Whether this player may do it is decided here.
end)
```

## Tests

`tests/*_Test.luau` runs with `lune run test` in a moment. It works for modules that need nothing from Roblox, and require others by path: `require("./Check")`. Put the rules of the game into such modules. Everything else is tried in Studio.
