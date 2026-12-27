# Issues

Two people read an issue: the user, who sees only the title and wants to know what they'll get, and an agent, which knows nothing but the spec and has to build it.

## Plan or issue

- An **issue** is one piece of work that one agent can finish and check in one go. If its title needs an “and”, it's usually two.
- A **plan** holds the issues that belong together. It's a `feature` when the game gets something, such as pet trading, and `work` for anything else, such as a round of fixes.
- One small thing the user asks for directly needs neither. Just do it.

The brief of a plan says what players get out of it, how it fits into the game, what has to exist first, how it should look and feel, and when it's finished. Everything that's true for all of its issues belongs there, once.

A plan that's written is something to talk about, and not an order. Making or changing one ends with the plan, and work on it starts when the user says so.

## Titles

Say what will be different for a player, in words the user would use, in up to eight words.

| Instead of                               | Write                              |
| ---------------------------------------- | ---------------------------------- |
| Fix nil error in ShopController          | Shop opens again after you die     |
| Refactor data layer for pet inventory v2 | Pets are never lost when you leave |
| Implement trade UI                       | Window that shows both offers      |
| Lobby lighting polish                    | Lobby feels warm in the evening    |

For work no player notices, say what gets easier: “All prices are in one place”.

## Specs

Look into the game and the code first, so the spec holds facts. Then write what applies:

- **Now:** what happens today and why, with the files or the part of the map. For a bug, how to make it happen.
- **Wanted:** how it behaves when it's done, from the player's side. Include what they see and hear, and what happens on a phone, with two players at once, or when someone leaves in the middle, where that matters.
- **Good to know:** what you found out, and limits. What you suggest but aren't sure about, named as such.
- **Check:** the one thing to do in a playtest or look at in a picture that shows it works.
- **Not part of it:** what someone might add but shouldn't.

A good test: could an agent that has never seen this conversation start right away, and would it build the same thing you have in mind?

## Status

| Status          | When                                                                             |
| --------------- | -------------------------------------------------------------------------------- |
| needs-triage    | Nobody has looked at whether it's worth doing                                    |
| needs-info      | A decision is missing. The question is in the spec, with the answers you'd offer |
| ready-for-agent | The spec is complete                                                             |
| ready-for-human | Only the user can do it. The spec says what, step by step                        |
| in-progress     | You're on it right now                                                           |
| done            | It works, and you checked it                                                     |
| wontfix         | Decided against. The note says why                                               |

Keep it true while you work, because the user watches it live. The note at the end says what changed and what you didn't check.

## Order and priority

Agents take issues from the first to the last. Put first what others build on, then what players notice most. Use `blocked_by` only when an issue really can't start before another: every line that isn't needed keeps an agent waiting.

`urgent` is for players losing something or not being able to play. `high` is for what most players run into. Leave the rest at `none`, so that those two mean something.

## From playtest comments

Read all of them first. Several often have one cause, and one can hold two wishes. Look for the cause in the code, then make one issue for each thing to change, and link the comments it comes from. Tell the user which comments you put together, and which you'd leave out and why.
