-- orcs Row-Level Security policies.
--
-- Every tenant-scoped table has RLS enabled. The session variable
-- `orcs.org_id` must be set (via `SET LOCAL`) at the start of every
-- transaction; the queries/with-tenant.ts helper enforces this from the
-- application side.
--
-- Bypass policy: a privileged role (`orcs_admin`) is exempt from RLS so
-- that migrations and admin tooling can read across orgs. The default
-- application connection role (`orcs`) is *not* in that group.
--
-- Tables that intentionally have no RLS:
--   - organizations: rows visible to any session that knows the id
--     (callers prove org access via memberships before reading anything
--     else; the org row itself is metadata).
--   - users: global identities; visibility filtered by membership joins.
--   - audit_events: append-only; readable scope is enforced at query
--     time, not at the row level (compliance teams may need cross-org
--     reads via a separate role).

-- Tenant-scoped tables. We use FORCE ROW LEVEL SECURITY so that the
-- table owner is also subject to the policies — otherwise the
-- application connection (often the table owner in OSS deployments)
-- silently bypasses tenancy. Operational tooling that needs cross-org
-- reads must use a non-owner privileged role with BYPASSRLS.
ALTER TABLE memberships         ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships         FORCE  ROW LEVEL SECURITY;
ALTER TABLE missions            ENABLE ROW LEVEL SECURITY;
ALTER TABLE missions            FORCE  ROW LEVEL SECURITY;
ALTER TABLE mission_github_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE mission_github_links FORCE  ROW LEVEL SECURITY;
ALTER TABLE mission_runs        ENABLE ROW LEVEL SECURITY;
ALTER TABLE mission_runs        FORCE  ROW LEVEL SECURITY;
ALTER TABLE checkpoints         ENABLE ROW LEVEL SECURITY;
ALTER TABLE checkpoints         FORCE  ROW LEVEL SECURITY;
ALTER TABLE approvals           ENABLE ROW LEVEL SECURITY;
ALTER TABLE approvals           FORCE  ROW LEVEL SECURITY;
ALTER TABLE receipts            ENABLE ROW LEVEL SECURITY;
ALTER TABLE receipts            FORCE  ROW LEVEL SECURITY;
ALTER TABLE orcs                ENABLE ROW LEVEL SECURITY;
ALTER TABLE orcs                FORCE  ROW LEVEL SECURITY;
ALTER TABLE clans               ENABLE ROW LEVEL SECURITY;
ALTER TABLE clans               FORCE  ROW LEVEL SECURITY;
ALTER TABLE skills              ENABLE ROW LEVEL SECURITY;
ALTER TABLE skills              FORCE  ROW LEVEL SECURITY;
ALTER TABLE tools               ENABLE ROW LEVEL SECURITY;
ALTER TABLE tools               FORCE  ROW LEVEL SECURITY;
ALTER TABLE tool_credentials    ENABLE ROW LEVEL SECURITY;
ALTER TABLE tool_credentials    FORCE  ROW LEVEL SECURITY;
ALTER TABLE sandboxes           ENABLE ROW LEVEL SECURITY;
ALTER TABLE sandboxes           FORCE  ROW LEVEL SECURITY;
ALTER TABLE artifacts           ENABLE ROW LEVEL SECURITY;
ALTER TABLE artifacts           FORCE  ROW LEVEL SECURITY;
ALTER TABLE usage_events        ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_events        FORCE  ROW LEVEL SECURITY;

-- One uniform policy per table. The `current_setting(..., true)` call
-- returns NULL when the variable is unset; a NULL comparison is false,
-- which means an unset session sees zero tenant-scoped rows. This is
-- the correct fail-closed default.

CREATE POLICY tenant_isolation ON memberships
  USING (org_id = current_setting('orcs.org_id', true));

CREATE POLICY tenant_isolation ON missions
  USING (org_id = current_setting('orcs.org_id', true));

CREATE POLICY tenant_isolation ON mission_github_links
  USING (org_id = current_setting('orcs.org_id', true));

CREATE POLICY tenant_isolation ON mission_runs
  USING (org_id = current_setting('orcs.org_id', true));

CREATE POLICY tenant_isolation ON checkpoints
  USING (org_id = current_setting('orcs.org_id', true));

CREATE POLICY tenant_isolation ON approvals
  USING (org_id = current_setting('orcs.org_id', true));

CREATE POLICY tenant_isolation ON receipts
  USING (org_id = current_setting('orcs.org_id', true));

CREATE POLICY tenant_isolation ON orcs
  USING (org_id = current_setting('orcs.org_id', true));

CREATE POLICY tenant_isolation ON clans
  USING (org_id = current_setting('orcs.org_id', true));

CREATE POLICY tenant_isolation ON skills
  USING (org_id = current_setting('orcs.org_id', true));

CREATE POLICY tenant_isolation ON tools
  USING (org_id = current_setting('orcs.org_id', true));

CREATE POLICY tenant_isolation ON tool_credentials
  USING (org_id = current_setting('orcs.org_id', true));

CREATE POLICY tenant_isolation ON sandboxes
  USING (org_id = current_setting('orcs.org_id', true));

CREATE POLICY tenant_isolation ON artifacts
  USING (org_id = current_setting('orcs.org_id', true));

CREATE POLICY tenant_isolation ON usage_events
  USING (org_id = current_setting('orcs.org_id', true));
