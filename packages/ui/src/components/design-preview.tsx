import { Icon } from "@kubyx-studio/ui/components/icon";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import {
	AllSizesIcon,
	PcIcon,
	PhoneIcon,
	TabletIcon,
} from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

type Device = "pc" | "tablet" | "phone";
type PreviewSize = "all" | Device;

const devices = {
	pc: {
		name: "PC",
		resolution: "1920 × 1080",
		frame: "rounded-[11px] p-[5px]",
		screen: "aspect-video rounded-[7px]",
	},
	tablet: {
		name: "Tablet",
		resolution: "1024 × 768",
		frame: "rounded-[17px] p-2",
		screen: "aspect-4/3 rounded-[10px]",
	},
	phone: {
		name: "Phone",
		resolution: "844 × 390",
		frame: "rounded-[17px] p-[5px]",
		screen: "aspect-[844/390] rounded-[13px]",
	},
} as const;

/** A Design inside a device. The screen is a container, so the Design can size itself with cqw units. */
function DeviceFrame({
	device,
	className,
	children,
	...props
}: React.ComponentProps<"figure"> & { device: Device }) {
	const { name, resolution, frame, screen } = devices[device];
	return (
		<figure
			data-slot="device-frame"
			className={cn("min-w-0", className)}
			{...props}
		>
			<figcaption className="text-foreground mb-2 flex gap-[7px] text-xs font-medium whitespace-nowrap">
				{name}
				<span className="font-normal text-[#b9b7bf]">{resolution}</span>
			</figcaption>
			<div
				className={cn(
					"bg-[linear-gradient(160deg,#4a4852,#222126_22%,#17161a_70%,#2c2a31)] shadow-[inset_0_0_0_1px_rgb(255_255_255/9%),inset_0_1px_0_rgb(255_255_255/22%),0_2px_5px_rgb(0_0_0/50%),0_22px_34px_-14px_rgb(0_0_0/75%)]",
					frame,
				)}
			>
				<div className={cn("@container relative overflow-hidden", screen)}>
					{children}
				</div>
			</div>
		</figure>
	);
}

/** One Design at phone, tablet and PC sizes, or just one of them larger. */
function DesignPreview({
	size,
	className,
	children,
	...props
}: Omit<React.ComponentProps<"div">, "children"> & {
	size: PreviewSize;
	children: (device: Device) => React.ReactNode;
}) {
	// Leaves room for the labels and the selection bar, so everything fits at any height.
	const fit = "w-[min(100%,calc((100cqh-185px)/1.02))]";
	return (
		<div
			data-slot="design-preview"
			className={cn(
				"relative flex min-h-0 flex-1 flex-col items-center justify-center gap-[clamp(24px,7vh,60px)] px-[17px] pb-[62px]",
				className,
			)}
			{...props}
		>
			{size === "all" ? (
				<>
					<DeviceFrame device="pc" className={fit}>
						{children("pc")}
					</DeviceFrame>
					<div className={cn("flex items-end gap-4.5", fit)}>
						<DeviceFrame device="tablet" className="w-[59.5%] shrink-0">
							{children("tablet")}
						</DeviceFrame>
						<DeviceFrame device="phone" className="flex-1">
							{children("phone")}
						</DeviceFrame>
					</div>
				</>
			) : (
				<DeviceFrame device={size} className="w-full">
					{children(size)}
				</DeviceFrame>
			)}
		</div>
	);
}

const sizes = [
	{ value: "all", label: "All sizes", icon: AllSizesIcon },
	{ value: "pc", label: "PC", icon: PcIcon },
	{ value: "tablet", label: "Tablet", icon: TabletIcon },
	{ value: "phone", label: "Phone", icon: PhoneIcon },
] as const;

function PreviewSizeSwitch({
	value,
	onValueChange,
	className,
}: {
	value: PreviewSize;
	onValueChange: (value: PreviewSize) => void;
	className?: string;
}) {
	return (
		<SegmentedControl
			aria-label="Preview size"
			value={value}
			onValueChange={onValueChange}
			className={className}
		>
			{sizes.map((size) => (
				<SegmentedControlItem
					key={size.value}
					value={size.value}
					aria-label={size.label}
					title={size.label}
				>
					<Icon icon={size.icon} size={15} />
				</SegmentedControlItem>
			))}
		</SegmentedControl>
	);
}

/** Marks the selected part of a Design. Put it inside that part, which must be positioned. */
function SelectionOutline({
	handles = false,
	className,
}: {
	handles?: boolean;
	className?: string;
}) {
	return (
		<span
			data-slot="selection-outline"
			aria-hidden="true"
			className={cn(
				"pointer-events-none absolute -inset-[5px] rounded-[calc(0.75em+5px)] border-[1.5px] border-white shadow-[0_0_0_1px_rgb(19_18_22/45%),inset_0_0_0_1px_rgb(19_18_22/25%)]",
				className,
			)}
		>
			{handles &&
				[
					"-top-1 -left-1",
					"-top-1 -right-1",
					"-bottom-1 -left-1",
					"-right-1 -bottom-1",
				].map((corner) => (
					<span
						key={corner}
						className={cn(
							"absolute size-[7px] rounded-[2px] bg-white shadow-[0_0_0_1px_rgb(19_18_22/50%),0_1px_2px_rgb(0_0_0/40%)]",
							corner,
						)}
					/>
				))}
		</span>
	);
}

/** Says what's selected in the Design. */
function SelectionBar({
	media,
	title,
	detail,
	className,
	children,
	...props
}: Omit<React.ComponentProps<"div">, "title"> & {
	media?: React.ReactNode;
	title: React.ReactNode;
	detail: React.ReactNode;
}) {
	return (
		<div
			data-slot="selection-bar"
			className={cn(
				"absolute inset-x-2.5 bottom-2.5 flex h-13.5 items-center gap-3 rounded-2xl bg-[#16151a]/55 pr-3 pl-3.5",
				className,
			)}
			{...props}
		>
			{media}
			<div className="min-w-0 flex-1">
				<div className="text-2sm truncate font-medium">{title}</div>
				<div className="truncate text-xs text-[#b0aeb6]">{detail}</div>
			</div>
			{children}
		</div>
	);
}

export {
	DesignPreview,
	type Device,
	DeviceFrame,
	type PreviewSize,
	PreviewSizeSwitch,
	SelectionBar,
	SelectionOutline,
};
