# {name}

<!-- One or two sentences: what players do in this game, and why it's fun. -->

## Start

You need [Git](https://git-scm.com) and [Rokit](https://github.com/rojo-rbx/rokit). Rokit brings all other tools in the versions this project uses.

```sh
rokit install
wally install
lune run check
```

To see the game in Roblox Studio, open the place and connect Rojo:

```sh
{serve}
```

In Kubyx Studio that happens by itself.

## What's where

| Folder    | What's in it                                            |
| --------- | ------------------------------------------------------- |
| {folders} |
| `assets`  | Models that scripts use, as `.rbxm` files               |
| `tests`   | Tests that run without Studio: `lune run test`          |
| `docs`    | How it's built, what was decided, and what's still open |

The map isn't in here. It lives in the place, and is saved from Studio.

## Every day

| Command               | What it does                                                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------- |
| `lune run check`      | Everything that can be checked without Studio: builds, style, lints, types, tests, open doors for cheaters |
| `lune run check fast` | The same without the types                                                                                 |
| `stylua {code} tests` | Puts the code in shape                                                                                     |
| `wally install`       | Fetches the packages in `wally.toml`                                                                       |

Read [docs/architecture.md](docs/architecture.md) before you change the code.
