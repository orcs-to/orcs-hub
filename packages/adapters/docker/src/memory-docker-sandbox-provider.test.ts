import { runSandboxProviderContract } from "@orcs-to/core";
import { describe } from "vitest";
import { MemoryDockerSandboxProvider } from "./memory-docker-sandbox-provider.js";

describe("MemoryDockerSandboxProvider", () => {
  runSandboxProviderContract(() => new MemoryDockerSandboxProvider());
});
