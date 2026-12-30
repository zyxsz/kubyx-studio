import { afterEach, beforeEach, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Project, SOMEONE } from "@kubyx-studio/api/contract";
import { createDb, prepareDb } from "@kubyx-studio/db";
import { Attachments } from "../attachments";
import { Issues } from "../issues/issues";
import { Memory } from "../memory/memory";
import { Store } from "../store";
import { FOLDER, ProjectFolders } from "./folders";
import { fromFile, issueSection, memorySection, toFile } from "./sections";

let root: string;
let all: { db: ReturnType<typeof createDb>; folders: ProjectFolders }[];

/** One person's PC, with a copy of the Project. */
async function pc(name: string, path = join(root, name, "game")) {
	mkdirSync(path, { recursive: true });
	const db = createDb({
		DATABASE_URL: `file:${join(root, name, "test.db").replaceAll("\\", "/")}`,
	});
	await prepareDb(db);
	const store = new Store(db);
	const project: Project = { id: randomUUID(), name, path, openedAt: 1 };
	await store.saveProject(project);
	const attachments = new Attachments(join(root, name, "attachments"));
	const issues = await Issues.open(store, () => {});
	const pages = new Map<
		string,
		{ path: string; title: string; body: string }
	>();
	const memory = new Memory(
		store,
		{
			isInstalled: () => true,
			install: async () => {},
			close: () => {},
			pages: async () =>
				[...pages.values()].map((page) => ({
					...page,
					updated_at: "2026-12-24T19:03:03Z",
				})),
			call: async <Result>(tool: string, input: Record<string, unknown>) => {
				const page = input as { path: string; title: string; body: string };
				if (tool === "memory_write_page") pages.set(page.path, page);
				if (tool === "memory_delete_page") pages.delete(page.path);
				return (pages.get(page.path) ?? {}) as Result;
			},
		},
		() => join(root, name),
	);
	const read: string[] = [];
	const folders = new ProjectFolders(
		store,
		[issueSection(issues, attachments), memorySection(memory)],
		(file) => {
			read.push(
				file.slice(join(path, FOLDER).length + 1).replaceAll("\\", "/"),
			);
			return readFile(file);
		},
	);
	all.push({ db, folders });
	await folders.open(project);
	return {
		project,
		store,
		issues,
		memory,
		attachments,
		folder: join(path, FOLDER),
		folders,
		/** Every file that was read so far. */
		read,
		sync: () => folders.sync(project.id),
		titles: () =>
			issues
				.allIn(project.id)
				.sort((a, b) => a.number - b.number)
				.map(({ number, title }) => `#${number} ${title}`),
	};
}
type Pc = Awaited<ReturnType<typeof pc>>;

/** Like a pull that ends with exactly what the other one has. */
const copy = (from: Pc, to: Pc) => {
	rmSync(to.folder, { recursive: true, force: true });
	cpSync(from.folder, to.folder, { recursive: true });
};
const filesIn = (one: Pc, folder: string) =>
	existsSync(join(one.folder, folder))
		? readdirSync(join(one.folder, folder)).sort()
		: [];

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "kubyx-shared-"));
	all = [];
});
afterEach(async () => {
	for (const { db, folders } of all) {
		await folders.close();
		db.$client.close();
	}
	try {
		rmSync(root, { recursive: true, force: true });
	} catch {
		// Windows can hold on to a database file a little longer.
	}
});

test("whatever someone writes comes back the same", () => {
	const facts = {
		title: 'Shop: "50% off" # now',
		yes: "yes",
		number: "0012",
		none: null,
		list: [{ text: "two\nlines\n---\nand: more", at: "2026-12-24" }],
		empty: [],
	};
	for (const text of ["", "One\n\n---\n\nTwo\n", "\n  code\n", "a: b"]) {
		expect(fromFile(toFile(facts, text))).toEqual({ facts, text });
	}
	expect(() =>
		fromFile("---\ntitle: a\n---\n\n<<<<<<< HEAD\nx\n=======\ny\n>>>>>>> b\n"),
	).toThrow("merged");
});

