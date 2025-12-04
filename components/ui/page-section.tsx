import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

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
    <section className={cn("space-y-8", className)}>
      {(eyebrow || title || description || actions) && (
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-3">
            {eyebrow ? <span className="pill text-[10px] uppercase tracking-[0.32em]">{eyebrow}</span> : null}
            {title ? <h2>{title}</h2> : null}
            {description ? <p className="max-w-2xl text-sm text-muted-foreground">{description}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-3 sm:justify-end">{actions}</div> : null}
        </div>
      )}
      {children}
    </section>
  );
}
