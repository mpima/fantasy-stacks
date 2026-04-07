import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({ title, subtitle, actions, className }: PageHeaderProps) {
  return (
    <header
      className={cn(
        "section-shell p-5 sm:p-6",
        "flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div className="space-y-2">
        <p className="text-xs font-semibold tracking-[0.1em] text-muted-foreground">FantasyStacks</p>
        <h1 className="text-[2rem] sm:text-[2.35rem]">{title}</h1>
        {subtitle ? <p className="max-w-2xl text-sm leading-7 text-muted-foreground">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-3 sm:justify-end">{actions}</div> : null}
    </header>
  );
}
