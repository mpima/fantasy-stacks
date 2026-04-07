"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { ApiClientError, createIdempotencyKey, parseApiResponse, resolveApiConflictMessage } from "@/lib/api/client";

type CreateTeamFormProps = {
  leagueId: string;
};

export function CreateTeamForm({ leagueId }: CreateTeamFormProps) {
  const router = useRouter();
  const { push } = useToast();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Team name is required.");
      return;
    }

    startTransition(async () => {
      try {
        const response = await fetch(`/api/leagues/${leagueId}/teams`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": createIdempotencyKey("create-team"),
          },
          body: JSON.stringify({ name: trimmedName }),
        });

        await parseApiResponse(response);

        setName("");
        push({ title: "Team created", description: `${trimmedName} joined the league.`, tone: "success" });
        router.refresh();
      } catch (submitError) {
        const message =
          submitError instanceof ApiClientError
            ? resolveApiConflictMessage(submitError)
            : submitError instanceof Error
              ? submitError.message
              : "Unable to create team.";
        setError(message);
        push({ title: "Could not create team", description: message, tone: "error" });
      }
    });
  }

  return (
    <Card className="mb-6 p-5">
      <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={handleSubmit}>
        <div className="flex-1 space-y-2">
          <label className="input-label">Add team</label>
          <input
            name="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Team name"
            className="input-field"
          />
          {error ? <p className="text-xs text-negative">{error}</p> : null}
        </div>
        <Button type="submit" size="md" className="sm:mb-[1px]" disabled={isPending}>
          {isPending ? "Creating..." : "Create team"}
        </Button>
      </form>
    </Card>
  );
}
