import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import { __resetApiClient } from "../lib/api";

afterEach(() => {
  cleanup();
  __resetApiClient();
  vi.restoreAllMocks();
});
