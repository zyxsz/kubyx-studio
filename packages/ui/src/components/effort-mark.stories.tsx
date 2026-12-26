import preview from "#.storybook/preview";
import { EFFORT_PIXELS, type EffortName } from "../lib/effort-pixels";
import { EffortMark } from "./effort-mark";

function Example() {
	return (
		<div className="flex flex-col gap-6">
			{["size-4", "size-16"].map((size) => (
				<div key={size} className="flex items-center gap-6">
					{Object.keys(EFFORT_PIXELS).map((effort) => (
						<button key={effort} type="button" className="grid p-1">
							<EffortMark effort={effort as EffortName} className={size} />
						</button>
					))}
				</div>
			))}
		</div>
	);
}

const meta = preview.meta({ title: "Pixels/Effort", component: Example });

/** From Low to Ultra: spark, moon, planet, galaxy, supernova, black hole. Point at one to see it move. */
export const Efforts = meta.story();
