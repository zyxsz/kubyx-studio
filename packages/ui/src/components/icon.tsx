import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import type { DuoShape } from "@kubyx-studio/ui/lib/duo-icons";
import { playOnce } from "@kubyx-studio/ui/lib/play-once";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

export type IconShape = IconSvgElement | DuoShape;

type IconProps = Omit<React.ComponentProps<"svg">, "ref"> & {
	size?: number;
};

/** One of the app's own icons. It moves when its button is pointed at, and when it turns into another one. */
function DuoIcon({
	icon,
	size,
	className,
	...props
}: IconProps & { icon: DuoShape }) {
	const svg = React.useRef<SVGSVGElement>(null);
	const before = React.useRef(icon);
	React.useEffect(() => {
		if (before.current === icon) return;
		before.current = icon;
		if (svg.current) playOnce(svg.current);
	}, [icon]);
	return (
		<svg
			ref={svg}
			data-slot="icon"
			data-duo=""
			aria-hidden="true"
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			strokeLinecap="round"
			strokeLinejoin="round"
			className={cn(
				"overflow-visible",
				icon.whole && `duo-${icon.whole}`,
				className,
			)}
			{...props}
		>
			{icon.duo.map(([d, attributes], index) => {
				const { "data-around": around, "data-after": after } = attributes;
				return (
					<path
						// biome-ignore lint/suspicious/noArrayIndexKey: the parts of an icon never change places.
						key={index}
						d={d}
						{...attributes}
						style={
							around
								? ({
										transformOrigin: around,
										...(after && { "--after": `${after}ms` }),
									} as React.CSSProperties)
								: undefined
						}
					/>
				);
			})}
		</svg>
	);
}

/** An interface icon: the app's own for things, and HugeIcons for controls, whose line stays the same weight at every size. */
function Icon({
	icon,
	size = 16,
	strokeWidth = size < 16 ? 1.75 : 1.6,
	...props
}: IconProps & {
	icon: IconShape;
	/** Only for controls. */
	strokeWidth?: number;
}) {
	if ("duo" in icon) return <DuoIcon icon={icon} size={size} {...props} />;
	return (
		<HugeiconsIcon
			data-slot="icon"
			aria-hidden="true"
			icon={icon}
			size={size}
			strokeWidth={strokeWidth}
			{...props}
		/>
	);
}

export { Icon };
