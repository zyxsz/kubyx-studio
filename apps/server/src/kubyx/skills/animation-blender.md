# In Blender

## Bones and skin

- One skin over the whole body, and at most 4 bones for each point. Weights solved piece by piece tear where pieces meet.
- Place joints where this mesh bends. Measure it: other characters' numbers don't fit.
- A knee or an elbow that bends far needs a helper bone in its middle, turned half as much, or it folds like paper.
- Long necks and tails are chains, with no single joint past about 20 degrees. Spread a bend over all of them.
- Eyes, jaw and ears are bones too. Roblox doesn't take shape keys.
- Bend everything to the furthest it will ever go, legs, back, neck and jaw together, and look from several sides before you animate. If it creases there, fix the weights. Animation can't hide it.

## How the file has to be

- Each animation is an Action with a clear name, such as Corgi_Walk. Lay each one on an NLA track of the armature, one after another with a gap between. Only what's on a track is shown, so old tries stay out by themselves.
- Effects go into a collection with FX in its name. Each piece plays at its place on the timeline, under the strip of its attack, and is scaled to zero before and after. They become a part of that animation, and the user can hide them.
- 30 or 60 frames a second, whole frames, and the same rate for everything.
- Never scale a bone.
