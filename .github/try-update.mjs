// Offers the new version to an older one that runs already, and clicks through the update as a user would.
import {
	createReadStream,
	mkdirSync,
	readdirSync,
	readFileSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

const folder = process.argv[2];
const setup = readdirSync(folder).find((name) => name.endsWith("-setup.exe"));
const latest = JSON.parse(readFileSync(join(folder, "latest.json"), "utf8"));
latest.platforms["windows-x86_64"].url = "http://127.0.0.1:8765/setup.exe";
createServer((request, response) => {
	console.log("Asked for", request.url);
	if (request.url === "/latest.json")
		return response.end(JSON.stringify(latest));
	if (request.url !== "/setup.exe") return response.writeHead(404).end();
	response.writeHead(200, {
		"content-length": statSync(join(folder, setup)).size,
	});
	createReadStream(join(folder, setup)).pipe(response);
}).listen(8765, "127.0.0.1");

const wait = (time) => new Promise((done) => setTimeout(done, time));
async function until(what, seconds, is) {
	const from = Date.now();
	while (Date.now() - from < seconds * 1000) {
		const result = await is();
		if (result) {
			console.log(
				`OK after ${Math.round((Date.now() - from) / 1000)} s: ${what}`,
			);
			return result;
		}
		await wait(300);
	}
	console.log(
		await fetch("http://127.0.0.1:9444/json").then((all) => all.text(), String),
	);
	await picture("failed").catch(() => {});
	console.error(`Not after ${seconds} seconds: ${what}`);
	process.exit(1);
}

const page = await until("the window can be reached", 60, async () => {
	const pages = await fetch("http://127.0.0.1:9444/json").then(
		(all) => all.json(),
		() => [],
	);
	return pages.find(
		({ type, url }) => type === "page" && url === "http://tauri.localhost/",
	);
});
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((done) => socket.addEventListener("open", done));
let count = 0;
const waiting = new Map();
let isClosed = false;
socket.addEventListener("close", () => {
	isClosed = true;
});
socket.addEventListener("message", ({ data }) => {
	const answer = JSON.parse(data);
	waiting.get(answer.id)?.(answer.result);
});
const send = (method, params = {}) =>
	Promise.race([
		new Promise((done) => {
			waiting.set(++count, done);
			socket.send(JSON.stringify({ id: count, method, params }));
		}),
		wait(5000),
	]);
async function picture(name) {
	const { data } = await send("Page.captureScreenshot", { format: "png" });
	mkdirSync("pictures", { recursive: true });
	writeFileSync(join("pictures", `${name}.png`), Buffer.from(data, "base64"));
}
const click = (text) => async () => {
	const answer = await send("Runtime.evaluate", {
		expression: `(() => {
			const button = [...document.querySelectorAll("button")].find((one) => one.textContent.trim() === ${JSON.stringify(text)} && !one.disabled);
			button?.click();
			return Boolean(button);
		})()`,
		returnByValue: true,
	});
	return answer?.result?.value;
};

// The app only looks for a newer version once the welcome is over.
await until("the welcome is over", 30, async () => {
	const answer = await send("Runtime.evaluate", {
		expression: `fetch(window.KUBYX_SERVER + "/trpc/settings.change", { method: "POST", headers: { "content-type": "application/json" }, body: '{"isWelcomed":true}' }).then((one) => one.ok, () => false)`,
		awaitPromise: true,
		returnByValue: true,
	});
	return answer?.result?.value;
});
await until("it tells about the new version", 60, click("See what’s new"));
await wait(800);
await picture("whats-new");
await until("the update loads", 10, click("Load the update"));
await until(
	"it's loaded and can be installed",
	180,
	click("Restart and update"),
);
await until("the app closes for the update", 60, () => isClosed);
process.exit(0);
