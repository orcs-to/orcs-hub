import type { Mission } from "../../domain/mission.js";
import { ok } from "../../types/result.js";
import type { Result } from "../../types/result.js";
import type {
  BillingProvider,
  BudgetExceeded,
  SpendQuery,
  SpendSummary,
  UsageEvent,
} from "../billing-provider.js";

/**
 * No-op BillingProvider used as the OSS default. Records nothing,
 * enforces no budgets, reports zero spend. Cloud uses
 * StripeBillingProvider; OSS uses this until a self-hosted billing
 * adapter ships.
 */
export class NoopBillingProvider implements BillingProvider {
  async record(_event: UsageEvent, _signal?: AbortSignal): Promise<void> {
    /* discard */
  }

  async spend(_query: SpendQuery): Promise<SpendSummary> {
    return { totalUsd: 0, eventCount: 0 };
  }

  async enforceBudget(_input: {
    readonly mission: Mission;
    readonly signal?: AbortSignal;
  }): Promise<Result<void, BudgetExceeded>> {
    return ok(undefined);
  }
}
