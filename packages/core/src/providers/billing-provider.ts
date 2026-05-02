import type { Mission } from "../domain/mission.js";
import type { MissionId, MissionRunId, OrgId } from "../types/branded.js";
import type { Result } from "../types/result.js";

export type UsageEventKind =
  | "model-tokens-input"
  | "model-tokens-output"
  | "sandbox-seconds"
  | "tool-call"
  | "storage-bytes";

export type UsageEvent = {
  readonly orgId: OrgId;
  readonly missionId: MissionId;
  readonly missionRunId: MissionRunId;
  readonly kind: UsageEventKind;
  readonly units: number;
  readonly costUsd: number;
  readonly at: Date;
};

export type SpendQuery = {
  readonly orgId: OrgId;
  readonly missionId?: MissionId;
  readonly from: Date;
  readonly to: Date;
  readonly signal?: AbortSignal;
};

export type SpendSummary = {
  readonly totalUsd: number;
  readonly eventCount: number;
};

export type BudgetExceeded = {
  readonly kind: "budget-exceeded";
  readonly limitUsd: number;
  readonly actualUsd: number;
};

/**
 * Cost metering and budget enforcement. orcs meters all usage internally
 * via this interface and never depends on Stripe (or any billing backend)
 * as a source of truth — the cloud's `StripeBillingProvider` summarizes
 * recorded events into Stripe usage records on a schedule.
 *
 * `enforceBudget` is called at admission (mission start) and at risky
 * decision points; the run engine raises a checkpoint or fails the run
 * when the result is `budget-exceeded`.
 */
export interface BillingProvider {
  record(event: UsageEvent, signal?: AbortSignal): Promise<void>;

  spend(query: SpendQuery): Promise<SpendSummary>;

  enforceBudget(input: {
    readonly mission: Mission;
    readonly signal?: AbortSignal;
  }): Promise<Result<void, BudgetExceeded>>;
}