test("another person gets the plans, issues, pictures and memories", async () => {
	const ana = await pc("ana");
	const picture = randomUUID();
	await ana.attachments.put(`${picture}.png`, Buffer.from([1, 2, 3]));
	const plan = ana.issues.savePlan({
		projectId: ana.project.id,
		title: "Pet trading",
		kind: "feature",
		brief: "Players trade pets.\n\n- Safely",
		threadId: "a-thread",
	});
	const [first, second] = ana.issues.create(
		ana.project.id,
		[
			{
				title: "Window that shows both offers",
				spec: "## Now\nNothing.",
				planId: plan.id,
				status: "ready-for-agent",
				sources: [
					{
						playtestId: "p",
						commentId: "c",
						second: 48,
						text: "",
						image: { id: picture, name: "Shop" },
					},
				],
			},
			{ title: "Trades are saved", spec: "", blockedByNew: [0] },
		],
		"a-thread",
	);
	ana.issues.update(first?.id ?? "", { status: "in-progress" }, "a-thread");
	ana.issues.update(first?.id ?? "", { note: "Looks good" }, null);
	await ana.memory.write(ana.project, {
		title: "Never publish the place",
		kind: "rule",
		text: "Only the user does.",
	});
	await ana.sync();
	expect(filesIn(ana, "issues").map((name) => name.slice(0, 4))).toEqual([
		"0001",
		"0002",
	]);
	expect(filesIn(ana, "plans")[0]).toStartWith("pet-trading-");
	const text = readFileSync(
		join(ana.folder, "issues", filesIn(ana, "issues")[0] ?? ""),
		"utf8",
	);
	// Threads mean nothing on another PC.
	expect(text).not.toContain("a-thread");

	const ben = await pc("ben");
	copy(ana, ben);
	await ben.sync();
	expect(ben.titles()).toEqual(ana.titles());
	const got = ben.issues.find(ben.project.id, 1);
	expect(got).toMatchObject({
		id: first?.id,
		spec: "## Now\nNothing.",
		planId: plan.id,
		status: "in-progress",
		threadId: null,
	});
	expect(got.history.map(({ threadId }) => threadId)).toEqual([
		"elsewhere",
		"elsewhere",
		SOMEONE,
	]);
	expect(ben.issues.find(ben.project.id, 2).blockedBy).toEqual([
		first?.id ?? "",
	]);
	expect(ben.issues.plan(plan.id).brief).toBe(plan.brief);
	expect((await ben.attachments.file(picture))?.data).toEqual(
		Buffer.from([1, 2, 3]),
	);
	expect(await ben.memory.all(ben.project)).toEqual([
		{
			path: "rules/never-publish-the-place.md",
			title: "Never publish the place",
			text: "Only the user does.",
		},
	]);

	// Nothing is written anew just because someone else read it.
	const before = filesIn(ben, "issues").map((name) =>
		readFileSync(join(ben.folder, "issues", name), "utf8"),
	);
	await ben.sync();
	expect(
		filesIn(ana, "issues").map((name) =>
			readFileSync(join(ana.folder, "issues", name), "utf8"),
		),
	).toEqual(before);

	// What Ben does goes back, and Ana's own Thread stays on it.
	ben.issues.update(first?.id ?? "", { status: "done" }, null);
	await ben.issues.remove(second?.id ?? "");
	await ben.memory.forget(ben.project, "rules/never-publish-the-place.md");
	await ben.sync();
	copy(ben, ana);
	await ana.sync();
	expect(ana.issues.get(first?.id ?? "")).toMatchObject({
		status: "done",
		threadId: "a-thread",
	});
	expect(ana.titles()).toEqual(["#1 Window that shows both offers"]);
	expect(ana.issues.plan(plan.id).threadId).toBe("a-thread");
	expect(await ana.memory.all(ana.project)).toEqual([]);
});

test("two new issues with one number both stay, and everyone counts the same", async () => {
	const [ana, ben] = [await pc("ana"), await pc("ben")];
	ana.issues.create(ana.project.id, [{ title: "From Ana", spec: "" }], null);
	await Bun.sleep(5);
	ben.issues.create(ben.project.id, [{ title: "From Ben", spec: "" }], null);
	await ana.sync();
	await ben.sync();
	// Both have each other's file now.
	const add = (from: Pc, to: Pc) =>
		cpSync(join(from.folder, "issues"), join(to.folder, "issues"), {
			recursive: true,
		});
	add(ben, ana);
	add(ana, ben);
	await ana.sync();
	await ben.sync();
	expect(ana.titles()).toEqual(["#1 From Ana", "#2 From Ben"]);
	expect(ben.titles()).toEqual(ana.titles());
	expect(filesIn(ben, "issues")).toEqual(filesIn(ana, "issues"));
});

