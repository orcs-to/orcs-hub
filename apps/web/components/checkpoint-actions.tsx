"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiClient } from "../lib/api";
import { strings } from "../lib/strings";
import { Button } from "./ui/button";

type Props = {
  checkpointId: string;
};

export function CheckpointActions({ checkpointId: cpId }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<"none" | "approve" | "reject">("none");

  async function act(kind: "approve" | "reject") {
    setBusy(kind);
    try {
      if (kind === "approve") {
        await apiClient().approveCheckpoint(cpId);
      } else {
        await apiClient().rejectCheckpoint(cpId);
      }
      router.refresh();
    } finally {
      setBusy("none");
    }
  }

  return (
    <div className="flex gap-2">
      <Button variant="primary" size="sm" onClick={() => act("approve")} disabled={busy !== "none"}>
        {busy === "approve" ? "Approving..." : strings.missionDetail.approve}
      </Button>
      <Button variant="danger" size="sm" onClick={() => act("reject")} disabled={busy !== "none"}>
        {busy === "reject" ? "Rejecting..." : strings.missionDetail.reject}
      </Button>
    </div>
  );
}
