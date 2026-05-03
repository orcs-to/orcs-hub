import type { Mission } from "@orcs-to/core";

/**
 * Build the system prompt the OpenRouter chat completion sees. Stable
 * headed sections so the prompt-cache prefix is reproducible across
 * re-runs of the same mission and so receipts can render the prompt
 * exactly as the model saw it.
 *
 * The shape mirrors the Claude adapter's builder so receipts and
 * telemetry render uniformly across runtimes — the only adapter-level
 * coupling is the section names. Intentionally local rather than imported
 * from the Claude adapter so each adapter owns its own prompt surface.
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
