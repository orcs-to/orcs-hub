import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { __resetApiClient } from "../lib/api";

// Production default flipped to the live `FetchApiClient`; the existing
// view tests render against fixtures, so pin the mock-mode env var
// before any test imports `apiClient()`. The `FetchApiClient` suite
// constructs the client directly and never reads this var.
beforeEach(() => {
  process.env["NEXT_PUBLIC_USE_MOCK_API"] = "1";
});

afterEach(() => {
  cleanup();
  __resetApiClient();
  vi.restoreAllMocks();
});
