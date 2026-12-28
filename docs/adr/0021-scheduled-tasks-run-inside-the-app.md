# Scheduled tasks run inside the app

A Scheduled Task is a prompt that an agent works on by itself: every so often, at a time of day, once, or when a request comes in. The server keeps them (`schedules/`), and looks every 5 seconds what's due. T3 Code's scheduled tasks were the model for what they can do.

- **Only while the app is open and the PC is awake.** Nothing is put into Windows' own scheduler, and nothing wakes the PC. A time of day that passed more than 10 minutes ago is left out. One that happens once, or again and again, runs as soon as it can.
- **Only one run waits.** While the run before still goes on, the next time is left out, so agents never pile up overnight. The list says why.
- **A usage limit is no failure.** The run's Thread waits for it like any other and goes on.
- **No agent gets more rights this way.** What an agent sets up runs with its own Access Mode at most, and it can't change or start one whose runs may do more. A check, which is a command nobody is asked about, needs Full Access.
- **Requests have a port of their own** (4517), only on this PC, and it's only open while something waits for one. That server knows nothing but the addresses of these tasks. So a tunnel to it never opens the way to the app, whose own port changes with every start anyway.
- **What a request says is marked as data from outside**, and can't tag a skill or a picture. Headers and queries that look like secrets are hidden in the list and in `{{request}}`.
- **No relay.** T3 has a server on the internet that keeps requests while the PC is off. We have none, so a request that comes then is lost, unless its sender tries again. That also leaves out T3's limit for how old a kept request may be, and its worktrees, which Projects here don't use.
