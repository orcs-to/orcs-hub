import type { Mission } from "@orcs-to/core";

/**
 * Build the system prompt the SDK sees. Stable headed sections so the
 * prompt-cache prefix is reproducible across re-runs of the same mission
 * and so receipts can render the prompt exactly as Claude saw it.
 *
 * Empty sections are still emitted with their heading so the output
 * shape is constant — easier to diff and to test.
 */
export const buildSystemPrompt = (mission: Mission): string => {
  const parts: string[] = [];

  parts.push("# Objective");
  parts.push(mission.objective.trim() || "(no objective specified)");

  parts.push("");
  parts.push("# Context");
  parts.push(mission.context.trim() || "(no additional context)");

  parts.push("");
  parts.push("# Constraints");
  if (mission.constraints.length === 0) {
    parts.push("(none)");
  } else {
    for (const c of mission.constraints) {
      parts.push(`- ${c}`);
    }
  }

  parts.push("");
  parts.push("# Definition of Done");
  if (mission.definitionOfDone.length === 0) {
    parts.push("(none)");
  } else {
    for (const d of mission.definitionOfDone) {
      parts.push(`- ${d}`);
    }
  }

  return parts.join("\n");
};
