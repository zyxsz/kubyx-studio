# Texts are translated in the build

The app is in English and Brazilian Portuguese. Its texts stay in the code as plain English, and a Vite plugin (`apps/web/translate`) puts a lookup around every text that `packages/ui/src/languages/pt-BR.json` knows. The usual way, a key for each text and a call at each place, would have meant touching about 2,100 places, and every later change by an agent would need the same discipline. Here an untranslated text only stays English.

- The English text is the key. Values are `{0}`, `{1}`. `"Text@@file-name"` is another meaning for one file.
- Messages from the server arrive in English and go through `tr()` where they're shown, which also finds texts with names and numbers in them.
- `bun run texts` lists what has no translation, and fails when a word in the dictionary is also used as a name in the code, such as `"done"` for an icon. The type checker finds those.
- Some texts are read once when a file loads, so another language opens the app again.
- Agents get the app's language in their instructions. The rest of their prompts stays English.
