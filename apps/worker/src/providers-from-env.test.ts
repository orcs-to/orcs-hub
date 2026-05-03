import {
  MemoryStorageProvider,
  NoopAgentAdapter,
  NoopSandboxProvider,
  StdoutTelemetryProvider,
} from "@orcs-to/core";
import type { OrcsDb } from "@orcs-to/db";
import { describe, expect, it } from "vitest";
import { type EnvBag, resolveProvidersFromEnv } from "./providers-from-env.js";

// We never query the db inside the resolver itself — only inject it
// into provider constructors — so a stub object is sufficient.
const stubDb = {} as unknown as OrcsDb;

class FakeAgentAdapter {
  capabilities() {
    return {
      runtime: "openai-agents-sdk" as const,
      supportsStreaming: true,
      supportsCancellation: true,
      supportsToolUse: true,
      supportedRiskLevels: ["low", "medium", "high"] as const,
    };
  }
  async *dispatch(): AsyncIterable<never> {}
}

class FakeStorageProvider {
  async put(): Promise<never> {
    throw new Error("not used");
  }
  async get(): Promise<never> {
    throw new Error("not used");
  }
  async sign(): Promise<never> {
    throw new Error("not used");
  }
  async list(): Promise<never> {
    throw new Error("not used");
  }
  async delete(): Promise<never> {
    throw new Error("not used");
  }
}

class FakeTelemetryProvider {
  startSpan() {
    return {
      setAttr: () => undefined,
      setStatus: () => undefined,
      end: () => undefined,
      context: () => ({ traceId: "0", spanId: "0" }),
    };
  }
  emitEvent() {}
  recordMetric() {}
}

const buildImporter = (modules: Record<string, unknown>) => {
  return async (specifier: string): Promise<unknown> => {
    const m = modules[specifier];
    if (!m) {
      throw new Error(`Cannot find module '${specifier}'`);
    }
    return m;
  };
};

