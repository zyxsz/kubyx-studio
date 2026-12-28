import type { ElevenLabsKey, SoundMaker } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import {
	SettingGroup,
	SettingRow,
} from "@kubyx-studio/ui/components/rail-dialog";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import { Switch } from "@kubyx-studio/ui/components/switch";
import { locale } from "@kubyx-studio/ui/lib/language";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { creditsOf } from "@/lib/game-sounds";
import { useOverview } from "@/lib/overview";
import { KeySetting } from "./image-settings";
import { changeSettings } from "./settings-parts";

const dayOf = (at: number) =>
	new Date(at).toLocaleDateString(locale(), {
		day: "numeric",
		month: "long",
		year: "numeric",
	});

/** "creator" as "Creator" */
const planOf = (plan: string) =>
	plan
		.replace(/_\d.*$/, "")
		.replaceAll("_", " ")
		.replace(/^./, (first) => first.toUpperCase());

/** Whose key it is, what's left, and until when. */
function Account({ account }: { account: ElevenLabsKey }) {
	const { email, name, plan, used, limit, renewsAt, endsAt } = account;
	const [isAsking, setIsAsking] = React.useState(false);
	const refresh = async () => {
		setIsAsking(true);
		await attempt(api.sound.refresh.mutate());
		setIsAsking(false);
	};
	// What's left changes elsewhere too.
	React.useEffect(() => {
		void api.sound.refresh.mutate().catch(() => {});
	}, []);
	if (account.isLimited) {
		return (
			<SettingRow
				title="Account"
				detail="The key works, but it may not read the account. Give it the right “User: read” on ElevenLabs to see whose it is and what’s left."
			/>
		);
	}
	const [left, all] =
		used !== null && limit !== null ? creditsOf(used, limit, locale()) : [];
	return (
		<>
			<SettingRow
				title="Account"
				detail={plan ? `Plan: ${planOf(plan)}` : undefined}
			>
				<span className="truncate select-text">
					{email ?? name ?? "ElevenLabs doesn’t say"}
				</span>
			</SettingRow>
			{left !== undefined && (
				<SettingRow
					title="Credits left"
					detail={
						endsAt
							? `The plan ends on ${dayOf(endsAt)}, and the credits with it.`
							: renewsAt
								? `They renew on ${dayOf(renewsAt)}.`
								: "ElevenLabs doesn’t say when they renew."
					}
				>
					<span className="flex items-center gap-3 tabular-nums">
						{`${left} of ${all}`}
						<Button
							variant="ghost"
							loading={isAsking}
							onClick={() => void refresh()}
						>
							Look again
						</Button>
					</span>
				</SettingRow>
			)}
		</>
	);
}

function Maker({
	title,
	detail,
	value,
	hasKey,
	onChange,
}: {
	title: string;
	detail: string;
	value: SoundMaker;
	hasKey: boolean;
	onChange: (maker: SoundMaker) => void;
}) {
	return (
		<SettingRow title={title} detail={detail}>
			<SegmentedControl
				aria-label={title}
				value={value}
				onValueChange={(next: SoundMaker) => onChange(next)}
			>
				<SegmentedControlItem value="codex">Codex</SegmentedControlItem>
				<SegmentedControlItem value="elevenlabs" disabled={!hasKey}>
					ElevenLabs
				</SegmentedControlItem>
			</SegmentedControl>
		</SettingRow>
	);
}

/** Whether agents make sounds, and what makes them. */
export function SoundSettings() {
	const { settings, elevenLabs, signedIn } = useOverview();
	return (
		<>
			<SettingGroup>
				<SettingRow
					title="Agents can make sounds"
					detail="Sound effects, ambience and music. GPT-6.3 Astra listens to them, on your ChatGPT plan."
				>
					<Switch
						aria-label="Agents can make sounds"
						checked={settings.sounds}
						onCheckedChange={(sounds) => changeSettings({ sounds })}
					/>
				</SettingRow>
			</SettingGroup>
			<SettingGroup
				title="What makes them"
				detail={
					signedIn.codex === false
						? "Codex isn’t signed in, so only ElevenLabs can make them."
						: "Codex is part of your ChatGPT plan. ElevenLabs uses your credits."
				}
			>
				<Maker
					title="Effects and ambience"
					detail="On ElevenLabs, a second takes 40 credits."
					value={settings.soundMaker}
					hasKey={elevenLabs !== null}
					onChange={(soundMaker) => changeSettings({ soundMaker })}
				/>
				<Maker
					title="Music"
					detail="Only ElevenLabs sings. It needs a paid plan there."
					value={settings.musicMaker}
					hasKey={elevenLabs !== null}
					onChange={(musicMaker) => changeSettings({ musicMaker })}
				/>
			</SettingGroup>
			<SettingGroup title="ElevenLabs">
				<KeySetting
					name="ElevenLabs"
					hasKey={elevenLabs !== null}
					problem={elevenLabs?.problem}
					detail="For sound effects with SFX v3, and for music."
					page="https://elevenlabs.io/app/developers/api-keys"
					save={(key) => api.sound.key.mutate({ key })}
				/>
				{elevenLabs && <Account account={elevenLabs} />}
			</SettingGroup>
		</>
	);
}
