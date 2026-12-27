import { expect, test } from "bun:test";
import { z } from "zod";
import { claudeWindows, mergeUsage } from "../agents/usage";
import {
	appSkills,
	describeUsage,
	type KubyxRole,
	kubyxPrompt,
	kubyxSkills,
	sharedSkillTool,
	skillText,
	skillTool,
	withAppSkills,
} from "./kubyx";

const load = (role: KubyxRole, name: string) => skillTool(role).run({ name });

test("every skill a prompt names can be loaded, and the other way round", async () => {
	for (const role of ["main", "lead", "helper"] as const) {
		const prompt = kubyxPrompt(role);
		for (const name of Object.keys(kubyxSkills)) {
			const isListed = prompt.includes(`- **${name}**`);
			const isAllowed = z
				.object(skillTool(role).input)
				.safeParse({ name }).success;
			expect(isListed).toBe(isAllowed);
			if (isListed)
				expect(await load(role, name)).toBe(
					skillText(name as keyof typeof kubyxSkills, null),
				);
		}
	}
	// Someone with one task doesn't lead others or hold a council.
	expect(kubyxPrompt("helper")).not.toContain("orchestration");
	expect(kubyxPrompt("lead")).toContain("orchestration");
});

test("skills only name tools and skills that exist", () => {
	const known =
		/^(studio_(look|run|picture|playtest|entry|more|save|show|publish|close|upload|pull|copy|setup)|issue_\w+|memory_\w+|design_(list|guide|kit|look|pictures|comments)|model_(list|way|publish|start|progress|show|look|review|comments|groups|paces)|blender_run|page_(check|show)|browser_(open|look|act|run)|delegate|message_delegate|notify_user|user_playtest|goal|show_beside|work_alone|image_(generate|models|choose|costs)|kubyx_skill)$/;
	const texts = Object.values(kubyxSkills).flatMap((skill) => [
		skill.text,
		...("ways" in skill ? Object.values(skill.ways) : []),
	]);
	for (const text of texts) {
		for (const [, name = ""] of text.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)) {
			if (
				!["blocked_by", "keep_playing", "execute_luau", "save_to"].includes(
					name,
				)
			)
				expect(name).toMatch(known);
		}
		for (const [, name = ""] of text.matchAll(/\b[Ll]oad (?:the )?([\w-]+)/g)) {
			expect(Object.keys(kubyxSkills)).toContain(name);
		}
	}
});

test("a skill the user tags reaches every agent, unless it's the user's own", async () => {
	expect(appSkills.map(({ name }) => name)).toContain("bring-designs");
	const text = kubyxSkills["bring-designs"].text.trim();
	const parts = [
		{ type: "text" as const, text: "Do $bring-designs" },
		{ type: "skill" as const, name: "bring-designs" },
		{ type: "skill" as const, name: "something-else" },
	];
	const [first, skill, other] = withAppSkills(parts);
	expect([first, other]).toEqual([parts[0], parts[2]]);
	expect(skill).toMatchObject({ type: "text" });
	expect(skill?.type === "text" && skill.text).toContain(text);
	expect(withAppSkills(parts, ["bring-designs"])).toEqual(parts);
	expect(await sharedSkillTool().run({ name: "bring-designs" })).toBe(text);
});

test("usage reads like a sentence", () => {
	expect(describeUsage({})).toBe("");
	expect(
		describeUsage({
			claude: mergeUsage(undefined, {
				windows: claudeWindows({
					five_hour: { utilization: 13.7, resets_at: null },
					seven_day: { utilization: 21, resets_at: null },
				}),
			}),
			codex: null,
		}),
	).toBe("Claude used 14% of its 5-hour limit, 21% of its weekly limit.");
});

test("the 3D skill has the part for how this Project makes its models", async () => {
	const load = (way: "blender" | "code" | null) =>
		sharedSkillTool(() => way).run({ name: "3d" });
	expect(await load("blender")).toContain("# In Blender");
	expect(await load("blender")).not.toContain("# In native code");
	expect(await load("code")).toContain("# In native code");
	expect(await load(null)).toContain("# Not chosen yet");
	expect(
		await sharedSkillTool(() => "code").run({ name: "3d", way: "blender" }),
	).toContain("# In Blender");
});
