import { playOnce } from "@kubyx-studio/ui/lib/play-once";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

// The app's own icons for its pages: a solid shape in a quiet tone, with one detail in the strong one. How each of them
// moves is in styles/rail-icons.css.

const shapes = {
	issues: (
		<>
			<rect
				className="tone"
				fill="currentColor"
				x="4"
				y="4"
				width="16"
				height="17.5"
				rx="4.5"
			/>
			<rect
				className="ink clip"
				fill="currentColor"
				x="8"
				y="2"
				width="8"
				height="4.5"
				rx="2.25"
			/>
			<path
				className="ink check"
				stroke="currentColor"
				strokeWidth="2"
				pathLength={1}
				d="M8.5 13.75l2.5 2.5 4.75-5"
			/>
		</>
	),
	designs: (
		<>
			<rect
				className="ink"
				x="2"
				y="3"
				width="20"
				height="5"
				rx="2"
				fill="currentColor"
			/>
			<rect
				className="tone rail"
				x="2"
				y="10"
				width="6"
				height="11"
				rx="2"
				fill="currentColor"
			/>
			<rect
				className="tone pane"
				x="10"
				y="10"
				width="12"
				height="11"
				rx="2"
				fill="currentColor"
			/>
		</>
	),
	models: (
		<>
			<path
				className="ink lid"
				fill="currentColor"
				stroke="currentColor"
				strokeWidth="1.5"
				d="M12 3.25l7 3.75-7 3.75-7-3.75z"
			/>
			<path
				className="tone west"
				fill="currentColor"
				stroke="currentColor"
				strokeWidth="1.5"
				d="M4.25 10l6.5 3.5v7l-6.5-3.5z"
			/>
			<path
				className="tone east"
				fill="currentColor"
				stroke="currentColor"
				strokeWidth="1.5"
				d="M19.75 10l-6.5 3.5v7l6.5-3.5z"
			/>
		</>
	),
	sounds: (
		<>
			<rect
				className="tone edge"
				fill="currentColor"
				x="1.75"
				y="8.75"
				width="3.75"
				height="6.5"
				rx="1.875"
			/>
			<rect
				className="ink low"
				fill="currentColor"
				x="7.25"
				y="5"
				width="3.75"
				height="14"
				rx="1.875"
			/>
			<rect
				className="ink high"
				fill="currentColor"
				x="12.75"
				y="2"
				width="3.75"
				height="20"
				rx="1.875"
			/>
			<rect
				className="tone edge"
				fill="currentColor"
				x="18.25"
				y="8.75"
				width="3.75"
				height="6.5"
				rx="1.875"
			/>
		</>
	),
	workflows: (
		<>
			<rect
				className="ink first"
				fill="currentColor"
				x="8.5"
				y="2"
				width="7"
				height="7"
				rx="2.5"
			/>
			<path
				className="ink link"
				stroke="currentColor"
				strokeWidth="2"
				pathLength={1}
				d="M12 9v2.5H8a2 2 0 0 0-2 2v.5"
			/>
			<path
				className="ink link"
				stroke="currentColor"
				strokeWidth="2"
				pathLength={1}
				d="M12 9v2.5h4a2 2 0 0 1 2 2v.5"
			/>
			<rect
				className="tone next"
				fill="currentColor"
				x="2.5"
				y="15"
				width="7"
				height="7"
				rx="2.5"
			/>
			<rect
				className="tone next"
				fill="currentColor"
				x="14.5"
				y="15"
				width="7"
				height="7"
				rx="2.5"
			/>
		</>
	),
	places: (
		<>
			<g className="pin">
				<path
					className="tone"
					fill="currentColor"
					d="M12 22c-1 0-8-5.6-8-12a8 8 0 0 1 16 0c0 6.4-7 12-8 12z"
				/>
				<circle className="ink eye" fill="currentColor" cx="12" cy="10" r="3" />
			</g>
		</>
	),
	playtests: (
		<>
			<g className="pad">
				<path
					className="tone"
					fill="currentColor"
					d="M7.25 5h9.5c2.4 0 4.2 1.6 4.6 3.9l1 5.7c.4 2.4-1.2 4.4-3.3 4.4-1.2 0-2.2-.5-2.9-1.4L14.75 16h-5.5l-1.4 1.6c-.7.9-1.7 1.4-2.9 1.4-2.1 0-3.7-2-3.3-4.4l1-5.7C3.05 6.6 4.85 5 7.25 5z"
				/>
				<path
					className="ink cross"
					stroke="currentColor"
					strokeWidth="2"
					d="M8 8.5v4M6 10.5h4"
				/>
				<circle
					className="ink b"
					fill="currentColor"
					cx="14.75"
					cy="11.75"
					r="1.35"
				/>
				<circle
					className="ink a"
					fill="currentColor"
					cx="17.25"
					cy="9.25"
					r="1.35"
				/>
			</g>
		</>
	),
	studios: (
		<>
			<g className="turn">
				<rect
					className="tone"
					fill="currentColor"
					x="4"
					y="4"
					width="16"
					height="16"
					rx="4"
					transform="rotate(15 12 12)"
				/>
			</g>
			<g className="core">
				<rect
					className="ink"
					fill="currentColor"
					x="9"
					y="9"
					width="6"
					height="6"
					rx="1.5"
					transform="rotate(15 12 12)"
				/>
			</g>
		</>
	),
	memory: (
		<>
			<rect
				className="tone"
				x="4"
				y="2"
				width="17"
				height="20"
				rx="3.5"
				fill="currentColor"
			/>
			<path
				className="ink"
				d="M2.5 7H6m-3.5 5H6m-3.5 5H6"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
			<path
				className="ink mark"
				fill="currentColor"
				d="M12 2h5v9q0 .9-.75.4L14.5 10l-1.75 1.4Q12 11.9 12 11Z"
			/>
		</>
	),
	settings: (
		<>
			<g className="tone gear" fill="currentColor">
				<circle cx="12" cy="12" r="7.75" />
				<rect
					x="9.75"
					y="2"
					width="4.5"
					height="20"
					rx="1.75"
					transform="rotate(0 12 12)"
				/>
				<rect
					x="9.75"
					y="2"
					width="4.5"
					height="20"
					rx="1.75"
					transform="rotate(45 12 12)"
				/>
				<rect
					x="9.75"
					y="2"
					width="4.5"
					height="20"
					rx="1.75"
					transform="rotate(90 12 12)"
				/>
				<rect
					x="9.75"
					y="2"
					width="4.5"
					height="20"
					rx="1.75"
					transform="rotate(135 12 12)"
				/>
			</g>
			<circle
				className="ink hub"
				stroke="currentColor"
				strokeWidth="2"
				cx="12"
				cy="12"
				r="3"
			/>
		</>
	),
} satisfies Record<string, React.ReactNode>;

