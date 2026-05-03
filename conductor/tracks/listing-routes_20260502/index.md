# Track: Listing routes (clans, orcs, receipts, approvals, events)

- ID: `listing-routes_20260502`
- Spec: [spec.md](./spec.md)
- Plan: [plan.md](./plan.md)
- Metadata: [metadata.json](./metadata.json)

Add the missing GET routes on `apps/api` for `/clans`, `/clans/:id`,
`/orcs`, `/orcs/:id`, `/receipts`, `/missions/:id/approvals`, and
`/missions/:id/runs/:runId/events`. Update `apps/web`'s `FetchApiClient`
to call them and remove the fixture fallbacks.
