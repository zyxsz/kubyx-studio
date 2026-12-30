# Writing Designs

A Design is real Luau that runs in this app without Roblox. The app has a stand-in for Roblox's interface classes, layout, tweens, input and text, measured against Studio, so what it shows is what the game will show. Nothing has to be translated later: the components you write here are the ones the game gets.

Write the files with your normal file tools. The app sees every save and shows the user the new version at once, with their settings kept. Check with `design_look`. Don't open Studio for a Design. Studio comes in when it's built into the game.

## Files

```
.kubyx-studio/designs/pet-shop/
  design.luau            what can be set, and what's shared by all variants
  variants/market.luau   one way it could look
  variants/vault.luau    another one
  Card.luau              any module of its own, loaded with lab.file("Card")
  design.json            the user's decision and comments. Only the app writes it
.kubyx-studio/design-kit/
  kit.md                 the rules, colors, fonts and list of pieces
  pieces/Button.luau     a piece that isn't in the game yet, loaded with lab.piece("Button")
  stand-ins.luau         what the game's server would tell its interface. Runs before every Design
  pictures.json          real sizes of uploaded pictures, from design_pictures
  screens/               pictures of what the user decided on. Only the app writes them
```

Folder and variant names are lowercase with dashes. A Design with one look needs no variants: put `render` into `design.luau`.

## design.luau

```lua
return {
	title = "Pet shop",
	about = "Where players buy eggs with coins",
	backdrop = "#7fae8c", -- or a picture file of the Project, such as a screenshot of the game
	parts = {
		-- What the user can look at alone. "Card" is a component, "Shop:Card" the one from Shop.luau, "Shop:*" everything from that file or folder
		{ name = "Offers", of = { "Offer" } },
	},
	controls = {
		{ id = "coins", label = "Coins", type = "number", default = 1200, min = 0, max = 100000, step = 100 },
		{ id = "sale", label = "Sale is on", type = "switch", default = false, part = "Offers" },
		{ id = "tab", label = "Tab", type = "choice", default = "eggs", options = { { "eggs", "Eggs" }, { "gear", "Gear" } } },
		{ id = "name", label = "Pet's name", type = "text", default = "Rex" },
	},
	presets = { -- the situations a player can be in
		{ name = "Usual", set = {} },
		{ name = "New player", set = { coins = 0 } },
		{ name = "Can't afford anything", set = { coins = 40 } },
	},
	actions = { -- things that happen while it's open
		{ name = "Earn coins", run = function(state, lab) lab.set({ coins = state.coins + 500 }) end },
	},
	setup = function(lab, state) end, -- once, before the first picture
}
```

### Pages

A Design that shows several screens, one at a time, names them. The user changes the page above the preview, and `state.page` says which one to draw:

```lua
pages = { -- the first one is open at the start
	{ id = "buttons", name = "Buttons" },
	{ id = "toasts", name = "Toasts" },
},
controls = {
	{ id = "shown", label = "Toasts shown", type = "number", default = 1, min = 0, max = 20, page = "toasts" },
},
presets = {
	{ name = "Many toasts at once", page = "toasts", set = { shown = 12 } },
	{ name = "Very long words", page = { "buttons", "toasts" }, set = { word = "…" } },
},
```

- `page` on a control, a situation or an action says where it belongs: one id or several. Without it, it's on every page.
- A situation is something that happens on a page, such as many toasts at once, nothing there yet, or words that are too long. It never leads to another page, and none is called like a page. Give each page the ones that could break it.
- There's no control for the page itself. A button in the Design can change it with `lab.set({ page = "toasts" })`.

`title` and `about` have to be plain strings in quotes, because the list reads them without running the file.

## A variant

```lua
local React = require(game:GetService("ReplicatedStorage").Packages.React)
local e = React.createElement

return {
	title = "Night market",
	about = "Stalls under lanterns, one offer at a time in the light",
	render = function(state, lab)
		return e("Frame", { Size = UDim2.fromScale(1, 1), BackgroundTransparency = 1 }, {})
	end,
}
```

