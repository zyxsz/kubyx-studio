import type { AboutApp } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { KubyxMark } from "@kubyx-studio/ui/components/kubyx-mark";
import {
	SettingGroup,
	SettingRow,
} from "@kubyx-studio/ui/components/rail-dialog";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { locale } from "@kubyx-studio/ui/lib/language";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { showInFolder } from "@/lib/desktop";
import { useOverview } from "@/lib/overview";
import { useStudios } from "@/lib/studios";
import { changeSettings as change } from "./settings-parts";

/** The browser inside the window. */
const webView = () =>
	navigator.userAgent.match(/(?:Edg|Chrome)\/([\d.]+)/)?.[1];

const Fact = ({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) => (
	<SettingRow title={title}>
		<span className="text-muted-foreground text-2sm min-w-0 truncate tabular-nums select-text">
			{children}
		</span>
	</SettingRow>
);

/** What this app is, where it keeps things, and the way back to the introduction. */
export function InfoSettings() {
	const { projects, quietThreads } = useOverview();
	const versions = useStudios()?.versions;
	const [about, setAbout] = React.useState<AboutApp>();
	React.useEffect(() => {
		void attempt(api.settings.about.query()).then(setAbout);
	}, []);
	const size = about
		? `${(about.dataSize / 1024 ** 2).toLocaleString(locale(), { maximumFractionDigits: 0 })} MB`
		: "";
	const studio = versions?.studio.installed;
	const copy = () =>
		void navigator.clipboard
			.writeText(
				[
					`Kubyx Studio ${about?.version}`,
					`Windows: ${about?.windows}`,
					`WebView2: ${webView()}`,
					`Bun: ${about?.bun}`,
					studio && `Roblox Studio: ${studio}`,
				]
					.filter(Boolean)
					.join("\n"),
			)
			.then(() => notify({ title: "Copied" }));
	return (
		<>
			<div className="flex items-center gap-4 px-1">
				<KubyxMark size={48} />
				<div className="min-w-0 flex-1">
					<p className="text-lg font-medium tracking-tight">Kubyx Studio</p>
					<p className="text-muted-foreground text-2sm tabular-nums">
						Version {about?.version ?? "…"}
					</p>
				</div>
				<Button variant="secondary" disabled={!about} onClick={copy}>
					Copy the details
				</Button>
			</div>
			<SettingGroup title="Introduction">
				<SettingRow
					title="See the welcome again"
					detail="What the app can do, from the first screen on. Your games and settings stay as they are."
				>
					<Button
						variant="secondary"
						onClick={() => change({ isWelcomed: false })}
					>
						Show it
					</Button>
				</SettingRow>
				<SettingRow
					title="Tours of the pages"
					detail="Each page explains itself again the next time you open it."
				>
					<Button
						variant="secondary"
						onClick={() => {
							change({ seenTours: [] });
							notify({ title: "The tours are back" });
						}}
					>
						Bring them back
					</Button>
				</SettingRow>
			</SettingGroup>
			<SettingGroup title="On this PC">
				<SettingRow
					title="Your data"
					detail={
						about && (
							<span className="[overflow-wrap:anywhere] select-text">
								{about.dataFolder}
							</span>
						)
					}
				>
					<span className="flex shrink-0 items-center gap-3">
						<span className="text-soft text-xs tabular-nums">{size}</span>
						<Button
							variant="secondary"
							disabled={!about}
							onClick={() => about && showInFolder(about.dataFolder)}
						>
							Open the folder
						</Button>
					</span>
				</SettingRow>
				<Fact title="Projects">{projects.length}</Fact>
				<Fact title="Threads">
					{quietThreads.filter(({ parentId }) => parentId === null).length}
				</Fact>
			</SettingGroup>
			<SettingGroup title="What it runs on">
				<Fact title="Windows">{about?.windows}</Fact>
				<Fact title="WebView2">{webView()}</Fact>
				<Fact title="Bun">{about?.bun}</Fact>
				{studio && <Fact title="Roblox Studio">{studio}</Fact>}
			</SettingGroup>
		</>
	);
}