export type RailIconName = keyof typeof shapes;

/** Between one icon and the next when the app opens, in milliseconds. */
const STAGGER = 70;

/**
 * An icon that moves once when it appears, and once each time `play` is called. It always moves to the end, where it looks
 * the way it does at rest, so it never jumps back.
 */
function RailIcon({
	name,
	order = 0,
	ref,
	className,
}: {
	name: RailIconName;
	/** Its place in the row, so they appear one after another. */
	order?: number;
	ref?: React.Ref<{ play: () => void }>;
	className?: string;
}) {
	const svg = React.useRef<SVGSVGElement>(null);
	const play = React.useCallback(() => {
		if (svg.current) playOnce(svg.current);
	}, []);
	React.useImperativeHandle(ref, () => ({ play }), [play]);
	React.useEffect(() => {
		const timer = setTimeout(play, 200 + order * STAGGER);
		return () => clearTimeout(timer);
	}, [play, order]);
	return (
		<svg
			ref={svg}
			aria-hidden="true"
			data-slot="rail-icon"
			viewBox="0 0 24 24"
			fill="none"
			strokeLinecap="round"
			strokeLinejoin="round"
			className={cn("size-6 overflow-visible", `i-${name}`, className)}
		>
			{shapes[name]}
		</svg>
	);
}

export { RailIcon };
