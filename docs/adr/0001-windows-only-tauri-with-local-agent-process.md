# Windows-only Tauri shell with a separate local agent process

Kubyx Studio targets Windows only, because Roblox Studio and Blender run there for our users and supporting one platform keeps the app simpler. It uses Tauri instead of Electron, so it relies on the system webview and doesn't bundle a browser next to already heavy game tools. The agent integrations are JavaScript and child processes, so they run in a separate local background process, not in the webview.
