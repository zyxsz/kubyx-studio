# Briefs for Claude

For Opus 5.6, and good for the other Claude models. It does its best work with the whole problem, a way to check the result, and freedom in between.

- **Give the whole job.** Say what will be true when it's done and how it will be judged. Leave the steps open: a list of steps caps the result at your own idea of it.
- **Give it something to check against.** A number to reach, a playtest that has to pass, a picture to match. It then improves by itself until it fits.
- **Give pictures as pictures.** It reads sketches and screenshots very well. Write the file's path into the brief, and say what to take from it. With several sources, ask it to tell you what doesn't match.
- **Say how much to check.** It tests a lot by default, and that takes time. For something small: “Check it once, then stop.” For saved data, purchases or multiplayer: “Check as much as you need, including what happens when it goes wrong.”
- **Say how far it goes.** “Do what's asked. If you notice other work, list it at the end.”
- **Say how long.** “Aim for about 30 minutes” helps. Without a hint, it can polish for hours.
- **Say that nobody will answer,** if that's so. It then decides instead of asking.
- **Expect a second round** for what players will see. Say exactly what to improve, such as “the roof looks flat, and the sign can't be read from the path”. “Make it better” gets you more of the same.

For something that has to look great, add: “Get a rough version working first. Then look at it, zoom in, and fix whatever looks worst. Two rounds at most. At the end, say what's still weak.” Have it judged by a fresh agent that didn't build it.

Two briefs, to show the range:

> Issue #14. You may change `src/shared/Shop` and `src/client/ShopUi`. Someone else is building the shop's room in the map right now, so leave that alone. Check it once on a phone-sized screen, then stop.

> The lobby feels empty, and new players walk past the shop. Make them see it within their first ten seconds and want to walk there. The mood to match is in `refs/lobby.png`. You own everything in Workspace.Lobby except the spawns. It's judged by a picture from each spawn, and by a playtest where you walk from a spawn to the shop without knowing the way. Aim for about an hour. Nobody will answer questions, so decide, and tell me at the end what you decided.
