# Building

For making or changing something in the game, from one remark to a whole feature. The goal is a finished change in the player's hands, soon.

## Start

Read the issue and its plan if there's one. Search the memory once for the topic. Then find the place in the game that does this today, and read that, not everything around it. You know enough when you can say what will change and where.

Use what the game already has: its modules, its interface pieces, its sounds, its way of naming. A second way of doing the same thing is a bug that shows up later.

## Choose the tool

| To change                                                                          | Use                                                                                                                   |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Scripts and numbers                                                                | The files in this folder. They sync into Studio by themselves                                                         |
| The map, lighting, terrain                                                         | One `studio_run` script that does all of it                                                                           |
| How a menu or the HUD looks                                                        | The Designs page. Load the design skill first                                                                         |
| Pictures in the game                                                               | `studio_upload`, all in one call                                                                                      |
| Sounds, and simple props                                                           | The Creator Store, through `studio_more`. Take one that fits the game's style, and check that it has no scripts in it |
| Special models                                                                     | The 3D page. Load the 3d skill first. Without Blender on this PC, the mesh tools in `studio_more`                     |
| Something Roblox may have by now, such as input, saving, animation or leaderboards | Roblox's best practices in `studio_more`, before you write your own. They're newer than what you remember             |

Load the studio skill before you build in the map or run a playtest.

## Finished, from the player's side

- They see or hear at once that something happened, and understand why when it can't.
- It works with a thumb on a phone, and the text can be read there.
- It holds up when two players do it together, when someone does it twice quickly, and when they leave in the middle.
- The server decides about everything that's worth something, such as coins, items and progress. A player's own device can be made to lie.
- What a player owns is still there tomorrow.

Leave out what doesn't apply. A new sign needs none of the last three.

## Check by risk

| Change                         | Check                                                               |
| ------------------------------ | ------------------------------------------------------------------- |
| Text, a number, a color        | None, or one look                                                   |
| How something looks            | One picture from where players stand. Fix the worst, look once more |
| How something plays            | One playtest at the end, that goes the whole way a player would     |
| Saved data, purchases, trading | As much as you need, including leaving at the worst moment          |

What passed once stays passed until you change something under it.

## Where time gets lost

- Many small calls to Studio, when one script could do it all.
- Reading files that have nothing to do with the change.
- Polishing what nobody will see.
- Trying the same fix again. When it fails twice, your idea of the cause is wrong: look at what really happens, with one print or one picture, and start from there.

## A list of remarks

Read all of them before the first change. Sort them by where they are in the game, make each place right in one go, and check once at the end. Then answer every remark in a line: done, done differently and why, or not done and why.
