import { cn } from "@/lib/utils";

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  bordered?: boolean;
  subtle?: boolean;
  level?: 1 | 2 | 3;
}

export function Card({
  bordered = true,
  subtle,
  level = 1,
  className,
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={cn(
        "surface-card",
        bordered ? "border" : "border-transparent",
        subtle ? "shadow-none hover:shadow-none hover:translate-y-0" : undefined,
        className
      )}
      data-level={level}
      {...rest}
    >
      {children}
    </div>
  );
}
