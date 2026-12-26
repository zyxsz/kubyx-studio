# Animation

For bones, skin, animations and the effects of attacks. The model itself is in the 3d skill. How to build the movement, in Blender or in a script, is at the end of this text.

## Plan the acting

Write a line or two for every animation before you set a key: what the character wants in that moment, what it notices, what moves first, where it holds still, and what settles last. “Walk” is a clip name. “A heavy old bear that would rather sit down” is something you can animate. Two characters with the same plan end up moving the same.

Look at how the real animal or person does it: which foot follows which, where the weight is, how the back bends. Then push it as far as the game's style does.

Which ones: ask the game first. Its scripts name the animations they play, how fast the character moves, and when a hit counts. Usually that's Idle, Walk and Run, turns for anything on four legs, and its attacks.

## What makes it alive

- **Weight.** The body rides on the legs: it sinks when a foot takes over and rises as it passes. A still body over moving legs looks like a toy.
- **Order.** Eyes lead, the head follows, then the chest. Tail, ears and feathers come late, overshoot a little and settle.
- **Contacts.** A foot on the ground doesn't slide. In a walk it moves back exactly as fast as the character moves forward. Two feet at their lowest are the poses to get right first.
- **Rhythm.** A quick look, a pause, another look. A slow even wave reads as a machine.
- **Loops** end where they begin: the same pose, and the same speed.
- Never move a body as one stiff block.

**Idle** breathes in the chest, with feet planted, a blink or two, and something only this character would do. Its first frame is often its portrait. **Walk** and **Run** are different movements, and not one at two speeds: a run leans, reaches and leaves the ground. Match their speed to the game's, and tell `model_show` that `speed`: the floor then moves under the character on the 3D page, and a foot that slides is the first thing the user sees. **Attacks** wind up, strike, hit, absorb it and recover, each with a rhythm and a shadow of its own. The windup tells the player what's coming, and the hit is the fastest part.

**Effects** belong to a contact: a small cue at the start, one clear peak on the frame that hits, and a short end. Keep the face visible.

## Check it yourself

Measure what can be measured, on every frame: how far a planted foot slides, how deep one goes into the ground, how much a joint jumps from one frame to the next, and how far the loop's end is from its beginning. Fix those before you look at anything.

Then look with `model_look`: six to eight `frames` of each animation side by side, from the side for a walk and from the corner for an attack, once with `effects` off. In every row, find the frame that looks worst and say why. Fix it, and look once more.

**Pace is a decision of its own.** A run that looks right at one speed can look frantic at twice that. Read in the game's scripts how fast the character moves with each walk and run, slowest and fastest, and whether the game speeds the animation up along with it. Give those as `paces`, with `model_show` or later with `model_paces`: named after the moment, such as “Roaming” or “Chasing at the top level”, two to four for each. The user switches between them while the floor moves, and says which ones are good. When the game shows it in several sizes, such as a pet that grows, give those as `sizes` in `model_paces`: a huge one takes longer steps, so the same speed needs a slower animation. Check in the scripts whether the game slows it down like that. If it doesn't, say the `rate` it really plays at, so the user sees what players see, and offer to repair it. When a pace isn't, the answer is usually a longer stride, and not another number. Paces are judged on the 3D page and checked by calculating: strides a second are speed ÷ (stride × size). The game only has to confirm it once, after the user approved them.

## One review for all of them

The user's time is the most expensive part of this. Finish the whole set, check it yourself, and then ask once, with every animation that needs a look in the same `model_review`. They lie on one timeline there, and the user marks each as good or not, with comments on single frames.

- `animations` locks the timeline to the ones you name, so leave out what didn't change and what's approved already. The user can unlock it and see the rest.
- `focus` repeats a few frames of one animation. Use it for a real question about one moment, such as “Does the landing look heavy enough?”.
- Ask about a single animation early only when the rest depends on it, such as the first walk of a new kind of body.

Afterwards change only what they marked. Approved ones stay exactly as they are, down to the last key: `model_show` tells you which animations came out different, and an approved one in that list is a mistake to undo.
