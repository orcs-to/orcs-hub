import type { Mission } from "../../domain/mission.js";
import { missionRunId } from "../../types/branded.js";
import type { MissionRunId } from "../../types/branded.js";
import { ok } from "../../types/result.js";
import type { Result } from "../../types/result.js";
import type {
  RunEngine,
  RunEngineCancelFailure,
  RunEngineEvent,
  RunEngineResumeFailure,
  RunEngineStartFailure,
} from "../run-engine.js";

/**
 * No-op RunEngine for contract testing and as a placeholder until the
 * Temporal-backed engine ships. `start` returns a synthetic run id;
 * `observe` yields a single `started` event then `cancelled`.
 */
export class NoopRunEngine implements RunEngine {
  private counter = 0;

  async start(_input: {
    readonly mission: Mission;
    readonly signal?: AbortSignal;
  }): Promise<Result<MissionRunId, RunEngineStartFailure>> {
    this.counter += 1;
    return ok(missionRunId(`noop-run-${this.counter}`));
  }

  async cancel(_input: {
    readonly missionRunId: MissionRunId;
    readonly reason: string;
    readonly signal?: AbortSignal;
  }): Promise<Result<void, RunEngineCancelFailure>> {
    return ok(undefined);
  }

  async resume(_input: {
    readonly missionRunId: MissionRunId;
    readonly signal?: AbortSignal;
  }): Promise<Result<void, RunEngineResumeFailure>> {
    return ok(undefined);
  }

  async *observe(input: {
    readonly missionRunId: MissionRunId;
    readonly signal?: AbortSignal;
  }): AsyncIterable<RunEngineEvent> {
    yield { kind: "started", missionRunId: input.missionRunId, at: new Date() };
    yield {
      kind: "cancelled",
      missionRunId: input.missionRunId,
      reason: "noop",
      at: new Date(),
    };
  }
}
