import type { Clan, Orc } from "@orcs-to/core";
import { Badge } from "../../components/ui/badge";
import { Card } from "../../components/ui/card";
import { apiClient } from "../../lib/api";
import { strings } from "../../lib/strings";

function chainLabel(c: Clan["chainOfCommand"]): string {
  switch (c.kind) {
    case "hierarchical":
      return `hierarchical · leader ${c.leader}`;
    case "mesh":
      return "mesh";
    case "pipeline":
      return `pipeline · ${c.order.length} stages`;
  }
}

function escalationLabel(p: Clan["escalationPolicy"]): string {
  switch (p.kind) {
    case "fail-fast":
      return "fail-fast";
    case "escalate-to-leader":
      return "escalate-to-leader";
    case "escalate-to-user":
      return `escalate-to-user · ${p.userId}`;
  }
}

export default async function ClansPage() {
  const client = apiClient();
  const [clans, orcs, me] = await Promise.all([client.listClans(), client.listOrcs(), client.me()]);
  const orcById = new Map<string, Orc>(orcs.map((o) => [o.id, o]));

  return (
    <div className="space-y-5">
      <header className="flex items-baseline justify-between">
        <h1 className="font-mono text-lg font-semibold text-ink-800">{strings.clans.heading}</h1>
        <p className="text-xs text-ink-500">
          org <span className="font-mono text-ink-700">{me.orgName}</span> · {me.orgId}
        </p>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {clans.map((c) => (
          <Card key={c.id} title={c.name}>
            <p className="text-sm text-ink-700">{c.purpose}</p>
            <dl className="mt-3 space-y-1 text-xs text-ink-600">
              <div>
                <dt className="inline text-ink-500">{strings.clans.chainOfCommand}: </dt>
                <dd className="inline font-mono">{chainLabel(c.chainOfCommand)}</dd>
              </div>
              <div>
                <dt className="inline text-ink-500">{strings.clans.escalation}: </dt>
                <dd className="inline font-mono">{escalationLabel(c.escalationPolicy)}</dd>
              </div>
            </dl>

            <h4 className="mt-4 mb-2 text-xs font-semibold uppercase tracking-wider text-ink-500">
              {strings.clans.members} ({c.members.length})
            </h4>
            <ul className="space-y-2">
              {c.members.map((mid) => {
                const orc = orcById.get(mid);
                if (!orc) {
                  return (
                    <li key={mid} className="font-mono text-xs text-ink-400">
                      {mid} · (unknown orc)
                    </li>
                  );
                }
                return (
                  <li key={mid} className="rounded border border-ink-200 bg-ink-50/60 p-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-ink-800">{orc.name}</span>
                      <Badge tone="info">{orc.runtime}</Badge>
                    </div>
                    <p className="text-xs text-ink-500">{orc.role}</p>
                    <p className="mt-1 font-mono text-[11px] text-ink-500">
                      perms: {orc.permissions.join(", ") || "—"}
                    </p>
                    <p className="font-mono text-[11px] text-ink-500">
                      budget: ${orc.costModel.estimatedCostPerMissionUsd.toFixed(2)}/mission ·{" "}
                      {orc.costModel.billingUnit}
                    </p>
                  </li>
                );
              })}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  );
}
