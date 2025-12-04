"use client";

import { useEffect, useMemo, useState } from "react";

const STORAGE_KEY = "fs-guest-username";

export type GuestIdentity = {
  username: string | null;
  setUsername: (value: string) => void;
  clear: () => void;
};

export function useGuestIdentity(): GuestIdentity {
  const [username, setState] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem(STORAGE_KEY);
    // Use rAF to avoid synchronous setState in the effect body.
    window.requestAnimationFrame(() => {
      setState(stored ?? null);
    });
  }, []);

  const actions = useMemo<GuestIdentity>(
    () => ({
      username,
      setUsername: (value: string) => {
        if (typeof window !== "undefined") {
          window.localStorage.setItem(STORAGE_KEY, value);
        }
        setState(value);
      },
      clear: () => {
        if (typeof window !== "undefined") {
          window.localStorage.removeItem(STORAGE_KEY);
        }
        setState(null);
      },
    }),
    [username]
  );

  return actions;
}
