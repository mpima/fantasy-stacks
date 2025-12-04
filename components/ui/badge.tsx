import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeStyles = cva(
  "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.28em] transition-colors duration-200",
  {
    variants: {
      tone: {
        default: "border border-soft bg-surface-soft text-muted-foreground",
        accent: "border border-accent-soft bg-accent-soft text-accent",
        positive: "border border-positive-soft bg-positive-soft text-positive",
        warning: "border border-warning-soft bg-warning-soft text-warning",
        outline: "border border-strong bg-transparent text-foreground",
      },
      soft: {
        true: "backdrop-blur-md",
      },
    },
    defaultVariants: {
      tone: "default",
    },
  }
);

export type BadgeProps = React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeStyles>;

export function Badge({ tone, soft, className, children, ...rest }: BadgeProps) {
  return (
    <span className={cn(badgeStyles({ tone, soft }), className)} {...rest}>
      {children}
    </span>
  );
}
