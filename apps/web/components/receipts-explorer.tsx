"use client";

import type { Mission, Receipt } from "@orcs-to/core";
import { useMemo, useState } from "react";
import { strings } from "../lib/strings";
import { ReceiptPanel } from "./receipt-panel";
import { Card } from "./ui/card";
import { Input } from "./ui/input";

type Props = {
  receipts: ReadonlyArray<{ receipt: Receipt; mission: Mission | null }>;
};

export function ReceiptsExplorer({ receipts }: Props) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(receipts[0]?.receipt.id ?? null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return receipts;
    return receipts.filter(({ receipt, mission }) => {
      const title = mission?.title.toLowerCase() ?? "";
      const final = receipt.finalAnswer.toLowerCase();
      return title.includes(q) || final.includes(q) || receipt.id.toLowerCase().includes(q);
    });
  }, [receipts, query]);

  const selected = receipts.find((r) => r.receipt.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[18rem_1fr]">
      <div className="space-y-3">
        <Input
          type="search"
          placeholder={strings.receipts.search}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={strings.receipts.search}
        />
        <Card>
          {filtered.length === 0 ? (
            <p className="text-xs text-ink-500">{strings.receipts.empty}</p>
          ) : (
            <ul className="divide-y divide-ink-100">
              {filtered.map(({ receipt, mission }) => {
                const active = receipt.id === selected?.receipt.id;
                return (
                  <li key={receipt.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(receipt.id)}
                      className={`w-full px-2 py-2 text-left transition-colors ${
                        active ? "bg-ink-100" : "hover:bg-ink-50"
                      }`}
                    >
                      <p className="text-sm font-medium text-ink-800">
                        {mission?.title ?? receipt.id}
                      </p>
                      <p className="font-mono text-[11px] text-ink-500">
                        ${receipt.costs.totalUsd.toFixed(2)} · {receipt.actions.length} actions
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <div>
        {selected ? (
          <ReceiptPanel receipt={selected.receipt} />
        ) : (
          <Card>
            <p className="text-xs text-ink-500">{strings.receipts.empty}</p>
          </Card>
        )}
      </div>
    </div>
  );
}
