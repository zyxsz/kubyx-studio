import { afterAll, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { useBlender } from "./blender";
import { BlenderMcp } from "./blender-mcp";

const home = await mkdtemp(join(tmpdir(), "kubyx-blender-"));
const bin = join(home, "bin");
const program = join(bin, "rust-blender-mcp.exe");
afterAll(async () => {
	useBlender("");
	await rm(home, { recursive: true, force: true });
});

test("agents get it from the app only when the user gave them nothing for Blender", async () => {
	const mcp = new BlenderMcp(home, bin, fetch, "");
	expect(mcp.forAgent("claude", "")).toBeUndefined();
	await mkdir(bin, { recursive: true });
	await writeFile(program, "");
	expect(mcp.forAgent("claude", "")).toEqual({
		"rust-blender": { command: program, args: [] },
	});
	await writeFile(
		join(home, ".claude.json"),
		JSON.stringify({
			mcpServers: {
				modeling: { command: "blender-mcp" },
				other: { command: "npx", env: { WHERE: "blender" } },
			},
		}),
	);
	// Found by what it runs. What's in its environment says nothing, and isn't looked at.
	expect(mcp.names("claude")).toEqual(["modeling"]);
	expect(mcp.forAgent("claude", "")).toBeUndefined();
	expect(mcp.forAgent("codex", "")).toBeDefined();
	await rm(program);
});

test("a download whose checksum doesn't fit is never unpacked or started", async () => {
	const blender = join(home, "blender.exe");
	await writeFile(blender, "");
	useBlender(blender);
	const url =
		"https://github.com/EL4CTEO/rust-blender-mcp/releases/download/v1/";
	const zip = "rust-blender-mcp-x86_64-pc-windows-msvc.zip";
	const request = (async (address: string) =>
		address.includes("api.github.com")
			? Response.json({
					tag_name: "v1",
					assets: [zip, "SHA256SUMS"].map((name) => ({
						name,
						browser_download_url: url + name,
					})),
				})
			: new Response(
					address.endsWith("SHA256SUMS") ? `abc  ${zip}` : "not the program",
				)) as unknown as typeof fetch;
	let said = "";
	let isDone = true;
	const events = new BlenderMcp(home, bin, request, "").install(
		new AbortController().signal,
	);
	for await (const event of events) {
		if (event.type === "text") said += event.text;
		else isDone = event.isDone;
	}
	expect(said).toContain("checksum doesn’t fit");
	expect(isDone).toBe(false);
	expect(existsSync(program)).toBe(false);
});
