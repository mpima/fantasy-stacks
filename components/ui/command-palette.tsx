"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

type CommandItem = {
  id: string;
  label: string;
  hint?: string;
  href?: string;
  action?: () => void;
};

function isMac() {
  if (typeof navigator === "undefined") {
    return false;
  }
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform);
}

export function CommandPalette() {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);

  const commands = useMemo<CommandItem[]>(
    () => [
      { id: "home", label: "Go to Home", hint: "/", href: "/" },
      { id: "leagues", label: "Go to Leagues", hint: "/leagues", href: "/leagues" },
      { id: "new-league", label: "Create New League", hint: "/leagues/new", href: "/leagues/new" },
      { id: "how", label: "Open How It Works", hint: "/how-it-works", href: "/how-it-works" },
      { id: "support", label: "Open Support", hint: "/support", href: "/support" },
      {
        id: "copy-path",
        label: "Copy Current Path",
        hint: pathname ?? "/",
        action: async () => {
          try {
            await navigator.clipboard.writeText(pathname ?? "/");
          } catch {
            // Ignore clipboard failures.
          }
        },
      },
    ],
    [pathname]
  );

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) {
      return commands;
    }
    return commands.filter((command) => {
      return command.label.toLowerCase().includes(term) || (command.hint ?? "").toLowerCase().includes(term);
    });
  }, [commands, query]);

  const closePalette = useCallback(() => {
    setOpen(false);
    setQuery("");
    setSelectedIndex(0);
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const withModifier = isMac() ? event.metaKey : event.ctrlKey;
      if (withModifier && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => {
          const next = !value;
          if (!next) {
            setQuery("");
            setSelectedIndex(0);
          }
          return next;
        });
        return;
      }

      if (!open) {
        return;
      }

      if (event.key === "Escape") {
        closePalette();
        return;
      }

      if (event.key === "ArrowDown") {
        event.preventDefault();
        setSelectedIndex((prev) => Math.min(prev + 1, Math.max(filtered.length - 1, 0)));
        return;
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();
        setSelectedIndex((prev) => Math.max(prev - 1, 0));
        return;
      }

      if (event.key === "Enter") {
        event.preventDefault();
        const active = filtered[selectedIndex];
        if (!active) {
          return;
        }

        if (active.href) {
          router.push(active.href);
        } else if (active.action) {
          void active.action();
        }
        closePalette();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closePalette, filtered, open, router, selectedIndex]);

  useEffect(() => {
    function openPalette() {
      setOpen(true);
    }

    window.addEventListener("fs:open-command-palette", openPalette as EventListener);
    return () => window.removeEventListener("fs:open-command-palette", openPalette as EventListener);
  }, []);

  useEffect(() => {
    if (!open) return;
    const body = document.body;
    const previousOverflow = body.style.overflow;
    body.style.overflow = "hidden";
    return () => {
      body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center px-4 pt-[14vh]"
      style={{ backgroundColor: "var(--color-overlay)" }}
    >
      <div className="w-full max-w-2xl rounded-xl border border-soft bg-surface shadow-card">
        <div className="border-b border-soft p-3">
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Search actions..."
            className="input-field"
            autoFocus
            aria-label="Search commands"
          />
        </div>
        <ul className="max-h-[56vh] overflow-auto py-2">
          {filtered.length ? (
            filtered.map((command, index) => (
              <li key={command.id}>
                <button
                  type="button"
                  className={
                    "flex w-full items-center justify-between px-4 py-2.5 text-left text-sm transition-colors " +
                    (index === selectedIndex ? "bg-surface-soft text-foreground" : "text-muted-foreground hover:bg-surface-soft")
                  }
                  onMouseEnter={() => setSelectedIndex(index)}
                  onClick={() => {
                    if (command.href) {
                      router.push(command.href);
                    } else if (command.action) {
                      void command.action();
                    }
                    closePalette();
                  }}
                >
                  <span>{command.label}</span>
                  {command.hint ? <span className="num text-xs text-muted-foreground">{command.hint}</span> : null}
                </button>
              </li>
            ))
          ) : (
            <li className="px-4 py-3 text-sm text-muted-foreground">No matching commands.</li>
          )}
        </ul>
        <div className="border-t border-soft px-4 py-2 text-xs text-muted-foreground">
          {isMac() ? "Cmd+K" : "Ctrl+K"} to toggle · ↑↓ to navigate · Enter to run
        </div>
      </div>
    </div>
  );
}
