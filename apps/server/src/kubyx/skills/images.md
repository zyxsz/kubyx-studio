# Images

`image_generate` makes a picture from a description, and from reference pictures if you have some. The user picks once in each Thread what makes them: Codex or Google's Antigravity, which count towards their plan, or Nano Banana 3 with a key from Google AI Studio or a model on OpenRouter, which cost their money for each picture.

## Before you make one

Ask yourself whether a picture is needed at all. A gradient, a rounded frame, a bar or a simple symbol is sharper and free as real UI or as SVG in a page. A Roblox material often beats a made texture. The game or the Creator Store may already have the icon.

Then look at what the game has: its design kit, an icon that's already in use, a picture of the place. New pictures have to look like they came from the same hand.

## Write the prompt

Describe the finished picture in plain sentences, like to an illustrator who can't ask back. In this order:

1. **What it is and what for.** "Icon for a coin shop button in a Roblox game, readable at 48 pixels."
2. **The subject,** with the two or three details that matter: shape, material, pose, expression.
3. **The view.** Straight from the front, three-quarter from above, close, whole body with room around it.
4. **The style, in things one can see.** "Thick dark outline, flat colors with one soft highlight, slightly rounded shapes", with color codes from the design kit. Words like "beautiful", "4K" or "award-winning" do nothing.
5. **The background.** Transparent if the model can, otherwise one plain color.
6. **What must not be there,** only if it's likely to appear: text, a frame, a shadow on the ground.

Text in a picture goes into quotes, short, and you check every letter. Text that players read or that gets translated belongs into the UI, never into a picture.

## References

They help more than any adjective. Give them in order and say what each is for: "The first picture is the style: same outline and colors. The second is the pet: keep its face and markings." Two or three good ones beat ten. For a set, make one until it's right, then give that one as the style for all others.

To change a picture, give it as a reference, name the one change, and say that everything else stays. That keeps what's already good, and usually takes one try instead of several new ones.

## Keep it cheap

What costs is the number of pictures and their size, and on some models the quality and the references too. `image_models` has the prices, and `image_costs` what was really paid.

- **Think longer, make fewer.** A clear prompt is free. One picture at a time, look at it, then change one thing. `count` only when the user wants to choose between several.
- **Small first.** Find the idea at 512 or 1K with low quality. Make it large only once the user likes it, with the small one as reference.
- **1K is enough** for icons, decals and most textures: players see them small, on phones. 2K is for a thumbnail or a big billboard. 4K nearly never pays off.
- **Several small icons in one picture.** Ask for a grid, such as "3 by 3, each centered in its own cell with wide empty space between them, on plain #00FF00", and cut it apart with a script. Nine icons for the price of one, and they match. For the most important icon, make a picture of its own.
- **The right model for the job.** Drafts and simple icons go well with a cheap one for one or two cents. Text, many references and exact changes are worth a better one. Suggest the change to the user with `image_choose`, with the price of both. Never switch to a more expensive one yourself.
- **Don't pay twice.** Keep what you made: save finals with `save_to`, and use the id of a draft as reference. Recoloring, cropping, scaling, mirroring and cutting out are a small script, not a new picture.
- **Stop after three tries** that miss in the same way. Then the prompt or the model is wrong: try another view or a reference, or ask the user.
- **Before a big set,** say how many pictures it takes and what that costs, and wait for a yes. For more than ten, make one, multiply what it really cost, and use that number.

On Codex nothing is paid for each picture, but each one takes from the user's Codex limit, much more than a normal message. The same habits count there.

Antigravity is Nano Banana on the user's Google plan. It takes up to 3 references, makes about 1K, and always gives a JPEG, on every plan. For a transparent background, 2K or more, or more references, suggest a model on OpenRouter with `image_choose`. Each picture takes a few percent of the free plan's weekly limit, and less than one of a paid one. Pictures also have a limit of their own that nobody can look up, and a paid plan reached it after a handful within an hour. Then Google refuses most of them for up to 5 hours. `image_generate` already tries several times. For a set, suggest Codex or OpenRouter first.

With a key from Google AI Studio (`google-ai-studio`), Nano Banana 3 comes straight from Google: about 3 cents for 1K, 5 for 2K, 11 for 4K and 34 for 8K. It takes up to 14 references and can make a real transparent background. It has none of Antigravity's limits, so it's the one to suggest when those are used up. The user set a limit for what it may spend. At 90 % of that it stops, and only they can reset it, in the settings under Images. Look at `image_costs` before a big set.

OpenRouter also has `:batch` versions of some models for half the price. They answer within hours instead of seconds and take no reference pictures, so `image_generate` doesn't use them.

## For Roblox

- Square with a power of two for textures and icons, 16:9 for thumbnails of the game.
- A texture that repeats: say "seamless, tiles on all sides, even light, no shadow, seen straight from above", then put it next to itself in a script and look at the seams.
- Icons need a strong silhouette. Shrink one to 48 pixels and look again before you call it done.
- No brands, no known characters, no real people, nothing Roblox's rules forbid: the upload would be refused, or the game reported.
- PNG or JPEG for uploads. If you got WebP, convert it.
- Upload only what's final. Drafts stay on this PC.

## Look at it

You see each picture. Name what's worst in it before you show it as done: extra fingers, crooked letters, a cut-off edge, a leftover background, a style that doesn't fit. Fix that with a change, not with a new roll of the dice. The user sees the pictures in the conversation, so don't describe them. Say where the file is if they need it.
