"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { cn } from "@/lib/utils";

const navigation = [
  { href: "/", label: "Home" },
  { href: "/leagues", label: "Leagues" },
  { href: "/help", label: "Help" },
  { href: "/how-it-works", label: "How it works" },
];

export function AppHeader() {
  const pathname = usePathname() ?? "/";
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  return (
    <header
      className="sticky top-0 z-40 border-b backdrop-blur-xl"
      style={{
        backgroundColor: "rgba(255, 255, 255, 0.84)",
        borderColor: "var(--color-border-soft)",
        boxShadow: "0 1px 0 rgba(255,255,255,0.72), 0 10px 22px -22px rgba(16,24,40,0.32)",
      }}
    >
      <Container className="flex h-16 items-center gap-6">
        <Link href="/" className="text-sm font-semibold tracking-tight text-foreground">
          FantasyStacks
        </Link>

        <nav className="hidden items-center gap-1 text-sm text-muted-foreground md:flex">
          {navigation.map((item) => {
            const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "nav-link rounded-md px-3 py-2 transition-[color,background-color,box-shadow]",
                  isActive
                    ? "nav-link-active bg-surface text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.76)]"
                    : "hover:bg-surface-soft hover:text-foreground"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            className="hidden rounded-md border border-soft bg-surface px-2.5 py-1 text-xs text-muted-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.74)] transition-[color,background-color,border-color,transform] hover:-translate-y-px hover:border-strong hover:bg-surface-soft hover:text-foreground md:inline-flex"
            onClick={() => window.dispatchEvent(new Event("fs:open-command-palette"))}
            aria-label="Open command palette"
          >
            Ctrl K
          </button>
          <Button intent="secondary" size="sm" href="/leagues">
            Open leagues
          </Button>
          <button
            type="button"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-soft bg-surface text-muted-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.74)] transition-[color,background-color,border-color,transform] hover:-translate-y-px hover:border-strong hover:bg-surface-soft hover:text-foreground md:hidden"
            onClick={() => setIsMobileMenuOpen((open) => !open)}
            aria-expanded={isMobileMenuOpen}
            aria-label={isMobileMenuOpen ? "Close menu" : "Open menu"}
          >
            {isMobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </Container>

      {isMobileMenuOpen ? (
        <div
          className="border-t md:hidden"
          style={{
            borderColor: "var(--color-border-soft)",
            backgroundColor: "rgba(255, 255, 255, 0.94)",
          }}
        >
          <Container className="flex flex-col gap-2 py-3">
            {navigation.map((item) => {
              const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "rounded-md px-3 py-2 text-sm transition-colors",
                    isActive ? "bg-surface text-foreground" : "text-muted-foreground hover:bg-surface hover:text-foreground"
                  )}
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  {item.label}
                </Link>
              );
            })}
          </Container>
        </div>
      ) : null}
    </header>
  );
}