describe("resolveProvidersFromEnv", () => {
  describe("defaults (no env)", () => {
    it("returns the wave-1 noop providers when no env keys are set", async () => {
      const env: EnvBag = {};
      const out = await resolveProvidersFromEnv(env, { db: stubDb });
      expect(out.agent).toBeInstanceOf(NoopAgentAdapter);
      expect(out.sandbox).toBeInstanceOf(NoopSandboxProvider);
      expect(out.storage).toBeInstanceOf(MemoryStorageProvider);
      expect(out.telemetry).toBeInstanceOf(StdoutTelemetryProvider);
    });

    it("treats empty-string env values as 'unset' (defaults applied)", async () => {
      const env: EnvBag = {
        ORCS_AGENT_RUNTIME: "noop",
        ORCS_STORAGE: "memory",
        ORCS_TELEMETRY: "stdout",
      };
      const out = await resolveProvidersFromEnv(env, { db: stubDb });
      expect(out.agent).toBeInstanceOf(NoopAgentAdapter);
    });
  });

  describe("validation", () => {
    it("throws when ORCS_AGENT_RUNTIME is unrecognized, naming the env var", async () => {
      const env: EnvBag = { ORCS_AGENT_RUNTIME: "cleud-code" };
      await expect(resolveProvidersFromEnv(env, { db: stubDb })).rejects.toThrow(
        /ORCS_AGENT_RUNTIME/,
      );
    });

    it("throws when ORCS_STORAGE is unrecognized", async () => {
      const env: EnvBag = { ORCS_STORAGE: "weka" };
      await expect(resolveProvidersFromEnv(env, { db: stubDb })).rejects.toThrow(/ORCS_STORAGE/);
    });

    it("throws when ORCS_TELEMETRY is unrecognized", async () => {
      const env: EnvBag = { ORCS_TELEMETRY: "datadog" };
      await expect(resolveProvidersFromEnv(env, { db: stubDb })).rejects.toThrow(/ORCS_TELEMETRY/);
    });
  });

  describe("openrouter agent", () => {
    it("constructs OpenRouterAgentAdapter via the importer when selected", async () => {
      let capturedDeps:
        | {
            apiKey: string;
            model: string;
            baseURL?: string;
            httpReferer?: string;
            appName?: string;
          }
        | undefined;
      class FakeOpenRouter extends FakeAgentAdapter {
        constructor(deps: {
          apiKey: string;
          model: string;
          baseURL?: string;
          httpReferer?: string;
          appName?: string;
        }) {
          super();
          capturedDeps = deps;
        }
      }
      const env: EnvBag = {
        ORCS_AGENT_RUNTIME: "openrouter",
        OPENROUTER_API_KEY: "sk-or-test",
        ORCS_OPENROUTER_MODEL: "tencent/hy3-preview:free",
        ORCS_OPENROUTER_HTTP_REFERER: "https://example.test",
        ORCS_OPENROUTER_APP_NAME: "orcs-test",
      };
      const importer = buildImporter({
        "@orcs-to/adapter-openrouter": { OpenRouterAgentAdapter: FakeOpenRouter },
      });
      const out = await resolveProvidersFromEnv(env, { db: stubDb, importer });
      expect(out.agent).toBeInstanceOf(FakeOpenRouter);
      expect(capturedDeps?.apiKey).toBe("sk-or-test");
      expect(capturedDeps?.model).toBe("tencent/hy3-preview:free");
      expect(capturedDeps?.httpReferer).toBe("https://example.test");
      expect(capturedDeps?.appName).toBe("orcs-test");
    });

    it("defaults the model to anthropic/claude-3.5-sonnet when ORCS_OPENROUTER_MODEL is unset", async () => {
      let capturedModel = "";
      class FakeOpenRouter extends FakeAgentAdapter {
        constructor(deps: { apiKey: string; model: string }) {
          super();
          capturedModel = deps.model;
        }
      }
      const env: EnvBag = {
        ORCS_AGENT_RUNTIME: "openrouter",
        OPENROUTER_API_KEY: "sk-or-test",
      };
      const importer = buildImporter({
        "@orcs-to/adapter-openrouter": { OpenRouterAgentAdapter: FakeOpenRouter },
      });
      await resolveProvidersFromEnv(env, { db: stubDb, importer });
      expect(capturedModel).toBe("anthropic/claude-3.5-sonnet");
    });

    it("throws a clear error when OPENROUTER_API_KEY is missing", async () => {
      const env: EnvBag = { ORCS_AGENT_RUNTIME: "openrouter" };
      await expect(resolveProvidersFromEnv(env, { db: stubDb })).rejects.toThrow(
        /OPENROUTER_API_KEY/,
      );
    });

    it("throws a clear error pointing at the env var when the adapter package is missing", async () => {
      const env: EnvBag = {
        ORCS_AGENT_RUNTIME: "openrouter",
        OPENROUTER_API_KEY: "sk-or-test",
      };
      const importer = buildImporter({}); // empty — no packages
      await expect(resolveProvidersFromEnv(env, { db: stubDb, importer })).rejects.toThrow(
        /@orcs-to\/adapter-openrouter is not installed.*ORCS_AGENT_RUNTIME=openrouter/,
      );
    });
  });

  describe("claude-code agent", () => {
    it("constructs ClaudeCodeAgentAdapter wired with the real Claude SDK module", async () => {
      let capturedSdk: { query: unknown } | undefined;
      class FakeClaude extends FakeAgentAdapter {
        constructor(deps: { sdk: { query: unknown } }) {
          super();
          capturedSdk = deps.sdk;
        }
      }
      const env: EnvBag = {
        ORCS_AGENT_RUNTIME: "claude-code",
        ANTHROPIC_API_KEY: "sk-ant-test",
      };
      const importer = buildImporter({
        "@orcs-to/adapter-claude-code": { ClaudeCodeAgentAdapter: FakeClaude },
        "@anthropic-ai/claude-agent-sdk": { query: () => undefined },
      });
      const out = await resolveProvidersFromEnv(env, { db: stubDb, importer });
      expect(out.agent).toBeInstanceOf(FakeClaude);
      expect(typeof capturedSdk?.query).toBe("function");
    });

    it("throws when ANTHROPIC_API_KEY is missing", async () => {
      const env: EnvBag = { ORCS_AGENT_RUNTIME: "claude-code" };
      await expect(resolveProvidersFromEnv(env, { db: stubDb })).rejects.toThrow(
        /ANTHROPIC_API_KEY/,
      );
    });

    it("throws when @orcs-to/adapter-claude-code is not installed", async () => {
      const env: EnvBag = {
        ORCS_AGENT_RUNTIME: "claude-code",
        ANTHROPIC_API_KEY: "sk-ant-test",
      };
      const importer = buildImporter({});
      await expect(resolveProvidersFromEnv(env, { db: stubDb, importer })).rejects.toThrow(
        /@orcs-to\/adapter-claude-code is not installed/,
      );
    });
  });

  describe("storage", () => {
    it("constructs MinioStorageProvider with env-driven endpoint, bucket, region and credentials", async () => {
      let capturedDeps: { db: OrcsDb } | undefined;
      let capturedOpts:
        | {
            endpoint?: string;
            region?: string;
            bucket?: string;
            credentials?: { accessKeyId: string; secretAccessKey: string };
          }
        | undefined;
      class FakeMinio extends FakeStorageProvider {
        constructor(
          deps: { db: OrcsDb },
          opts: {
            endpoint?: string;
            region?: string;
            bucket?: string;
            credentials?: { accessKeyId: string; secretAccessKey: string };
          },
        ) {
          super();
          capturedDeps = deps;
          capturedOpts = opts;
        }
      }
      const env: EnvBag = {
        ORCS_STORAGE: "minio",
        MINIO_ENDPOINT: "http://minio.local:9000",
        MINIO_ACCESS_KEY: "ak",
        MINIO_SECRET_KEY: "sk",
        MINIO_BUCKET: "demo",
        MINIO_REGION: "eu-west-1",
      };
      const importer = buildImporter({
        "@orcs-to/adapter-storage-minio": { MinioStorageProvider: FakeMinio },
      });
      const out = await resolveProvidersFromEnv(env, { db: stubDb, importer });
      expect(out.storage).toBeInstanceOf(FakeMinio);
      expect(capturedDeps?.db).toBe(stubDb);
      expect(capturedOpts?.endpoint).toBe("http://minio.local:9000");
      expect(capturedOpts?.bucket).toBe("demo");
      expect(capturedOpts?.region).toBe("eu-west-1");
      expect(capturedOpts?.credentials?.accessKeyId).toBe("ak");
      expect(capturedOpts?.credentials?.secretAccessKey).toBe("sk");
    });

    it("falls back to local-MinIO defaults when MINIO_* env is unset", async () => {
      let capturedOpts: { endpoint?: string; bucket?: string } | undefined;
      class FakeMinio extends FakeStorageProvider {
        constructor(_deps: { db: OrcsDb }, opts: { endpoint?: string; bucket?: string }) {
          super();
          capturedOpts = opts;
        }
      }
      const env: EnvBag = { ORCS_STORAGE: "minio" };
      const importer = buildImporter({
        "@orcs-to/adapter-storage-minio": { MinioStorageProvider: FakeMinio },
      });
      await resolveProvidersFromEnv(env, { db: stubDb, importer });
      expect(capturedOpts?.endpoint).toBe("http://localhost:9000");
      expect(capturedOpts?.bucket).toBe("orcs-artifacts");
    });
  });

  describe("telemetry", () => {
    it("constructs OtelTelemetryProvider with OTEL_EXPORTER_OTLP_ENDPOINT", async () => {
      let capturedOpts: { endpoint?: string; serviceName?: string } | undefined;
      class FakeOtel extends FakeTelemetryProvider {
        constructor(opts: { endpoint?: string; serviceName?: string }) {
          super();
          capturedOpts = opts;
        }
      }
      const env: EnvBag = {
        ORCS_TELEMETRY: "otel",
        OTEL_EXPORTER_OTLP_ENDPOINT: "http://collector.local:4318",
      };
      const importer = buildImporter({
        "@orcs-to/adapter-telemetry-otel": { OtelTelemetryProvider: FakeOtel },
      });
      const out = await resolveProvidersFromEnv(env, { db: stubDb, importer });
      expect(out.telemetry).toBeInstanceOf(FakeOtel);
      expect(capturedOpts?.endpoint).toBe("http://collector.local:4318");
      expect(capturedOpts?.serviceName).toBe("orcs-worker");
    });

    it("throws when @orcs-to/adapter-telemetry-otel is not installed", async () => {
      const env: EnvBag = { ORCS_TELEMETRY: "otel" };
      const importer = buildImporter({});
      await expect(resolveProvidersFromEnv(env, { db: stubDb, importer })).rejects.toThrow(
        /@orcs-to\/adapter-telemetry-otel is not installed/,
      );
    });
  });
});
