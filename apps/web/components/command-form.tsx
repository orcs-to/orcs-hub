"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { apiClient } from "../lib/api";
import { strings } from "../lib/strings";
import { Button } from "./ui/button";
import { Textarea } from "./ui/textarea";

export function CommandForm() {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = body.trim();
    if (!trimmed) {
      setError("Mission body is required.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const firstLine = trimmed.split("\n", 1)[0] ?? trimmed;
      const title = firstLine.length > 80 ? `${firstLine.slice(0, 77)}...` : firstLine;
      const mission = await apiClient().createMission({
        title,
        objective: trimmed,
      });
      router.push(`/missions/${mission.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to dispatch mission.");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <Textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={strings.command.placeholder}
        aria-label={strings.command.heading}
        disabled={submitting}
      />
      <div className="flex items-center justify-between">
        <p className="text-xs text-ink-500">
          The mission lands in `draft`. Assign an Orc and start it from the mission detail view.
        </p>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Dispatching..." : strings.command.submit}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-risk-high">
          {error}
        </p>
      ) : null}
    </form>
  );
}
