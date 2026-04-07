import { cn } from "@/lib/utils";
import type { ReactNode } from "react";
import { RevealOnScroll } from "@/components/ui/reveal-on-scroll";

interface PageSectionProps {
  eyebrow?: string;
  title?: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
  children?: ReactNode;
}

export function PageSection({ eyebrow, title, description, actions, className, children }: PageSectionProps) {
  return (
    <RevealOnScroll className={cn("space-y-6", className)}>
      {(eyebrow || title || description || actions) && (
        <div className="section-shell flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
          <div className="space-y-2">
            {eyebrow ? <span className="text-xs font-semibold tracking-[0.1em] text-muted-foreground">{eyebrow}</span> : null}
            {title ? <h2 className="text-[1.55rem] sm:text-[1.75rem]">{title}</h2> : null}
            {description ? <p className="max-w-2xl text-sm leading-7 text-muted-foreground">{description}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-3 sm:justify-end">{actions}</div> : null}
        </div>
      )}
      {children}
    </RevealOnScroll>
  );
}
