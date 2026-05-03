---
"@orcs-to/api": patch
"@orcs-to/web": patch
---

Add the missing GET listing routes on `apps/api`: `/clans`, `/clans/:id`, `/orcs`, `/orcs/:id`, `/receipts` (paginated, with `since`), `/missions/:id/approvals`, and `/missions/:id/runs/:runId/events`. All routes require a session, run inside `withTenant`, and surface cross-tenant access as 404. `FetchApiClient` in `apps/web` now calls these routes for `listClans`, `listOrcs`, `listReceipts`, `listApprovals`, and `listRunEvents` instead of falling back to fixtures. `MockApiClient` is unchanged.