A variant can also bring `parts`, `mount`, `setup`, and more `pages`, `controls`, `presets` and `actions`. All variants of a Design answer the same `state`, so the user can switch between them in the same situation.

- With React in the game, `render(state, lab)` returns an element. It goes into a full-screen ScreenGui. `ignoreInset = true` lets it reach under Roblox's bar at the top, and `gui = "Name"` names the ScreenGui.
- Without React, write `mount(gui, state, lab)`. Make instances in `gui`, and return a function that gets the new state when it changes. Without that function, everything is made again on each change.

Give components real names, because parts, comments and the inspector use them.

## What the Design can use

- The game's own modules, with `require` and the paths they have in Roblox, also as strings such as `require("./Card")` or `require("@game/ReplicatedStorage/UI/Card")`. Client modules are there under `StarterPlayer.StarterPlayerScripts`, not under the player's `PlayerScripts`. To show an existing screen, require it and give it its props. That's also how its next version stays the same as the game.
- `lab.log(name, ...)` shows something in the Design's log, such as what a button would do.
- `lab.set({ coins = 5 })` changes the state, as a control would. `lab.state()` reads it.
- `lab.file("Card")` and `lab.piece("Button")` load a module of the Design or the kit.
- `lab.require("ReplicatedStorage.UI.Kit")` requires by path.
- `lab.mocks["Name"] = function() return {...} end` answers a `require` of that module, by name or whole path. For what needs a server or the map.
- `lab.locale("pt-br")` sets the player's language.

A module named like `ShopServiceClient` below `Services` gets a stand-in by itself: its functions do nothing and show up in the log. `lab.real["ShopServiceClient"] = true` runs the real one.

## stand-ins.luau

What every Design needs from the server goes into the kit's `stand-ins.luau`. It's a plain script that runs before each Design, and `lab` is already there:

```lua
lab.locale("pt-br")
-- A module that only the server has, or that would open data stores
lab.mocks["Persistence"] = function() return { reconcile = function() end } end
-- Something the server sets, and a module waits for while it loads
game:GetService("ReplicatedStorage").Shared.Pets:SetAttribute("Ready", true)
```

Players' saves go into a piece, such as `lab.piece("Save").usual()`, made by the game's own code for a new player and then filled. So each situation can have its own.

**When nothing is on screen,** a module is still loading: `render` can't wait, so whatever needs that module draws nothing. `design_look` names it, the innermost first, and what asked for it. Open that one file and look for what it waits for at its top level, such as `WaitForChild`, `:Wait()`, or a loop until an attribute is there. Give it that in the stand-ins.

## Not there

3D in a ViewportFrame shows as a striped box, so use a picture of the model for the Design. Path2D, particles, video, page and table layouts, StyleSheets, and typing into a TextBox don't work. Physics, characters and the map don't exist. A Part only keeps what's set on it: Position and CFrame follow each other, and nothing moves by itself. A mirrored picture (a negative ImageRectSize) works, except in a 9-slice.

## Pictures

Uploaded pictures load by their id. Roblox only gives out a smaller copy, so sprite sheets and 9-slices need the real size. `design_pictures` measures every picture the game uses, once, and keeps the sizes in `pictures.json`. Call it again after new art was uploaded. It skips what it knows.

If the Project has the original, add it there, and the Design is as sharp as the game: `"123": {"size":[512,512],"file":"assets/ui/panel.png"}`.

Art that isn't uploaded yet works by its path from the Project's folder, in every `Image`: `Image = "assets/icons/coin.png"`. PNG, JPEG and WebP. That only works here, so keep those paths in one table: when the Design is built into the game, upload the files and put their ids in. `design_look` names every picture that didn't load. Without any art yet, build the shape from Frames, UICorner, UIStroke and UIGradient, and say what's missing.

## Motion that glides

Roblox draws what isn't turned on whole pixels. So something that moves slowly holds still, jumps, holds still and jumps. The app shows it the same way, and `design_look` names what does it. Three things together make it glide:

