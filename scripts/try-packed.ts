// Starts the packed server as the installed app does, with a home folder of its own, and tries what only breaks when it's
// packed. Run it after `bun run pack`:
//   bun run pack:try
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const packed = join(import.meta.dir, "../apps/web/src-tauri/server");
const bun = join(packed, "bun.exe");
const home = await mkdtemp(join(tmpdir(), "kubyx-packed-"));
const port = await new Promise<number>((done) => {
	const free = createServer().listen(0, "127.0.0.1", () => {
		const { port } = free.address() as { port: number };
		free.close(() => done(port));
	});
});
const fail = (text: string): never => {
	throw new Error(text);
};
const server = Bun.spawn(
	[bun, "run", "--no-install", "--no-env-file", "src/main.ts"],
	{
		cwd: join(packed, "apps/server"),
		env: {
			...process.env,
			USERPROFILE: home,
			KUBYX_INSTALLED: "1",
			KUBYX_PORT: String(port),
		},
		stdin: "pipe",
		stdout: "pipe",
		stderr: "pipe",
	},
);
try {
	const ask = (origin: string) =>
		fetch(`http://127.0.0.1:${port}/trpc/settings.about`, {
			headers: { origin },
		}).catch(() => null);
	let answer: Response | null = null;
	for (let tries = 0; tries < 100 && !answer; tries++) {
		if (server.exitCode !== null) break;
		await Bun.sleep(200);
		answer = await ask("http://tauri.localhost");
	}
	if (!answer?.ok) {
		server.kill();
		fail(
			`The server didn’t answer.\n${await new Response(server.stderr).text()}`,
		);
	}
	const { result } = (await (answer as Response).json()) as {
		result: { data: { version: string; dataFolder: string } };
	};
	if (!result.data.dataFolder.startsWith(home)) {
		fail(`It uses the data in ${result.data.dataFolder}.`);
	}
	if ((await ask("https://example.com"))?.status !== 403) {
		fail("It answers other websites.");
	}
	console.log(`The server ${result.data.version} answers.`);

	const script = join(home, "model.ts");
	await writeFile(
		script,
		'import { Shape, shade } from "kubyx";\nimport { TorusKnotGeometry } from "three";\nexport default () => shade(new Shape().box([2, 2, 2]).mesh(new TorusKnotGeometry(1, 0.2)));\n',
	);
	const model = Bun.spawnSync(
		[
			bun,
			"--no-install",
			join(packed, "node_modules/@kubyx-studio/modeling/src/run.ts"),
			script,
			join(home, "model.glb"),
		],
		{ cwd: home },
	);
	const said = model.stdout.toString();
	if (!said.includes('KUBYX {"ok":true')) {
		fail(`A native code model can’t be made.\n${said}${model.stderr}`);
	}
	console.log("A native code model can be made.");

	server.stdin.end();
	const isOver = await Promise.race([
		server.exited.then(() => true),
		Bun.sleep(8000).then(() => false),
	]);
	if (!isOver) fail("It doesn’t end when its window closes.");
	console.log("It ends together with its window.");
} finally {
	server.kill();
	await server.exited;
	await rm(home, { recursive: true, force: true }).catch(() => {});
}
process.exit(0);
