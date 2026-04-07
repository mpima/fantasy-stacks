export default function DraftLoading() {
  return (
    <div className="page-container page-stack">
      <div className="rounded-xl border border-soft bg-surface p-6">
        <div className="space-y-3">
          <div className="h-4 w-28 rounded bg-muted/70 animate-pulse" />
          <div className="h-10 w-96 rounded bg-muted animate-pulse" />
          <div className="h-4 w-72 rounded bg-muted/70 animate-pulse" />
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="h-72 rounded-xl border border-soft bg-surface animate-pulse" />
        <div className="h-72 rounded-xl border border-soft bg-surface animate-pulse" />
      </div>
    </div>
  );
}
