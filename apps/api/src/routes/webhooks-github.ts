import type { GitHubIssueEvent } from "@orcs-to/adapter-github";
import { mapIssueToMission, verifyWebhookSignature } from "@orcs-to/adapter-github";
import type { OrgId, UserId } from "@orcs-to/core";
import { isErr, orgId as toOrgId } from "@orcs-to/core";
import type { MissionGithubLinkInsert, MissionInsert, OrcsDb } from "@orcs-to/db";
import { missionGithubLinks, missions, withTenant } from "@orcs-to/db";
import { Hono } from "hono";

/**
 * Persistence shape consumed by the webhook route. The production wiring
 * uses `DrizzleMissionsRepository` (declared below) which writes both
 * rows inside a single `withTenant` transaction. Tests pass an in-memory
 * double to assert on calls without booting Postgres.
 */
export type MissionsRepository = {
  readonly insertFromIssue: (input: {
    readonly orgId: OrgId;
    readonly mission: MissionInsert;
    readonly link: MissionGithubLinkInsert;
    readonly signal?: AbortSignal;
  }) => Promise<{ readonly outcome: "inserted" | "duplicate" }>;
};

export type GithubWebhookConfig = {
  readonly secret: string;
  /**
   * `owner/repo` → orgId. Repos not in the map are silently 404'd to
   * avoid leaking installation existence to scanners.
   */
  readonly repoToOrgId: Readonly<Record<string, string>>;
  /**
   * Configurable trigger label. Defaults to `orcs:dispatch` at the
   * environment-loader layer; the route honors whatever value lands here.
   */
  readonly dispatchLabel: string;
  /**
   * The seeded webhook system user id. Webhooks have no human author, so
   * a configured system user owns missions until someone reassigns.
   */
  readonly systemUserId: UserId;
  /**
   * Mission id generator. Pulled out for testability — production wires
   * a `randomUUID()`-backed factory; tests inject a deterministic one.
   */
  readonly missionIdFactory: () => string;
};

export type GithubWebhookDeps = {
  readonly config: GithubWebhookConfig;
  readonly repository: MissionsRepository;
};

/**
 * Build a Hono sub-app handling `POST /` for the GitHub webhook. The
 * caller mounts it under `/webhooks/github`. The route:
 *
 *   1. Reads the raw body. Signature verification is byte-exact, so any
 *      JSON re-serialization upstream would break it.
 *   2. Verifies `X-Hub-Signature-256` against the configured secret.
 *      Failure → 401 with a stable code body. We deliberately do not
 *      vary the response on `missing-signature` vs `invalid-signature`
 *      to avoid an oracle.
 *   3. Filters on `X-GitHub-Event: issues` and `action ∈ {opened, labeled}`.
 *      Other events return 204 (accepted, no-op).
 *   4. Resolves the org via `repoToOrgId[repository.full_name]`. Unknown
 *      → 404.
 *   5. Calls `mapIssueToMission`. The mapper rejects when the dispatch
 *      label is absent → 204.
 *   6. Inserts the mission + link inside a single `withTenant`
 *      transaction. Conflict on the unique `(org_id, owner, repo,
 *      issue_number)` → 200 with `{ outcome: "duplicate" }` (idempotent
 *      re-labels). Otherwise 202 + `{ missionId }`.
 *
 * The route does not require a session — its trust boundary is the HMAC
 * shared secret with GitHub, not an orcs user session.
 */
export const buildGithubWebhookRoutes = (deps: GithubWebhookDeps): Hono => {
  const app = new Hono();

  app.post("/", async (c) => {
    const eventType = c.req.header("x-github-event") ?? "";
    const signature = c.req.header("x-hub-signature-256") ?? null;
    const rawBody = await c.req.text();

    // GitHub sends a `ping` event when an App is first installed. We
    // verify the signature so a bad config fails fast, then 204.
    const verified = await verifyWebhookSignature({
      secret: deps.config.secret,
      payload: rawBody,
      signature,
    });
    if (isErr(verified)) {
      return c.json({ error: "invalid-signature" }, 401);
    }

    if (eventType === "ping") {
      return c.json({ status: "ok" }, 200);
    }

    if (eventType !== "issues") {
      return c.body(null, 204);
    }

    let payload: GitHubIssueEvent;
    try {
      const parsed = JSON.parse(rawBody) as unknown;
      payload = parsed as GitHubIssueEvent;
    } catch {
      return c.json({ error: "invalid-json" }, 400);
    }

    if (payload.action !== "opened" && payload.action !== "labeled") {
      return c.body(null, 204);
    }

    const fullName = payload.repository?.full_name;
    if (!fullName) {
      return c.json({ error: "missing-repository" }, 400);
    }
    const resolvedOrgId = deps.config.repoToOrgId[fullName];
    if (!resolvedOrgId) {
      return c.json({ error: "repo-not-configured" }, 404);
    }

    const mapped = mapIssueToMission({
      event: payload,
      orgId: toOrgId(resolvedOrgId),
      missionId: deps.config.missionIdFactory(),
      systemUserId: deps.config.systemUserId,
      dispatchLabel: deps.config.dispatchLabel,
    });
    if (isErr(mapped)) {
      // Either `missing-dispatch-label` (most common — `issues.labeled` for
      // a non-dispatch label) or `unsupported-event` (defensive). Both are
      // accepted-but-no-op from GitHub's perspective.
      return c.body(null, 204);
    }

    const result = await deps.repository.insertFromIssue({
      orgId: toOrgId(resolvedOrgId),
      mission: mapped.value.mission,
      link: mapped.value.link,
    });

    if (result.outcome === "duplicate") {
      return c.json({ outcome: "duplicate" }, 200);
    }
    return c.json({ outcome: "inserted", missionId: mapped.value.mission.id }, 202);
  });

  return app;
};

/**
 * Production `MissionsRepository` backed by Drizzle + `withTenant`. Lives
 * in this file because it is purely the persistence side of the webhook
 * route — keeping it co-located avoids spreading the route's DB write
 * shape across the package.
 */
export const createDrizzleMissionsRepository = (db: OrcsDb): MissionsRepository => ({
  insertFromIssue: async ({ orgId, mission, link }) => {
    return withTenant(db, orgId, async (tx) => {
      // The unique constraint on `(org_id, owner, repo, issue_number)`
      // makes re-labels idempotent: we treat a unique-violation as a
      // signal that the issue is already dispatched and return
      // `duplicate` instead of crashing.
      try {
        await tx.insert(missions).values(mission);
        await tx.insert(missionGithubLinks).values(link);
        return { outcome: "inserted" as const };
      } catch (caught) {
        if (isUniqueViolation(caught)) {
          return { outcome: "duplicate" as const };
        }
        throw caught;
      }
    });
  },
});

const isUniqueViolation = (caught: unknown): boolean => {
  if (typeof caught !== "object" || caught === null) return false;
  const code = (caught as { readonly code?: unknown }).code;
  return code === "23505";
};
