import { MissionsQueue } from "../../components/missions-queue";
import { apiClient } from "../../lib/api";
import { strings } from "../../lib/strings";

export default async function MissionsPage() {
  const missions = await apiClient().listMissions();
  return (
    <div className="space-y-4">
      <h1 className="font-mono text-lg font-semibold text-ink-800">{strings.missions.heading}</h1>
      <MissionsQueue missions={missions} />
    </div>
  );
}
