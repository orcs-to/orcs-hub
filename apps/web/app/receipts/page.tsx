import { ReceiptsExplorer } from "../../components/receipts-explorer";
import { apiClient } from "../../lib/api";
import { strings } from "../../lib/strings";

export default async function ReceiptsPage() {
  const client = apiClient();
  const [receipts, missions] = await Promise.all([client.listReceipts(), client.listMissions()]);
  const missionById = new Map(missions.map((m) => [m.id, m]));
  const pairs = receipts.map((receipt) => ({
    receipt,
    mission: missionById.get(receipt.missionId) ?? null,
  }));

  return (
    <div className="space-y-4">
      <h1 className="font-mono text-lg font-semibold text-ink-800">{strings.receipts.heading}</h1>
      <ReceiptsExplorer receipts={pairs} />
    </div>
  );
}
