"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";

type FormState = {
  name: string;
  season: string;
  scoringNotes: string;
  description: string;
  draftBudget: string;
};

const DEFAULT_VALUES: FormState = {
  name: "",
  season: "2025",
  scoringNotes: "Head-to-head • Market impact",
  description: "",
  draftBudget: "100000",
};

export function CreateLeagueForm() {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(DEFAULT_VALUES);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const { push } = useToast();

  function handleChange(event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  function buildPayload() {
    const start = new Date(`${form.season}-01-01T00:00:00Z`);
    const end = new Date(`${form.season}-12-31T23:59:59Z`);
    return {
      name: form.name.trim(),
      description: form.description.trim() || null,
      startDate: start.toISOString(),
      endDate: end.toISOString(),
      isPublic: true,
      maxTeams: 10,
      scoringNotes: form.scoringNotes.trim() || null,
      draftBudget: Number(form.draftBudget) || 0,
    };
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!form.name.trim()) {
      setError("League name is required.");
      return;
    }

    startTransition(async () => {
      try {
        const response = await fetch("/api/leagues", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildPayload()),
        });

        if (!response.ok) {
          const body = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error ?? "Failed to create league");
        }

        const league = (await response.json()) as { id: string };
        setForm(DEFAULT_VALUES);
        push({ title: "League created", description: "Taking you to the new league dashboard.", tone: "success" });
        router.push(`/leagues/${league.id}`);
      } catch (err) {
        const message = err instanceof Error ? err.message : "Something went wrong creating the league.";
        setError(message);
        push({ title: "Could not create league", description: message, tone: "error" });
      }
    });
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
      <Card className="p-8">
        <form className="space-y-6" onSubmit={handleSubmit} aria-live="polite">
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase tracking-[0.3em] text-muted-foreground">League name</label>
            <input
              name="name"
              value={form.name}
              onChange={handleChange}
              placeholder="Wall Street Elite"
              required
              className="w-full rounded-2xl border border-soft bg-background-soft px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-[0.3em] text-muted-foreground">Season</label>
              <input
                name="season"
                value={form.season}
                onChange={handleChange}
                placeholder="2025"
                className="w-full rounded-2xl border border-soft bg-background-soft px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-[0.3em] text-muted-foreground">Scoring notes</label>
              <input
                name="scoringNotes"
                value={form.scoringNotes}
                onChange={handleChange}
                className="w-full rounded-2xl border border-soft bg-background-soft px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-[0.3em] text-muted-foreground">Draft budget</label>
              <input
                name="draftBudget"
                value={form.draftBudget}
                onChange={handleChange}
                type="number"
                min="0"
                step="100"
                className="w-full rounded-2xl border border-soft bg-background-soft px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
              <p className="text-xs text-muted-foreground">Total funds each team can spend on draft picks.</p>
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase tracking-[0.3em] text-muted-foreground">Description</label>
            <textarea
              name="description"
              value={form.description}
              onChange={handleChange}
              rows={4}
              placeholder="Lay out your format, timelines, and entry details."
              className="w-full rounded-2xl border border-soft bg-background-soft px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </div>
          {error ? <p className="text-sm text-negative">{error}</p> : null}
          <Button type="submit" size="lg" className="w-full justify-center" disabled={isPending}>
            {isPending ? "Creating..." : "Create league"}
          </Button>
        </form>
      </Card>

      <Card className="space-y-5 p-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-muted-foreground">Preview</p>
          <p className="mt-2 text-sm text-muted-foreground">
            We’ll spin up your league and take you straight to the dashboard when it’s ready.
          </p>
        </div>
        <div className="rounded-2xl border border-dashed border-soft p-5 text-sm text-muted-foreground">
          Name, season, and scoring notes are all you need to start—rosters and matchups come next.
        </div>
      </Card>
    </div>
  );
}
