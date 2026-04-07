"use client";

import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";

type TransactionEntry = {
  id: string;
  type: string;
  status: string;
  processedAt: Date | string | null;
  team: { name: string };
  counterpartyTeam: { name: string } | null;
  asset: { symbol: string } | null;
  details?: unknown;
};

type TransactionsTableProps = {
  transactions: TransactionEntry[];
};

function formatDateTime(date: Date | string | null) {
  if (!date) return "Pending";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(date));
}

function formatStatus(status?: string | null) {
  if (!status) return "Unknown";
  const readable = status.replace(/_/g, " ").toLowerCase();
  return readable.charAt(0).toUpperCase() + readable.slice(1);
}

export function TransactionsTable({ transactions }: TransactionsTableProps) {
  const [selectedId, setSelectedId] = useState<string | null>(transactions[0]?.id ?? null);

  const selected = useMemo(() => transactions.find((transaction) => transaction.id === selectedId) ?? null, [selectedId, transactions]);

  return (
    <div className="space-y-3">
      <Card className="overflow-hidden" level={2}>
        <div className="overflow-x-auto">
          <div className="min-w-[880px]">
            <div className="sticky top-0 z-10 grid grid-cols-[120px_minmax(0,2fr)_130px_110px_170px] border-b border-soft bg-panel-soft px-5 py-3 text-xs font-medium tracking-[0.08em] text-muted-foreground">
              <span>Type</span>
              <span>Teams</span>
              <span>Asset</span>
              <span>Status</span>
              <span>Processed</span>
            </div>
            <ul className="divide-y divide-soft">
              {transactions.map((transaction, index) => {
                const selectedRow = transaction.id === selectedId;
                return (
                  <li
                    key={transaction.id}
                    className={`stagger-item grid cursor-pointer grid-cols-[120px_minmax(0,2fr)_130px_110px_170px] items-center gap-2 px-5 py-4 text-sm transition-[background-color] ${selectedRow ? "bg-surface-soft" : "hover:bg-surface-soft/90"} ${staggerDelayClass(index)}`}
                    onClick={() => setSelectedId(transaction.id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelectedId(transaction.id);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    aria-pressed={selectedRow}
                  >
                    <span className="text-foreground">{formatStatus(transaction.type)}</span>
                    <span className="truncate text-foreground">
                      {transaction.team.name}
                      {transaction.counterpartyTeam ? ` → ${transaction.counterpartyTeam.name}` : ""}
                    </span>
                    <span className="num text-xs text-foreground">{transaction.asset?.symbol ?? "—"}</span>
                    <span className="text-foreground">{formatStatus(transaction.status)}</span>
                    <span className="text-xs text-muted-foreground">{formatDateTime(transaction.processedAt)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </Card>

      {selected ? (
        <Card className="p-4" level={2}>
          <p className="text-xs text-muted-foreground">Selected transaction</p>
          <p className="text-sm text-foreground">
            {formatStatus(selected.type)} · {selected.team.name}
            {selected.counterpartyTeam ? ` → ${selected.counterpartyTeam.name}` : ""}
          </p>
          <p className="text-xs text-muted-foreground">
            Asset: <span className="num">{selected.asset?.symbol ?? "—"}</span> · Status: {formatStatus(selected.status)} · Processed:{" "}
            <span className="num">{formatDateTime(selected.processedAt)}</span>
          </p>
        </Card>
      ) : null}
    </div>
  );
}

function staggerDelayClass(index: number) {
  return `stagger-delay-${Math.min(index, 7)}`;
}
