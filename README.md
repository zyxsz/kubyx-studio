<div align="center">

<img src="docs/images/banner.webp" alt="Kubyx Studio: make Roblox games by talking to AI agents, and watch them come together" width="100%">

<br><br>

![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4?style=for-the-badge&logoColor=white)
![Roblox](https://img.shields.io/badge/Made%20for-Roblox-E2231A?style=for-the-badge&logo=roblox&logoColor=white)
![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?style=for-the-badge&logo=tauri&logoColor=white)
![Bun](https://img.shields.io/badge/Bun-1.4-F472B6?style=for-the-badge&logo=bun&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-6EE7A8?style=for-the-badge)](LICENSE)
![Status](https://img.shields.io/badge/Status-early-FF9A3C?style=for-the-badge)

**Kubyx Studio is a Windows app where you make Roblox games by talking to AI agents.**<br>
You say what you want. They write the scripts, build the models and test the game in Roblox Studio, while you watch, comment and decide.

[✨ Features](#-features) · [🚀 Quick start](#-quick-start) · [🎮 Your first game](#-your-first-game) · [🧩 How it works](#-how-it-works) · [🔧 Development](#-development) · [❓ FAQ](#-faq)

</div>

<br>

<img src="docs/images/thread.webp" alt="A conversation with an agent on the left, and the island it just built on the right, ready to turn around" width="100%">

<p align="center"><sub>The pictures show a small demo game called Treasure Tide.</sub></p>

## 💡 Why

AI agents are good at code. A game is more than code: it's how a menu feels, how a pet walks, and whether the island makes you want to explore it. In a terminal you can't see any of that.

Kubyx Studio gives agents the tools to make those things, and gives **you** a place to look at them, try them and say what should change.

## ✨ Features

|                                |                                                                                                                                        |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| 💬 **Threads**                 | Talk to Claude, Codex or Gemini. Every step is shown in plain words, with the changes, pictures and results.                           |
| 🧊 **3D models**               | Characters, objects and whole maps, made in Blender or with code. Turn them, walk through them, and pin comments on a part or a frame. |
| 🎨 **Designs**                 | Menus and HUDs that run from their real Luau, before they're in the game. Try them as a new player, a rich one, or on a phone.         |
| ✅ **Issues and plans**        | Big ideas become small pieces that agents can work through, one after another or side by side.                                         |
| 🕹️ **Studio without the mess** | Agents build and playtest in hidden Roblox Studios. Several can work at once without getting in each other's way.                      |
| 📝 **Playtest notes**          | Play your game on Roblox and write comments on top of it. They're ready to hand to an agent when you're done.                          |
| 🧠 **Shared memory**           | What one agent learns about your game, all of them know, whether it's Claude, Codex or Gemini.                                         |
| 🔁 **Workflows**               | Save work you do often as steps, and start it again with one message.                                                                  |

### 🧊 See it before it's in the game

Agents put models on the 3D page while they work. Switch to the light of your game, look at the bare shape, or walk around with a character to feel the size.

<img src="docs/images/3d-map.webp" alt="An island with a lighthouse, a pier and palms on the 3D page, with its size and number of triangles" width="100%">

You choose how models are made, once for each game:

|              | 🟠 Blender                                       | 🟣 Native code                                |
| ------------ | ------------------------------------------------ | --------------------------------------------- |
| **Best for** | Animals, faces, cloth, textures, skin that bends | Blocky and low-poly styles, props, whole maps |
| **You need** | [Blender](https://www.blender.org) 4.2 or newer  | Nothing                                       |
| **Speed**    | Slower                                           | Ready in seconds                              |

### 🎨 Real menus, not mockups

A Design is the same Luau your game will use. Change what the player has, press the buttons, and compare several versions. When you like one, an agent builds it into the game.

<img src="docs/images/design.webp" alt="A shop with three pets in it, and a slider for how many coins the player has" width="100%">

### ✅ From an idea to a plan

Say what you want to make, and an agent splits it into issues. You see what's going on, what waits for you, and what comes next.

<img src="docs/images/plan.webp" alt="The issues of a plan on a canvas, with lines between the ones that wait for each other" width="100%">

## 🚀 Quick start

**1. Get these first**

|     | What                                                         | Why                              |
| --- | ------------------------------------------------------------ | -------------------------------- |
| 🪟  | **Windows 10 or 11**                                         | It doesn't run on macOS or Linux |
| 🎮  | [**Roblox Studio**](https://create.roblox.com)               | Agents build your game in it     |
| 🟠  | [**Claude Code**](https://claude.com/claude-code), signed in | Runs the Claude agents           |

Optional: [**Codex**](https://developers.openai.com/codex), signed in, for GPT models too. [**Antigravity CLI**](https://antigravity.google/product/antigravity-cli), signed in, for Gemini and pictures from Nano Banana. [**Rojo**](https://rojo.space), if your game's scripts are files. [**Blender**](https://www.blender.org), if you want models from it.

**2. Let it use Studio**

Kubyx Studio works with Roblox Studio through a switch of Studio's own, which is off at first. You only do this once:

1. Open Roblox Studio, sign in, and open any place.
2. Open the **Assistant**, and choose **Manage MCP Servers** in its **…** menu.
3. Turn on **Enable Studio as MCP server**, and close Studio.

**3. Install it**

Download `Kubyx-Studio-…-setup.exe` from the [**Releases page**](https://github.com/zyxsz/kubyx-studio/releases) and open it. It doesn't need an administrator.

> [!IMPORTANT]
> Windows may say "Windows protected your PC", because the app has no paid certificate. Click **More info**, then **Run anyway**. Each release has a `SHA256SUMS.txt`, to check that the file is the one from here.

**4. Stay up to date**

From version 0.2.0 on, the app looks for newer versions by itself. It shows you what's new and installs it when you say so, never while an agent works. Version 0.1.0 can't do that yet, so download the next one by hand.

Would you rather run it from its source code? See [Development](#-development).

> [!NOTE]
> Agents use your own Claude, Codex or Google plan. Kubyx Studio has no account and no fees of its own.

## 🎮 Your first game

1. 📁 **Open a folder.** It can be a game you already have, or an empty one.
2. 🧊 **Choose how 3D models are made**, Blender or native code. You can change it later.
3. 💬 **Say what you want**, in your own words:

   > Make a small island where players arrive. I want a reason to walk around it.

4. 👀 **Watch it come together** on the 3D page, and click on anything that should be different.
5. ✅ **Say yes** when you like it, and ask for the next thing.

Ideas for what to ask next:

```text
Show me three ideas for the shop, then build the one I choose.
Give the dog a walk and a run, and let me look at them.
Playtest the first five minutes, and tell me where a new player gets stuck.
Plan the trading feature and split it into issues.
```

### 🔐 You decide how much agents may do

| Access Mode        | What happens                                                               |
| ------------------ | -------------------------------------------------------------------------- |
| 🟢 **Ask**         | It checks with you before every change                                     |
| 🟡 **Auto**        | It works by itself and judges what's safe. It only asks when it can't tell |
| 🔴 **Full Access** | It never asks. Only use it when you trust the task                         |

In every mode, models and pictures are uploaded to Roblox without asking, as long as they cost nothing. In Auto, deleting something there, passes, products and settings still need your yes. Publishing the game needs it every time, also with Full Access.

## 🧩 How it works

```mermaid
flowchart LR
    You([🧑 You]):::you <--> App[🖥️ Kubyx Studio<br/>window]:::app
    App <--> Server[⚙️ Local server<br/>only on your PC]:::server
    Server <--> Claude[🟠 Claude Code]:::agent
    Server <--> Codex[⚪ Codex]:::agent
    Server <--> Gemini[🟣 Antigravity<br/>Gemini]:::agent
    Server <--> Studio[🎮 Roblox Studio<br/>hidden]:::tool
    Server <--> Blender[🧊 Blender<br/>or code]:::tool
    Server <--> Files[(📁 Your game's<br/>folder)]:::files

    classDef you fill:#ffd66b,stroke:#b5730f,color:#3a2400
    classDef app fill:#7c5cff,stroke:#4a2fc4,color:#ffffff
    classDef server fill:#c0569f,stroke:#7f2c65,color:#ffffff
    classDef agent fill:#ff9a6b,stroke:#c4582a,color:#3a1500
    classDef tool fill:#4fc9ff,stroke:#0f7fb0,color:#06283a
    classDef files fill:#6ee7a8,stroke:#1c8a52,color:#06301b
```

- 🏠 **It stays on your PC.** The app has no server on the internet. Conversations, settings and your Roblox key are in a folder on your PC, `~/.kubyx-studios`. What you send to an agent goes to Anthropic, OpenAI or Google, as in their own apps.
- 🤝 **It's made for teams.** What belongs to the game, such as its memory, plans, Designs and models, is in `.kubyx-studio` in the game's folder. Commit it, and everyone on the team gets it.
- 🌍 **In your language.** English and Brazilian Portuguese.

## 🔧 Development

To run the app from source, you also need [**Bun**](https://bun.sh) 1.4.5 and [**Rust**](https://rustup.rs) 1.92 or newer. Rust's setup on Windows also asks for Microsoft's C++ Build Tools.

```bash
git clone https://github.com/zyxsz/kubyx-studio.git
cd kubyx-studio
bun install
bun run app
```

The window opens by itself. The first start takes a few minutes, because the window has to be compiled. After that it takes seconds.

| Command               | What it does                                                    |
| --------------------- | --------------------------------------------------------------- |
| `bun run app`         | 🖥️ Opens the app with everything it needs                       |
| `bun run dev:app`     | 🌐 The same without the window, at http://localhost:3001        |
| `bun run storybook`   | 📚 Every component, at http://localhost:6006                    |
| `bun run test`        | 🧪 Runs the tests                                               |
| `bun run check`       | 🧹 Formats and lints                                            |
| `bun run check-types` | 🔎 Checks types                                                 |
| `bun run texts`       | 🌍 Lists texts without a translation                            |
| `bun run release`     | 📦 Makes the installer for Windows                              |
| `bun run db:generate` | 🗃️ Makes a migration after a change in `packages/db/src/schema` |

The app from source keeps its data in `~/.kubyx-studios-dev`, apart from the installed one. Set `KUBYX_DATA_FOLDER` to use another folder for tests.

<details>
<summary><b>📦 What's in the repository</b></summary>

<br>

| Folder              | What it is                                                            |
| ------------------- | --------------------------------------------------------------------- |
| `apps/web`          | The interface (React), and the window around it in `src-tauri` (Rust) |
| `apps/server`       | Runs the agents, Studio and Blender, and remembers everything         |
| `packages/api`      | What those two say to each other                                      |
| `packages/db`       | The database (SQLite)                                                 |
| `packages/design`   | Runs Luau menus without Roblox                                        |
| `packages/modeling` | The library for 3D models from code, on three.js                      |
| `packages/viewer`   | The 3D page's stage                                                   |
| `packages/ui`       | The design system                                                     |

</details>

<details>
<summary><b>🚢 How a new version comes out</b></summary>

<br>

1. `bun run bump 0.3.0` writes the version everywhere.
2. Write what's new in [CHANGELOG.md](CHANGELOG.md). The app shows it to everyone before it updates.
3. Commit it, and push a tag: `git tag v0.3.0`, then `git push origin main v0.3.0`.
4. GitHub builds and signs the installer. On a clean PC it installs it, updates an older version to it, and uninstalls it. Then it makes a draft of the release.
5. Look at the draft and publish it. From then on, the app offers it to everyone. Not as a pre-release, because the app doesn't see those.

</details>

Read these before a bigger change:

- 📖 [GLOSSARY.md](GLOSSARY.md): what the words mean, such as Thread, Design and Place
- 🎨 [DESIGN.md](DESIGN.md): how the app looks and talks
- 🧭 [docs/adr](docs/adr): why it's built this way

## ❓ FAQ

<details>
<summary><b>Do I have to know how to program?</b></summary>
<br>
No. Agents explain things by what they do in the game. Knowing some Luau helps when you want to check their work.
</details>

<details>
<summary><b>Does it replace Roblox Studio?</b></summary>
<br>
No. Your game is still a normal Roblox game, and you can open it in Studio at any time.
</details>

<details>
<summary><b>What does it cost?</b></summary>
<br>
The app itself has no fees. Agents use up your Claude, Codex or Google plan, and the app shows how much of it is left.
</details>

<details>
<summary><b>Can I use a game I already have?</b></summary>
<br>
Yes. Open its folder. It works best when the scripts are files, for example with Rojo.
</details>

<details>
<summary><b>Will it come to macOS or Linux?</b></summary>
<br>
That isn't planned. A lot of it depends on how Studio works on Windows.
</details>

<details>
<summary><b>Where is my data, and is it gone when I uninstall?</b></summary>
<br>
It's in <code>.kubyx-studios</code> in your user folder, and it stays when you update or uninstall the app. Your games stay in their own folders.
</details>

<details>
<summary><b>How finished is it?</b></summary>
<br>
It's early. It's used for real games, and things still change often. Keep your game in git, so you can always go back.
</details>

---

<div align="center">
<sub>Kubyx Studio is an independent project. It isn't made or endorsed by Roblox, Anthropic, OpenAI or Blender.<br>Free to use under the <a href="LICENSE">MIT license</a>.</sub>
</div>
