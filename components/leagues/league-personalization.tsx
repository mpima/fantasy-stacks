"use client";

import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

type LeaguePersonalizationProps = {
  leagueId: string;
  defaultName: string;
};

type LeaguePreference = {
  nickname: string;
  icon: string;
  pinned: boolean;
};

const DEFAULT_PREFERENCE: LeaguePreference = {
  nickname: "",
  icon: "🏁",
  pinned: false,
};

function storageKey(leagueId: string) {
  return `fs:league-pref:${leagueId}`;
}

function normalizePreference(parsed: Partial<LeaguePreference>): LeaguePreference {
  return {
    nickname: typeof parsed.nickname === "string" ? parsed.nickname : "",
    icon: typeof parsed.icon === "string" && parsed.icon.trim() ? parsed.icon.trim().slice(0, 2) : "🏁",
    pinned: Boolean(parsed.pinned),
  };
}

function readStoredPreference(leagueId: string): LeaguePreference {
  if (typeof window === "undefined") {
    return DEFAULT_PREFERENCE;
  }

  const raw = window.localStorage.getItem(storageKey(leagueId));
  if (!raw) {
    return DEFAULT_PREFERENCE;
  }

  try {
    return normalizePreference(JSON.parse(raw) as Partial<LeaguePreference>);
  } catch {
    return DEFAULT_PREFERENCE;
  }
}

export function LeaguePersonalization({ leagueId, defaultName }: LeaguePersonalizationProps) {
  const [preference, setPreference] = useState<LeaguePreference>(() => readStoredPreference(leagueId));
  const [draft, setDraft] = useState<LeaguePreference>(() => readStoredPreference(leagueId));
  const { push } = useToast();

  const label = useMemo(() => {
    const nickname = preference.nickname.trim();
    return nickname || defaultName;
  }, [defaultName, preference.nickname]);

  function persist(next: LeaguePreference, previous: LeaguePreference) {
    setPreference(next);
    window.localStorage.setItem(storageKey(leagueId), JSON.stringify(next));

    push({
      title: "Preferences saved",
      description: "League nickname and pin settings updated.",
      tone: "success",
      actionLabel: "Undo",
      onAction: () => {
        setPreference(previous);
        setDraft(previous);
        window.localStorage.setItem(storageKey(leagueId), JSON.stringify(previous));
      },
    });
  }

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground">League personalization</p>
            <p className="text-sm text-foreground">
              {preference.icon} {label}
              {preference.pinned ? " · pinned" : ""}
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_96px_auto_auto] sm:items-end">
          <div className="space-y-1.5">
            <label className="input-label">Nickname</label>
            <input
              value={draft.nickname}
              onChange={(event) => setDraft((prev) => ({ ...prev, nickname: event.target.value }))}
              placeholder={defaultName}
              className="input-field"
              maxLength={40}
            />
          </div>
          <div className="space-y-1.5">
            <label className="input-label">Icon</label>
            <input
              value={draft.icon}
              onChange={(event) => setDraft((prev) => ({ ...prev, icon: event.target.value.slice(0, 2) || "🏁" }))}
              className="input-field text-center"
              maxLength={2}
              aria-label="League icon"
            />
          </div>
          <Button
            type="button"
            intent={draft.pinned ? "primary" : "secondary"}
            size="sm"
            onClick={() => setDraft((prev) => ({ ...prev, pinned: !prev.pinned }))}
          >
            {draft.pinned ? "Pinned" : "Pin"}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => persist(draft, preference)}
            disabled={
              draft.nickname === preference.nickname &&
              draft.icon === preference.icon &&
              draft.pinned === preference.pinned
            }
          >
            Save
          </Button>
        </div>
      </div>
    </Card>
  );
}
