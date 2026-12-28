# Sounds are made, heard and timed by the app

Agents can't hear, except GPT-6.3 Astra. So the app has its own `sound_` tools, a Sounds page, and sounds on the timeline of 3D models. The code is in `apps/server/src/sounds`.

- **Two makers.** Codex' own Sound tool, on the user's ChatGPT plan, and ElevenLabs (SFX v3 and Music v2.5) with their key. The user chooses in the settings, once for effects and once for music.
- **Astra runs in a small conversation of its own** (`talkAboutSounds` in `agents/codex.ts`), always on medium. It has no files and no shell. The Sound tool's answer has a link to the recording, and the app fetches it from there. Letting Astra save files itself needed a sandbox, Python and a minute more. It hears through `localAudio` and through answers of the app's own tools.
- **Astra sees an animation as pictures with their frames**, because nothing confirms that Codex passes a video on. What pictures can't show, the app works out from the movement: where something lands, stops, or is fastest (`packages/viewer/src/moments.ts`). In a try without it, Astra put a hit 0.13 seconds too late. With it, the hit was on the frame.
- **The hit inside of a recording is measured** (`measure.ts`), not trusted: a hit that was asked for at 0.8 seconds came at 0.685.
- **A Cue keeps when the hit lands**, and not when the recording begins. So every variant fits, whatever comes before its hit, and also when the animation plays faster. The app and `player.luau` start it earlier by the same rule.
- **Recordings are made equally loud** by a factor (`soundGain`) that the app and the game share. The files stay as they were made.
- **In the game**, the sounds of a model are in a file of their own beside its movements (`<name>MotionSounds.luau`), so a sound can change without uploading the model again. A `ModelPlayer.luau` that nobody touched is replaced by the one that knows sounds. A changed one stays, and the agent is told what's missing.
- Only the variant the user chose is uploaded. Roblox counts uploads each month.
- Sounds are files in `.kubyx-studio/sounds`, like the rest of what a Project shares (0012).