test("accidents don't cost anything", async () => {
	const ana = await pc("ana");
	ana.issues.create(
		ana.project.id,
		[
			{ title: "One", spec: "" },
			{ title: "Two", spec: "" },
		],
		null,
	);
	await ana.sync();
	const files = filesIn(ana, "issues");
	// The whole folder is gone, or all issues are.
	rmSync(ana.folder, { recursive: true });
	await ana.sync();
	expect(filesIn(ana, "issues")).toEqual(files);
	rmSync(join(ana.folder, "issues"), { recursive: true });
	await ana.sync();
	expect(filesIn(ana, "issues")).toEqual(files);
	expect(ana.titles()).toEqual(["#1 One", "#2 Two"]);

	// A file that still has to be merged is left alone, also when the issue changes in the app.
	const file = join(ana.folder, "issues", files[0] ?? "");
	const text = readFileSync(file, "utf8");
	const torn = text.replace(
		/^title:.*$/m,
		"<<<<<<< HEAD\ntitle: A\n=======\ntitle: B\n>>>>>>> x",
	);
	writeFileSync(file, torn);
	ana.issues.update(
		ana.issues.find(ana.project.id, 1).id,
		{ priority: "high" },
		null,
	);
	await ana.sync();
	expect(readFileSync(file, "utf8")).toBe(torn);
	expect(ana.titles()).toEqual(["#1 One", "#2 Two"]);
	// Solved by hand, with the line ends of Windows.
	writeFileSync(
		file,
		text.replace(/^title:.*$/m, "title: By hand").replaceAll("\n", "\r\n"),
	);
	await ana.sync();
	expect(ana.titles()).toEqual(["#1 By hand", "#2 Two"]);
});

test("the same Project in two folders of one PC doesn't mix", async () => {
	const ana = await pc("ana");
	ana.issues.create(ana.project.id, [{ title: "One", spec: "" }], null);
	await ana.sync();
	const path = join(root, "ana", "copy");
	cpSync(ana.project.path, path, { recursive: true });
	const second = { ...ana.project, id: randomUUID(), path };
	await ana.store.saveProject(second);
	const last = all.at(-1);
	await last?.folders.open(second);
	const twin = ana.issues.find(second.id, 1);
	ana.issues.update(twin.id, { title: "Changed" }, null);
	await last?.folders.sync(second.id);
	await ana.sync();
	expect(ana.titles()).toEqual(["#1 One"]);
	const [file = ""] = readdirSync(join(path, FOLDER, "issues"));
	expect(file).toBe(filesIn(ana, "issues")[0] ?? "");
	expect(readFileSync(join(path, FOLDER, "issues", file), "utf8")).toContain(
		"title: Changed",
	);
});

test("a file that was just edited counts at once, and one that can't be read says so", async () => {
	const ana = await pc("ana");
	ana.issues.create(ana.project.id, [{ title: "One", spec: "Old" }], null);
	await ana.sync();
	const [name = ""] = filesIn(ana, "issues");
	const file = join(ana.folder, "issues", name);
	writeFileSync(file, readFileSync(file, "utf8").replace("Old", "By hand"));
	expect(await ana.folders.catchUp(ana.project.id)).toEqual([]);
	expect(ana.issues.find(ana.project.id, 1).spec).toBe("By hand");
	writeFileSync(file, "Without its facts");
	expect(await ana.folders.catchUp(ana.project.id)).toEqual([
		{ path: `issues/${name}`, problem: "It has no facts at the top." },
	]);
	expect(ana.issues.find(ana.project.id, 1).spec).toBe("By hand");
});

test("large files that only lie beside them are never read, and don't start anything", async () => {
	const ana = await pc("ana");
	ana.issues.create(ana.project.id, [{ title: "One", spec: "Old" }], null);
	await ana.sync();
	// Once 4.9 GB of 3D models were read for each changed issue.
	mkdirSync(join(ana.folder, "models", "fox"), { recursive: true });
	const model = join(ana.folder, "models", "fox", "default.glb");
	writeFileSync(model, "a model");
	ana.read.length = 0;
	expect(await ana.folders.catchUp(ana.project.id)).toEqual([]);
	expect(ana.read).toEqual([]);
	ana.issues.create(ana.project.id, [{ title: "Two", spec: "New" }], null);
	await ana.sync();
	expect(ana.read).toEqual([`issues/${filesIn(ana, "issues")[0]}`]);
	expect(readFileSync(model, "utf8")).toBe("a model");
});

test("a file of the folder itself comes back when it's gone", async () => {
	const ana = await pc("ana");
	rmSync(join(ana.folder, "README.md"));
	await ana.folders.catchUp(ana.project.id);
	expect(existsSync(join(ana.folder, "README.md"))).toBe(true);
});
