"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { DemoIdentity } from "@/components/demo-identity";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { cn } from "@/lib/utils";

const navigation = [
  { href: "/", label: "Home" },
  { href: "/leagues", label: "My Leagues" },
  { href: "/how-it-works", label: "How it works" },
];

export function AppHeader() {
  const pathname = usePathname() ?? "/";
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  return (
    <header
      className="sticky top-0 z-40 border-b backdrop-blur-2xl"
      style={{
        backgroundColor: "var(--color-background-soft)",
        borderColor: "var(--color-border-soft)",
      }}
    >
      <Container className="flex h-20 items-center gap-6">
        <Link href="/" className="flex items-center gap-3 text-sm font-semibold tracking-[0.3em] text-foreground">
          <span className="text-base font-semibold tracking-tight text-foreground">FantasyStacks</span>
          <span className="pill text-[10px]">ALPHA</span>
        </Link>

        <nav className="hidden items-center gap-1 text-sm text-muted-foreground md:flex">
          {navigation.map((item) => {
            const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "rounded-full px-4 py-2 transition-colors",
                  isActive ? "bg-surface/80 text-foreground" : "hover:text-foreground"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-3">
          <DemoIdentity className="hidden sm:inline-flex" />
          <Button intent="outline" size="sm" href="/leagues" subtle={false}>
            View demo league
          </Button>
          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-soft text-muted-foreground transition-colors hover:text-foreground md:hidden"
            onClick={() => setIsMobileMenuOpen((open) => !open)}
            aria-expanded={isMobileMenuOpen}
            aria-label={isMobileMenuOpen ? "Close menu" : "Open menu"}
          >
            {isMobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </Container>

      {isMobileMenuOpen ? (
        <div
          className="md:hidden"
          style={{
            backgroundColor: "rgba(3,7,18,0.92)",
            borderColor: "var(--color-border-soft)",
          }}
        >
          <Container className="flex flex-col gap-4 py-4">
            {navigation.map((item) => {
              const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center justify-between rounded-2xl border px-4 py-3 text-sm transition-colors",
                    isActive ? "border-accent-soft bg-surface-soft text-foreground" : "border-soft text-muted-foreground hover:text-foreground"
                  )}
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  <span>{item.label}</span>
                  <ArrowIndicator />
                </Link>
              );
            })}
            <div className="flex flex-wrap gap-2 pt-2">
              <DemoIdentity className="w-full justify-center text-center" />
              <Button block intent="secondary" href="/how-it-works" size="md" onClick={() => setIsMobileMenuOpen(false)}>
                How it works
              </Button>
              <Button block href="/leagues" size="md" onClick={() => setIsMobileMenuOpen(false)}>
                Open demo league
              </Button>
            </div>
          </Container>
        </div>
      ) : null}
    </header>
  );
}

function ArrowIndicator() {
  return (
    <span aria-hidden className="text-xs text-muted-foreground">
      ↗
    </span>
  );
}
