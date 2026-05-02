import {
  type AuthProvider,
  type Membership,
  type Mission,
  type MissionRunId,
  type OrgId,
  type ResolveSessionFailure,
  type Result,
  type RunEngine,
  type RunEngineCancelFailure,
  type RunEngineEvent,
  type RunEngineResumeFailure,
  type RunEngineStartFailure,
  type Session,
  type SessionToken,
  type UserId,
  err,
  ok,
  missionRunId as toMissionRunId,
} from "@orcs-to/core";

/**
 * Test doubles shared across the route tests.
 *
 * Each is a plain class so individual tests can override one method
 * without rebuilding the whole stub. Anything that records side
 * effects exposes a public `calls` array.
 */
export class FixedSessionAuthProvider implements AuthProvider {
  readonly #session: Session;
  constructor(session: Session) {
    this.#session = session;
  }
  async resolveSession(_input: {
    readonly token: SessionToken;
    readonly signal?: AbortSignal;
  }): Promise<Result<Session, ResolveSessionFailure>> {
    return ok(this.#session);
  }
  async listMemberships(_input: {
    readonly userId: UserId;
    readonly signal?: AbortSignal;
  }): Promise<readonly Membership[]> {
    return [];
  }
  async hasPermission(_input: {
    readonly userId: UserId;
    readonly orgId: OrgId;
    readonly action: string;
    readonly resource: string;
    readonly signal?: AbortSignal;
  }): Promise<boolean> {
    return true;
  }
}

export type RecordedStart = { mission: Mission };
export type RecordedCancel = { missionRunId: MissionRunId; reason: string };
export type RecordedResume = { missionRunId: MissionRunId };

/**
 * In-memory `RunEngine` that records every dispatch and returns
 * predictable run ids. `failNext*` lets a single test inject a failure
 * without resetting global state.
 */
export class StubRunEngine implements RunEngine {
  starts: RecordedStart[] = [];
  cancels: RecordedCancel[] = [];
  resumes: RecordedResume[] = [];

  failNextStart: RunEngineStartFailure | null = null;
  failNextResume: RunEngineResumeFailure | null = null;

  async start(input: {
    readonly mission: Mission;
    readonly signal?: AbortSignal;
  }): Promise<Result<MissionRunId, RunEngineStartFailure>> {
    if (this.failNextStart) {
      const failure = this.failNextStart;
      this.failNextStart = null;
      return err(failure);
    }
    this.starts.push({ mission: input.mission });
    return ok(toMissionRunId(`run_${input.mission.id}_${this.starts.length}`));
  }

  async cancel(input: {
    readonly missionRunId: MissionRunId;
    readonly reason: string;
    readonly signal?: AbortSignal;
  }): Promise<Result<void, RunEngineCancelFailure>> {
    this.cancels.push({ missionRunId: input.missionRunId, reason: input.reason });
    return ok(undefined);
  }

  async resume(input: {
    readonly missionRunId: MissionRunId;
    readonly signal?: AbortSignal;
  }): Promise<Result<void, RunEngineResumeFailure>> {
    if (this.failNextResume) {
      const failure = this.failNextResume;
      this.failNextResume = null;
      return err(failure);
    }
    this.resumes.push({ missionRunId: input.missionRunId });
    return ok(undefined);
  }

  observe(_input: {
    readonly missionRunId: MissionRunId;
    readonly signal?: AbortSignal;
  }): AsyncIterable<RunEngineEvent> {
    // No events in the stub — tests assert against the recorded
    // starts/cancels/resumes arrays instead of streaming.
    return (async function* (): AsyncGenerator<RunEngineEvent> {
      // intentionally empty
    })();
  }
}
