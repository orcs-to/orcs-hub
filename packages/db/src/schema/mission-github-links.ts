import { integer, pgTable, primaryKey, text, timestamp, unique } from "drizzle-orm/pg-core";
import { missions } from "./missions.js";
import { organizations } from "./orgs.js";

/**
 * Side-table linking an orcs `Mission` to its originating GitHub issue
 * (and, once one is opened, the resulting pull request). Kept out of the
 * `missions` row so the canonical mission shape stays integration-agnostic
 * — additional integrations (Linear, Slack) get their own side-tables
 * rather than competing for JSONB space on the hot path.
 *
 * One link per mission for v0 (`mission_id` is the primary key). The
 * `(org_id, owner, repo, issue_number)` unique constraint blocks duplicate
 * dispatches for the same issue: re-labeling an already-dispatched issue
 * is a no-op rather than a second mission.
 *
 * RLS-scoped under `tenant_isolation` (see `policies/rls.sql`).
 */
export const missionGithubLinks = pgTable(
  "mission_github_links",
  {
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    missionId: text("mission_id")
      .notNull()
      .references(() => missions.id, { onDelete: "cascade" }),
    owner: text("owner").notNull(),
    repo: text("repo").notNull(),
    issueNumber: integer("issue_number").notNull(),
    prNumber: integer("pr_number"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.missionId] }),
    uniqueIssue: unique("mission_github_links_org_repo_issue_unique").on(
      t.orgId,
      t.owner,
      t.repo,
      t.issueNumber,
    ),
  }),
);

export type MissionGithubLinkRow = typeof missionGithubLinks.$inferSelect;
export type MissionGithubLinkInsert = typeof missionGithubLinks.$inferInsert;
