# The app opens and manages Roblox Studio itself, hidden, with tools of its own

Agents could talk to Studio's MCP server directly. The user's overnight sessions showed what that costs: 33,000 calls from late November to 2026-12-24, 54 hours of agents thinking between two small calls, 25 hours of scripts that sat in Studio and waited, 15 hours of uploads one after another, and calls that hung for 5 to 16 minutes. Studios that started in the same second signed the user out, and three at once crashed the PC.

So the app's server is the only one that talks to Studio. It opens a hidden Studio for each place when an agent first needs it, lets one Thread at a time use it, and gives agents seven tools with short descriptions. One of them plays a whole test in a single call. The server waits for things to happen by asking Studio again and again, so no script has to.

Hidden Studios work like visible ones, pictures included. One that nobody uses is frozen (`NtSuspendProcess`) and gives its memory back. It continues in under a second.

## Rules

- At least a minute lies between two starts, the user's own Studios included, and none starts while Studio is signed out.
- How many Studios are awake at once is only limited by the number the user sets. Until 2026-12-26, one more also needed 5 GB of free memory. The user took that out: Windows makes room by itself, and the waiting cost agents more than it saved.
- Every call has a time limit. After it, Studio gets 15 seconds to show a sign of life. A frozen one is closed. A crash ends the running call at once with an explanation, and the next call opens the place again. After three times in ten minutes, the app stops trying and says so.
- A Studio that runs without its place, which it calls “Place is not open”, gets 20 seconds, because a slow PC may still be loading. Then the place is opened again, and the call is made once more.
- A Studio that wakes up counts as used until it answers. Otherwise it falls asleep again on a slow PC.
- A Studio the user opened is used when it has the right place open. It's never hidden, frozen or closed.
- A Studio with changes that aren't saved is never closed without asking. Neither is one the user had open, because only they know what they changed.
- A hidden Studio is muted, and a shown one isn't. Windows remembers a mute for the program and not for the process, so the app gives the sound back before it ends one, and to Studios the user opens.
- A Studio that slept is shown once its window reacts, and draws itself again a few times. Otherwise Windows can leave it white.
- When the user asks an agent to see the Studio, `studio_show` brings it up. Agents never do that by themselves.
- Studio's own dialogs are hidden with its window. They don't stop agents, and "Show" brings them along. A hidden dialog that stays hidden makes the whole window dead.
- Agents with these tools don't get Studio's own MCP server from the user's settings, because it would go around all of this. The settings themselves stay as they are.
- Each Rojo project has its own Rojo on its own free port, so the user's `servePort` stays free for `npm run dev`. If the user already runs one there for the same project, that one is used and never stopped. When it ends, the app starts its own.
- Rojo is connected whenever the app opens a place on Roblox, wakes its Studio, shows it, or finds it again after a restart. A place that's only a file is connected when the user asks. A Rojo the user stopped stays off until they start it or publish. Before publishing, every script in Studio is compared with the Project's files. If one is still different after Rojo connected anew, nothing is published.
- Any Studio tool that may change the place marks it as unsaved before it runs, so a call that fails halfway counts too.
- Studio only updates while none is open. The app closes its own clean ones, and refuses if an agent, unsaved changes or the user's own Studio are in the way.
- Closing the app closes every Studio it opened, and stops the agents in them. It asks first if something could be lost. If one can't be saved, none closes. If the app crashes instead, its Studios stay, and it finds them the next time.

## Consequences

- It depends on things Roblox can change: Studio's tools, the lines in its logs about signing in, and Rojo's window, whose Connect button the app presses.
- Freezing keeps the memory reserved, so many sleeping Studios can still use up the page file.
- Agents can publish since 2026-12-26, but the app asks the user for a yes every time, in every Access Mode. The user can also publish with a button on the place's page. The app then presses Studio's own shortcut (Alt+P) and checks the version history. Uploading a file through Open Cloud would be simpler, but it leaves out some objects, such as SurfaceAppearance.
- A Studio that's in front, asks something, or shares its keyboard with another Studio is never frozen. Windows can join the input of two programs for a moment, and one that's frozen in that moment keeps the other from coming to the front. If it happens anyway, the app cuts them apart, and wakes the frozen one if that isn't enough.
