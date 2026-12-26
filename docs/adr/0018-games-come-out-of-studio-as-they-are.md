# Games come out of Studio as they are, and an agent puts them in order

A game that was built in Roblox Studio can become a structured Project. The app does the mechanical part, and an agent the part that needs judgment.

- **The app copies.** `studio_pull` reads every script in one go and writes it as a file, letter by letter, with an index. An agent that copied scripts through its own answers would be slow and would lose some. Studio cuts answers after 100,000 letters, so the app keeps the packed game in Studio's `shared` and fetches it in pieces.
- **The real game isn't touched.** `studio_copy` makes a complete second place as a file (map, terrain, menus, settings), and agents work there. The numbers of real places only go into a Rojo project when the user wants to go live, because the app syncs into those by itself. People may be playing or building in the real one.
- **The base is the same every time.** `studio_setup` writes folders, tools with fixed versions, checks, and remotes that check every argument. It follows the structure of a real game, without its generator: Rojo maps whole folders, so a new file needs no new mapping. Its tools are written for Lune, which Rokit installs with the rest, so nobody needs Node.
- **The skill `bring-game` leads through it:** look, ask once, move one feature at a time, take along what an earlier folder has, a review for cheaters, and going live as a step of its own.

New Projects go into `~/.kubyx-studios/projects`, unless the user chooses another folder.
