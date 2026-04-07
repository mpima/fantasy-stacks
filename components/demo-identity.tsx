"use client";

import { useState } from "react";
import { useGuestIdentity } from "@/components/hooks/use-guest-identity";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function DemoIdentity({ className }: { className?: string }) {
  const { username, setUsername, clear } = useGuestIdentity();
  const label = username ? `Signed in as ${username}` : "Demo Commissioner";
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState(username ?? "");

  function handleSave() {
    if (input.trim().length < 3) return;
    setUsername(input.trim());
    setOpen(false);
  }

  function handleReset() {
    clear();
    setInput("");
    setOpen(false);
  }

  return (
    <div className={cn("relative", className)}>
      <button
        type="button"
        className="inline-flex items-center gap-2 rounded-md border border-soft bg-surface px-3 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-surface-soft hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Open demo identity settings"
      >
        {label}
      </button>
      {open ? (
        <div className="absolute right-0 z-50 mt-2 w-64 rounded-xl border border-soft bg-surface p-4 shadow-card">
          <p className="text-xs font-medium tracking-[0.08em] text-muted-foreground">Demo mode</p>
          <p className="mt-1 text-xs text-muted-foreground">Data is local/seeded only.</p>
          <label className="input-label mt-3 block">Guest username</label>
          <input
            value={input}
            minLength={3}
            onChange={(e) => setInput(e.target.value)}
            className="input-field mt-2"
            placeholder="Enter a username"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" className="px-3" disabled={input.trim().length < 3} onClick={handleSave}>
              Save
            </Button>
            <Button size="sm" intent="secondary" className="px-3" onClick={handleReset}>
              Reset
            </Button>
            <Button size="sm" intent="ghost" className="px-3" onClick={() => setOpen(false)}>
              Close
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
