import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { Spinner } from "@kubyx-studio/ui/components/spinner";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";

const buttonVariants = cva(
	[
		"ease-swift relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full font-medium whitespace-nowrap transition-colors duration-100 select-none aria-busy:cursor-progress! data-disabled:cursor-not-allowed",
		focusRing,
	],
	{
		variants: {
			variant: {
				/** The one next action on a screen. */
				default:
					"bg-primary text-primary-foreground not-data-disabled:active:bg-primary-pressed not-data-disabled:hover:bg-primary-hover data-disabled:bg-muted data-disabled:text-faint",
				/** Everything beside the main action. */
				secondary:
					"bg-secondary text-secondary-foreground not-data-disabled:active:bg-secondary-pressed not-data-disabled:hover:bg-secondary-hover data-disabled:text-faint",
				outline:
					"text-foreground inset-ring-border not-data-disabled:active:bg-secondary not-data-disabled:hover:inset-ring-foreground/28 data-disabled:text-faint inset-ring",
				/** Icon buttons and quiet actions. */
				ghost:
					"text-muted-foreground not-data-disabled:active:bg-pressed not-data-disabled:hover:bg-selected not-data-disabled:hover:text-foreground data-disabled:text-faint data-popup-open:bg-selected data-popup-open:text-foreground",
				/** Confirms something that can't be undone. */
				destructive:
					"bg-destructive-solid data-disabled:bg-muted data-disabled:text-faint text-white not-data-disabled:hover:bg-[#bd2a30] not-data-disabled:active:bg-[#9b2227]",
				/** Leads to something destructive, before it's confirmed. */
				"destructive-soft":
					"bg-destructive/16 text-destructive not-data-disabled:hover:bg-destructive/26 not-data-disabled:active:bg-destructive-solid data-disabled:bg-muted data-disabled:text-faint not-data-disabled:active:text-white",
				link: "text-foreground decoration-foreground/30 hover:decoration-foreground underline underline-offset-4",
			},
			size: {
				sm: "h-6 px-2.5 text-xs",
				default: "text-2sm h-7 px-3.5",
				lg: "h-8 px-4 text-sm",
				"icon-sm": "size-6",
				icon: "size-7",
				"icon-lg": "size-8",
			},
		},
		defaultVariants: { variant: "default", size: "default" },
	},
);

function Button({
	className,
	variant,
	size,
	loading = false,
	disabled,
	onClick,
	children,
	...props
}: ButtonPrimitive.Props &
	VariantProps<typeof buttonVariants> & {
		/** Swaps the label for a spinner without changing the button's size. */
		loading?: boolean;
	}) {
	return (
		<ButtonPrimitive
			data-slot="button"
			aria-busy={loading || undefined}
			disabled={disabled || loading}
			// Whoever pressed it with the keyboard stays where they are.
			focusableWhenDisabled={loading}
			className={cn(buttonVariants({ variant, size }), className)}
			onClick={loading ? undefined : onClick}
			{...props}
		>
			{loading ? (
				<>
					<span className="invisible inline-flex items-center gap-1.5">
						{children}
					</span>
					<Spinner className="absolute" />
				</>
			) : (
				children
			)}
		</ButtonPrimitive>
	);
}

export { Button, buttonVariants };
