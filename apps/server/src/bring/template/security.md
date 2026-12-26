# How it's kept safe

Anyone can change what runs on their own device, read every script and every value there, and send any message to the server. So the server decides everything that's worth something, and players' devices only show it and ask for it.

## Rules

1. Prices, rewards, chances, cooldowns, damage, positions that matter and who owns what are worked out on the server.
2. A message says what a player wants, never what happens: “buy the sword”, not “take 100 coins and give me the sword”.
3. Every message goes through `Net`, with a check for each argument and a limit. After that the service checks whether this player owns it, can pay, is close enough and may do it now.
4. Take the price first, then give. Nothing waits (no `task.wait`, no data store) between checking and paying.
5. What only the server should know stays in `ServerScriptService` and `ServerStorage`.
6. Purchases are given in `ProcessReceipt`, once for each purchase id, and only confirmed after they're saved.
7. Commands for admins check the player's id on the server.

## Review

| What | Looked at | Result |
| ---- | --------- | ------ |
