import "@fontsource-variable/fredoka";
import {
	type Device,
	SelectionOutline,
} from "../../src/components/design-preview";
import { Icon } from "../../src/components/icon";
import { SettingsIcon } from "../../src/lib/icons";
import skyPc from "./art/sky-pc.svg";
import skyPhone from "./art/sky-phone.svg";
import skyTablet from "./art/sky-tablet.svg";
import "./welcome-screen.css";

const skies = { pc: skyPc, tablet: skyTablet, phone: skyPhone };

export function WelcomeScreen({
	device,
	selected = false,
}: {
	device: Device;
	selected?: boolean;
}) {
	return (
		<div className="welcome" data-device={device}>
			<img src={skies[device]} alt="" />
			<div className="gh">
				<span className="pill">
					<span className="coin" />
					12,450
				</span>
				<span className="pill">
					<span className="gem" />
					86
				</span>
			</div>
			<div className="logo">
				<span>Sky Islands</span>
				<p>Build your island. Rule the sky.</p>
			</div>
			<div className="acts">
				<span className="gbtn go">
					Play
					{selected && (
						<SelectionOutline
							handles={device === "pc"}
							className={device === "pc" ? undefined : "-inset-[3px] border"}
						/>
					)}
				</span>
				<span className="gbtn">Shop</span>
				<span className="gbtn sq">
					<Icon icon={SettingsIcon} strokeWidth={2.2} />
				</span>
			</div>
			<div className="gift">
				<span className="box" />
				<span>
					<b>Daily reward</b>
					<small>Ready to open</small>
				</span>
			</div>
		</div>
	);
}

/** The Play button on its own, for chips and the selection bar. */
export function PlayButtonSample({ large = false }: { large?: boolean }) {
	return (
		<span
			style={{
				font: `600 ${large ? 13 : 11}px/${large ? 23 : 18}px "Fredoka Variable"`,
				height: large ? 24 : 20,
				padding: large ? "0 13px" : "0 9px",
				borderRadius: large ? 8 : 7,
				marginBottom: 2,
				color: "#fff",
				textShadow: "0 1px 0 #2a8a3d",
				background: "linear-gradient(#7ee07a, #43b856 60%, #37a84c)",
				boxShadow: "inset 0 1px 0 rgb(255 255 255 / 55%), 0 2px 0 #23803a",
			}}
		>
			Play
		</span>
	);
}
