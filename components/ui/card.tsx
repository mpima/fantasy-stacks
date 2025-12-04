import { cn } from "@/lib/utils";

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  bordered?: boolean;
  subtle?: boolean;
}

export function Card({
  bordered = true,
  subtle,
  className,
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={cn(
        "surface-card",
        bordered ? "border" : "border-transparent",
        subtle ? "hover:translate-y-0" : undefined,
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}
