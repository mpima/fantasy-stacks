"use client";

import { useMemo, useState } from "react";

const STORAGE_KEY = "fs-guest-username";

export type GuestIdentity = {
  username: string | null;
  setUsername: (value: string) => void;
  clear: () => void;
};

export function useGuestIdentity(): GuestIdentity {
  const [username, setState] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(STORAGE_KEY);
  });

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
