# Pictures come from Codex, Antigravity or OpenRouter, through one tool

Agents make pictures with the app's own `image_generate`, whichever Provider they're from. The user chooses once in each Thread what is behind it, or once for all Threads in the settings.

- **Codex** runs through the app server that the app already has: a small conversation that ends after one call of Codex' own picture tool. Projects such as [image-use](https://github.com/leeguooooo/image-use) send requests to ChatGPT's own address with the token from `auth.json` instead. That would mean reading and renewing the user's token ourselves and pretending to be the Codex CLI.
- **Antigravity** runs through Google's own `agy`, once for each picture, in an empty folder with only the references. Its terms allow calling the unmodified program as a tool, but not using its token ourselves. A small model passes the words on, because that takes about half as much of the limit. It never gets `--dangerously-skip-permissions`. Its picture tool takes 3 references and an aspect ratio, and nothing else. The app deletes the conversation afterwards.
- **OpenRouter** has an address only for pictures (`/api/v1/images`). It takes references, says what each call cost, and lists its models with prices without a key. The app only sends what a model knows, because one unknown setting refuses the whole request.
- The key is encrypted with the Windows account, like the one for Roblox. Agents never see it.
- What each call cost is what OpenRouter billed, not an estimate. The list shows the price per token where there's no price per picture, and what a picture really cost once there was one.
- Money is only spent on a model the user chose. While they're away and never chose, only Codex is used. Antigravity isn't, because a Google plan can be set to go on with paid credits. Delegates can't choose, and use what their Thread has.
- The `:batch` versions cost half, but answer within hours and take no references, so they aren't used.
- Codex' own picture tool stays there, and its steps show the picture too. Agents are told to prefer the app's.
