# The browser is a second webview on top of the window

Many sites, Roblox's included, refuse to load in a frame, so the browser in the side panel is a webview of its own that Tauri places over the window. This needs Tauri's `unstable` feature. Pages in it have their own cookies and can't call the app: the commands only answer the app's own webview.

Each Thread has a page of its own, and all of them share their sign-ins. Agents use it with the `browser_` tools: the server asks the window, and the window passes the command to the browser's own remote control. A port for remote control would have been simpler, but any program on the PC could have used it. A page nobody looks at is parked outside of the window, where it's still drawn.

## Consequences

- In Auto, an agent asks before it acts on a site that isn't on this PC, because the user may be signed in there.
- At most five pages stay open. Older ones are loaded again when someone looks at them.

- The web page is always in front of the app's interface. It hides itself while a menu, dialog or notification overlaps it.
- Shortcuts such as Ctrl+K don't reach the app while the page has the keyboard.
- Updating Tauri can break it, so check the browser after every update.
