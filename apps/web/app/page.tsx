import { CommandForm } from "../components/command-form";
import { Card } from "../components/ui/card";
import { apiClient } from "../lib/api";
import { strings } from "../lib/strings";

export default async function CommandPage() {
  const client = apiClient();
  const missions = await client.listMissions();
  const activeCount = missions.filter(
    (m) => m.status === "running" || m.status === "ready" || m.status === "draft",
  ).length;
  const needsApprovalCount = missions.filter((m) => m.status === "checkpointed").length;

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h1 className="font-mono text-lg font-semibold text-ink-800">{strings.command.heading}</h1>
        <p className="text-xs text-ink-500">
          <span className="font-medium text-ink-700">{strings.command.counters.active}</span>:{" "}
          {activeCount}
          <span className="px-2 text-ink-300">·</span>
          <span className="font-medium text-ink-700">{strings.command.counters.needsApproval}</span>
          : {needsApprovalCount}
        </p>
      </div>
      <Card>
        <CommandForm />
      </Card>
    </div>
  );
}
