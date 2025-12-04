"use client";

import { useState } from "react";
import { useGuestIdentity } from "@/components/hooks/use-guest-identity";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

export function QuickStartForm() {
  const { username, setUsername } = useGuestIdentity();
  const initial = username ?? "";
  const [input, setInput] = useState(initial);
  const [status, setStatus] = useState<"idle" | "saved">(initial ? "saved" : "idle");
  const [error, setError] = useState<string | null>(null);
  const { push } = useToast();

  const trimmed = input.trim();
  const canSave = trimmed.length >= 3;

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (trimmed.length < 3) {
      setError("Usernames need at least 3 characters.");
      return;
    }
    setUsername(trimmed);
    setError(null);
    setStatus("saved");
    setTimeout(() => setStatus("idle"), 3_000);
    push({ title: "Username saved", description: `Signed in as ${trimmed} on this device.`, tone: "success" });
  }

  return (
    <form className="space-y-3" onSubmit={handleSubmit} aria-live="polite">
      <label className="text-xs font-semibold uppercase tracking-[0.3em] text-muted-foreground">Username</label>
      <input
        type="text"
        value={input}
        minLength={3}
        onChange={(event) => {
          setInput(event.target.value);
          if (error) {
            setError(null);
          }
        }}
        placeholder="Enter a username"
        className="w-full rounded-2xl border border-soft bg-background-soft px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
        aria-describedby="quick-start-hint"
      />
      {error ? <p className="text-xs text-negative">{error}</p> : null}
      {status === "saved" ? (
        <p className="text-xs text-positive" role="status">
          Saved locally—your leagues will stay synced on this device.
        </p>
      ) : null}
      <Button className="w-full justify-center" size="md" type="submit" disabled={!canSave}>
        {status === "saved" ? "Saved" : "Save & continue"}
      </Button>
      <p id="quick-start-hint" className="text-xs text-muted-foreground">
        We store your guest username locally so you can pick up leagues on this device.
      </p>
    </form>
  );
}
