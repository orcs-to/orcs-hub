# Track: Real FetchApiClient + CORS

- ID: `api-real-fetch-client_20260502`
- Spec: [spec.md](./spec.md)
- Plan: [plan.md](./plan.md)
- Metadata: [metadata.json](./metadata.json)

Replace the `FetchApiClient` stub in `apps/web` with a real
implementation, add CORS to `apps/api`, and wire the two apps together
end-to-end. Includes msw-backed wire tests, loading/error boundaries,
and a README quickstart for running the web against the API.
