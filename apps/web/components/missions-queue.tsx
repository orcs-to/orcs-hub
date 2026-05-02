"use client";

import type { Mission } from "@orcs-to/core";
import Link from "next/link";
import { useMemo, useState } from "react";
import { cn } from "../lib/cn";
import { strings } from "../lib/strings";
import { MissionStatusBadge, RiskBadge } from "./ui/badge";
import { TBody, THead, Table, Td, Th, Tr } from "./ui/table";

type Filter = "all" | "active" | "blocked" | "needsApproval" | "failed" | "complete";

const FILTERS: ReadonlyArray<{ id: Filter; label: string }> = [
  { id: "all", label: strings.missions.filters.all },
  { id: "active", label: strings.missions.filters.active },
  { id: "blocked", label: strings.missions.filters.blocked },
  { id: "needsApproval", label: strings.missions.filters.needsApproval },
  { id: "failed", label: strings.missions.filters.failed },
  { id: "complete", label: strings.missions.filters.complete },
];

function matches(m: Mission, f: Filter): boolean {
  switch (f) {
    case "all":
      return true;
    case "active":
      return m.status === "running" || m.status === "ready" || m.status === "draft";
    case "blocked":
      return m.status === "checkpointed";
    case "needsApproval":
      return m.status === "checkpointed";
    case "failed":
      return m.status === "failed";
    case "complete":
      return m.status === "succeeded";
  }
}

function shortDate(d: Date): string {
  // Stable ISO-ish format. Avoids locale drift between server and client.
  return d.toISOString().slice(0, 16).replace("T", " ");
}

function ownerLabel(m: Mission): string {
  // The owner is a UserId string; in v0 we render it directly. The
  // future user-directory track will look up display names.
  return m.owner;
}

function costLabel(m: Mission): string {
  // No live cost on a mission until a receipt exists; show the budget cap.
  return `<= $${m.budget.maxSpendUsd.toFixed(2)}`;
}

export function MissionsQueue({ missions }: { missions: readonly Mission[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const filtered = useMemo(() => missions.filter((m) => matches(m, filter)), [missions, filter]);

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="filters" className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => {
          const active = f.id === filter;
          return (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(f.id)}
              className={cn(
                "rounded border px-2.5 py-1 text-xs font-medium transition-colors",
                active
                  ? "border-ink-700 bg-ink-700 text-white"
                  : "border-ink-200 bg-white text-ink-600 hover:bg-ink-100",
              )}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      <div className="overflow-hidden rounded border border-ink-200 bg-white">
        <Table>
          <THead>
            <Tr>
              <Th>{strings.missions.columns.title}</Th>
              <Th>{strings.missions.columns.status}</Th>
              <Th>{strings.missions.columns.risk}</Th>
              <Th>{strings.missions.columns.owner}</Th>
              <Th>{strings.missions.columns.cost}</Th>
              <Th>{strings.missions.columns.updated}</Th>
            </Tr>
          </THead>
          <TBody>
            {filtered.length === 0 ? (
              <Tr>
                <Td colSpan={6} className="text-center text-ink-500">
                  {strings.missions.empty}
                </Td>
              </Tr>
            ) : (
              filtered.map((m) => (
                <Tr key={m.id}>
                  <Td>
                    <Link
                      href={`/missions/${m.id}`}
                      className="font-medium text-ink-800 hover:underline"
                    >
                      {m.title}
                    </Link>
                  </Td>
                  <Td>
                    <MissionStatusBadge status={m.status} />
                  </Td>
                  <Td>
                    <RiskBadge risk={m.riskLevel} />
                  </Td>
                  <Td className="font-mono text-xs text-ink-600">{ownerLabel(m)}</Td>
                  <Td className="font-mono text-xs text-ink-600">{costLabel(m)}</Td>
                  <Td className="font-mono text-xs text-ink-500">{shortDate(m.updatedAt)}</Td>
                </Tr>
              ))
            )}
          </TBody>
        </Table>
      </div>
    </div>
  );
}
