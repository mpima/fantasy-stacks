"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { ApiClientError, createIdempotencyKey, parseApiResponse, resolveApiConflictMessage } from "@/lib/api/client";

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

function applyTemplate(template: string | null): FormState {
  if (!template || template === "standard") {
    return {
      name: "",
      season: DEFAULT_VALUES.season,
      scoringNotes: "Head-to-head • Market impact",
      description: "",
      draftBudget: "100000",
    };
  }

  if (template === "rookie") {
    return {
      name: "",
      season: DEFAULT_VALUES.season,
      scoringNotes: "Beginner-friendly weekly format",
      description: "Starter format with simpler roster management.",
      draftBudget: "50000",
    };
  }

  if (template === "pro") {
    return {
      name: "",
      season: DEFAULT_VALUES.season,
      scoringNotes: "Competitive format • deeper pool",
      description: "Advanced format for experienced drafters.",
      draftBudget: "150000",
    };
  }

  return DEFAULT_VALUES;
}

export function CreateLeagueForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [form, setForm] = useState<FormState>(() => applyTemplate(searchParams.get("template")));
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
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": createIdempotencyKey("create-league"),
          },
          body: JSON.stringify(buildPayload()),
        });

        const { data: league } = await parseApiResponse<{ id: string }>(response);
        setForm(DEFAULT_VALUES);
        push({ title: "League created", description: "Opening your league setup checklist.", tone: "success" });
        router.push(`/leagues/${league.id}?onboarding=1`);
      } catch (err) {
        const message =
          err instanceof ApiClientError
            ? resolveApiConflictMessage(err)
            : err instanceof Error
              ? err.message
              : "Something went wrong creating the league.";
        setError(message);
        push({ title: "Could not create league", description: message, tone: "error" });
      }
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
      <Card className="p-6 sm:p-7">
        <form className="space-y-6" onSubmit={handleSubmit} aria-live="polite">
          <div className="space-y-2">
            <label className="input-label">League name</label>
            <input
              name="name"
              value={form.name}
              onChange={handleChange}
              placeholder="Wall Street Elite"
              required
              className="input-field"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="input-label">Season</label>
              <input
                name="season"
                value={form.season}
                onChange={handleChange}
                placeholder="2025"
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="input-label">Scoring notes</label>
              <input
                name="scoringNotes"
                value={form.scoringNotes}
                onChange={handleChange}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="input-label">Draft budget</label>
              <input
                name="draftBudget"
                value={form.draftBudget}
                onChange={handleChange}
                type="number"
                min="0"
                step="100"
                className="input-field"
              />
              <p className="text-xs text-muted-foreground">Total funds each team can spend on draft picks.</p>
            </div>
          </div>
          <div className="space-y-2">
            <label className="input-label">Description</label>
            <textarea
              name="description"
              value={form.description}
              onChange={handleChange}
              rows={4}
              placeholder="Lay out your format, timelines, and entry details."
              className="input-field"
            />
          </div>
          {error ? <p className="text-sm text-negative">{error}</p> : null}
          <Button type="submit" size="lg" className="w-full justify-center" disabled={isPending}>
            {isPending ? "Creating..." : "Create league"}
          </Button>
        </form>
      </Card>

      <Card className="space-y-4 p-6 sm:p-7">
        <div>
          <p className="text-xs font-medium tracking-[0.08em] text-muted-foreground">Preview</p>
          <p className="mt-2 text-sm text-muted-foreground">
            We’ll spin up your league and take you straight to the dashboard when it’s ready.
          </p>
        </div>
        <div className="rounded-lg border border-dashed border-soft p-4 text-sm text-muted-foreground">
          Name, season, and scoring notes are all you need to start—rosters and matchups come next.
        </div>
      </Card>
    </div>
  );
}