1. **Scale and not offset.** Position and Size are `UDim2.fromScale` of a frame that stands still. An offset loses its fraction. Where only pixels are known, put the fraction into the AnchorPoint.
2. **Turned by 0.01 while it moves.** Nobody sees a hundredth of a degree, and Roblox then draws it exactly where it is. Turn only the piece that moves, never a whole panel. Set it back to 0 at the end, because turned text is blurry. A box made of two pictures, a ring and its fill, stays turned, or its outline gets uneven.
3. **Round corners or a picture.** The straight edge of a plain Frame steps even when it's turned.

This does it, for hovers, presses, pops and entrances. Use the game's own motion module if it has one that follows these rules.

```lua
local RunService = game:GetService("RunService")
local Motion = { TILT = 0.01 }

function Motion.out(k: number): number
	return 1 - (1 - k) * (1 - k)
end

-- A number on its way. `draw(value, isMoving)` runs each frame until it's there. A new goal goes on from where it is.
function Motion.value(start: number, draw: (number, boolean) -> ())
	local self = { value = start }
	local link: RBXScriptConnection? = nil
	function self.stop()
		if link then link:Disconnect() end
		link = nil
	end
	function self.to(goal: number, seconds: number, ease: ((number) -> number)?)
		self.stop()
		local from, t = self.value, -1
		link = RunService.RenderStepped:Connect(function(dt)
			-- It starts on the first frame that's drawn, and a slow frame doesn't skip any of it
			t = if t < 0 then 0 else t + math.min(dt, 1 / 20)
			local k = math.min(t / seconds, 1)
			self.value = if k == 1 then goal else from + (goal - from) * (ease or Motion.out)(k)
			if k == 1 then self.stop() end
			draw(self.value, k < 1)
		end)
	end
	return self
end

return Motion
```

```lua
-- `cell` stands still and has the card's usual size. The card moves and grows inside it, in shares of it
local hover = Motion.value(0, function(k, isMoving)
	card.Position = UDim2.fromScale(0.5, 0.5 - 0.05 * k)
	card.Size = UDim2.fromScale(1 + 0.04 * k, 1 + 0.04 * k)
	card.Rotation = if isMoving then Motion.TILT else 0
end)
card.MouseEnter:Connect(function() hover.to(1, 0.15) end)
card.MouseLeave:Connect(function() hover.to(0, 0.2) end)
```

And:

- **Text doesn't grow.** It only has whole sizes, so under a UIScale it hops. Let the box grow, and keep the text one size.
- **A CanvasGroup is always on whole pixels.** Use it to fade. Let a slide in one end within 0.32 seconds, and don't scale what's inside. Keep it mounted, because swapping it for a Frame blinks white.
- **One curve from start to end,** and not several stretches that each stop and start.
- **Go on from where it is.** A click in the middle of a hover doesn't jump back first.
- **In React, start in `useLayoutEffect`.** `useEffect` is a frame late, so new things flash before they hide. Move with bindings, and not with state.
- **Things that lie on each other have different ZIndexes,** or their order can change while they move.

## Making it fit every screen

The devices are PC (1920 × 1080), laptop (1366 × 768), tablet (1180 × 820) and phone (844 × 390, where nothing is taller than your hand). Roblox's bar covers the top 58 pixels. If the game scales its interface in its own way, use that.

## kit.md

```markdown
---

name: Pet Paradise
colors:

- name: Grass
  value: "#6fbf4a"
  use: the one button that goes on
  fonts:
- family: FredokaOne
  weight: Regular
  use: titles and buttons
  pieces:
- name: Button
  path: ReplicatedStorage.UI.Kit.Button
  use: everything that can be pressed
- name: Card
  path: lab.piece("Card")
  use: one thing in a list

---

# Direction

What it's made of, and why it fits this game.

# Rules
```

Fonts have the names of Roblox's font files, such as `FredokaOne`, `Nunito` or `GothamSSm`.

A Design with the folder name `kit-pieces` shows every piece in every state, with a page for each kind of piece. It appears on the kit's page instead of in the list. Keep it up to date when a piece changes.
