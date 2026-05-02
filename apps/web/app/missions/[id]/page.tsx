import type { Orc, RunEngineEvent } from "@orcs-to/core";
import { notFound } from "next/navigation";
import { CheckpointActions } from "../../../components/checkpoint-actions";
import { ReceiptPanel } from "../../../components/receipt-panel";
import { MissionStatusBadge, RiskBadge } from "../../../components/ui/badge";
import { Card } from "../../../components/ui/card";
import { apiClient } from "../../../lib/api";
import { strings } from "../../../lib/strings";

function fmtTime(d: Date): string {
  return d.toISOString().slice(11, 19);
}

function eventLabel(ev: RunEngineEvent): string {
  switch (ev.kind) {
    case "started":
      return "run started";
    case "checkpoint":
      return `checkpoint requested (${ev.checkpointId})`;
    case "completed":
      return `completed → receipt ${ev.receiptId}`;
    case "failed":
      return `failed: ${ev.error.message}`;
    case "cancelled":
      return `cancelled: ${ev.reason}`;
  }
}

function findAssignedOrc(orcs: readonly Orc[], assignee: { kind: string; orcId?: string }) {
  if (assignee.kind !== "orc") return null;
  return orcs.find((o) => o.id === assignee.orcId) ?? null;
}

type PageProps = { params: Promise<{ id: string }> };

export default async function MissionDetailPage({ params }: PageProps) {
  const { id } = await params;
  const client = apiClient();
  const mission = await client.getMission(id);
  if (!mission) {
    notFound();
  }
  const [checkpoints, runEvents, receipt, orcs] = await Promise.all([
    client.listCheckpoints(id),
    client.listRunEvents(id),
    client.getReceipt(id),
    client.listOrcs(),
  ]);

  const assignedOrc =
    mission.assignee?.kind === "orc"
      ? findAssignedOrc(orcs, { kind: "orc", orcId: mission.assignee.orcId })
      : null;
  const pendingCheckpoints = checkpoints.filter((c) => c.outcome === "pending");

  return (
    <div className="space-y-5">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="font-mono text-xs text-ink-500">{mission.id}</p>
          <h1 className="text-xl font-semibold text-ink-800">{mission.title}</h1>
        </div>
        <div className="flex items-center gap-2">
          <MissionStatusBadge status={mission.status} />
          <RiskBadge risk={mission.riskLevel} />
        </div>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card title={strings.missionDetail.objective}>
          <p className="text-ink-700">{mission.objective}</p>
          {mission.context ? <p className="mt-2 text-xs text-ink-500">{mission.context}</p> : null}
        </Card>

        <Card title={strings.missionDetail.constraints}>
          {mission.constraints.length === 0 ? (
            <p className="text-xs text-ink-500">None declared.</p>
          ) : (
            <ul className="list-inside list-disc text-ink-700">
              {mission.constraints.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
          {mission.definitionOfDone.length > 0 ? (
            <div className="mt-3">
              <h4 className="mb-1 text-xs font-semibold uppercase tracking-wider text-ink-500">
                {strings.missionDetail.definitionOfDone}
              </h4>
              <ul className="list-inside list-disc text-ink-700">
                {mission.definitionOfDone.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>

        <Card title={strings.missionDetail.assignedOrc}>
          {assignedOrc ? (
            <div className="space-y-1 text-sm">
              <p className="font-medium text-ink-800">{assignedOrc.name}</p>
              <p className="text-xs text-ink-500">{assignedOrc.role}</p>
              <p className="font-mono text-xs text-ink-500">runtime: {assignedOrc.runtime}</p>
              <p className="text-xs text-ink-500">
                capabilities: {assignedOrc.capabilities.join(", ") || "—"}
              </p>
            </div>
          ) : (
            <p className="text-xs text-ink-500">No Orc or Clan assigned.</p>
          )}
        </Card>

        <Card title={strings.missionDetail.timeline}>
          {runEvents.length === 0 ? (
            <p className="text-xs text-ink-500">No run events yet.</p>
          ) : (
            <ol className="space-y-1 font-mono text-xs text-ink-700">
              {runEvents.map((ev) => (
                <li key={`${ev.kind}-${ev.at.toISOString()}`}>
                  <span className="text-ink-400">{fmtTime(ev.at)}</span>{" "}
                  <span>{eventLabel(ev)}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <Card title={strings.missionDetail.approvals}>
        {pendingCheckpoints.length === 0 ? (
          <p className="text-xs text-ink-500">{strings.missionDetail.noCheckpoints}</p>
        ) : (
          <ul className="space-y-3">
            {pendingCheckpoints.map((cp) => (
              <li
                key={cp.id}
                className="flex items-start justify-between gap-4 rounded border border-amber-200 bg-amber-50/60 p-3"
              >
                <div className="flex-1">
                  <p className="text-xs font-semibold uppercase tracking-wider text-amber-800">
                    {cp.reason}
                  </p>
                  <p className="text-sm text-ink-800">{cp.summary}</p>
                  {cp.evidence.length > 0 ? (
                    <ul className="mt-2 space-y-0.5 font-mono text-xs text-ink-600">
                      {cp.evidence.map((ev) => (
                        <li key={`${ev.kind}-${ev.ref}`}>
                          [{ev.kind}] {ev.summary} <span className="text-ink-400">({ev.ref})</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
                <CheckpointActions checkpointId={cp.id} />
              </li>
            ))}
          </ul>
        )}
      </Card>

      {receipt ? (
        <ReceiptPanel receipt={receipt} />
      ) : (
        <Card title={strings.missionDetail.receipt}>
          <p className="text-xs text-ink-500">{strings.missionDetail.noReceipt}</p>
        </Card>
      )}
    </div>
  );
}
