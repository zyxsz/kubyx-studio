import "@kubyx-studio/db/installed";
import { RELAY, relay } from "./agents/described-shell";

// The same program does two things: it's the server, and the go-between that Codex starts for fastsh. The server is only loaded
// when it's wanted, because loading it already opens the database.
const at = process.argv.indexOf(RELAY);
if (at > 0) await relay(process.argv.slice(at + 1));
else Bun.serve((await import("./index")).default);
