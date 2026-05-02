---
"@orcs-to/db": minor
---

Initial public release of @orcs-to/db.

- Drizzle schemas for 17 tables (orgs, users, memberships, missions, mission_runs, checkpoints, approvals, receipts, orcs, clans, skills, tools, tool_credentials, sandboxes, artifacts, audit_events, usage_events)
- ENABLE + FORCE Row-Level Security on all 14 tenant-scoped tables, with `tenant_isolation` policies keyed off `current_setting('orcs.org_id')`
- `withTenant(db, orgId, callback)` helper — transaction-scoped tenant context
- `migrate.ts` runtime applier: Drizzle migrations + idempotent RLS policy application
- Initial migration: 17 tables, 30 FKs
- testcontainers-based integration tests proving cross-tenant isolation
- Schema-shape type tests aligning Drizzle row types with @orcs-to/core domain types
