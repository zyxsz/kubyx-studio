# The app keeps plans and issues itself, and agents use them through tools

The user plans work with one agent and lets another one do it later, so what has to be done must live outside a Thread. Plans and issues are in the app's own database. Every agent of a Project, from both Providers and Delegates too, sees and changes them with five tools: `issue_list`, `issue_read`, `issue_plan`, `issue_create` and `issue_update`.

Files in the Project were the other way. Agents outside the app could read them, but two agents that change the same file get in each other's way, and the app would have to watch and parse them to show who's on what. Linear would need an account and the internet for something that agents ask for many times in a turn.

## Rules

- The statuses are the triage roles the user already works with (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), and `in-progress` and `done`.
- Setting `in-progress` puts the Thread of that agent on the issue. Nothing else has to be said to track who's on what.
- The order in a plan is the order of the work. `Next` is the first issue that's ready for an agent and not blocked.
- An issue made from playtest comments keeps a copy of them, so it's still complete when the playtest is deleted.
- Every change is kept with who made it. Numbers are never used twice.
- "Work on it" writes a message and leaves sending to the user. For Claude it's a `/goal`, so it goes on until the plan is done.
