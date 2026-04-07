"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { cn } from "@/lib/utils";

type ToastTone = "default" | "success" | "error" | "warning";

export type ToastOptions = {
  title: string;
  description?: string;
  tone?: ToastTone;
  durationMs?: number;
  actionLabel?: string;
  onAction?: () => void;
};

type ToastState = ToastOptions & { id: string; createdAt: number };

type ToastContextValue = {
  push: (options: ToastOptions) => void;
  dismiss: (id: string) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

function makeId() {
  return Math.random().toString(36).slice(2, 10);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastState[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback(
    (options: ToastOptions) => {
      const id = makeId();
      const duration = options.durationMs ?? 4_000;
      const nextToast: ToastState = {
        id,
        createdAt: Date.now(),
        tone: options.tone ?? "default",
        title: options.title,
        description: options.description,
        durationMs: duration,
        actionLabel: options.actionLabel,
        onAction: options.onAction,
      };
      setToasts((prev) => [...prev, nextToast]);
      if (duration > 0) {
        window.setTimeout(() => dismiss(id), duration);
      }
    },
    [dismiss]
  );

  const value = useMemo(() => ({ push, dismiss }), [push, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}

function ToastViewport({ toasts, onDismiss }: { toasts: ToastState[]; onDismiss: (id: string) => void }) {
  if (!toasts.length) return null;

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex flex-col gap-3 md:bottom-6 md:right-6">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

function ToastItem({ toast, onDismiss }: { toast: ToastState; onDismiss: (id: string) => void }) {
  const toneClass = {
    default: "border-soft text-foreground",
    success: "border-positive-soft text-positive",
    error: "border-negative-soft text-negative",
    warning: "border-warning-soft text-warning",
  }[toast.tone ?? "default"];

  return (
    <div
      className={cn(
        "pointer-events-auto w-[320px] max-w-[calc(100vw-2rem)] rounded-xl border bg-surface px-4 py-3 shadow-card transition-all",
        toneClass
      )}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start gap-3">
        <div className="flex-1 space-y-1">
          <p className="text-sm font-semibold leading-tight">{toast.title}</p>
          {toast.description ? <p className="text-xs text-muted-foreground">{toast.description}</p> : null}
          {toast.actionLabel && toast.onAction ? (
            <button
              type="button"
              className="mt-1 inline-flex rounded-md border border-soft px-2 py-1 text-xs text-foreground transition-colors hover:bg-surface-soft"
              onClick={() => {
                toast.onAction?.();
                onDismiss(toast.id);
              }}
            >
              {toast.actionLabel}
            </button>
          ) : null}
        </div>
        <button
          type="button"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-soft text-xs text-muted-foreground transition-colors hover:bg-surface-soft hover:text-foreground"
          aria-label="Dismiss notification"
          onClick={() => onDismiss(toast.id)}
        >
          ×
        </button>
      </div>
    </div>
  );
}
