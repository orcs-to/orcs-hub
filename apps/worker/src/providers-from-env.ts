import {
  type AgentAdapter,
  MemoryStorageProvider,
  NoopAgentAdapter,
  NoopSandboxProvider,
  type SandboxProvider,
  StdoutTelemetryProvider,
  type StorageProvider,
  type TelemetryProvider,
} from "@orcs-to/core";
import type { OrcsDb } from "@orcs-to/db";

/**
 * Selectors the worker reads from process.env to decide which real
 * provider implementations to wire in. Each value is intentionally a
 * tiny enum so a typo (`ORCS_AGENT_RUNTIME=cleud-code`) surfaces a
 * loud error at boot rather than silently falling back to a noop.
 */
export type AgentRuntimeSelector = "noop" | "claude-code" | "openrouter";
export type StorageSelector = "memory" | "minio";
export type TelemetrySelector = "stdout" | "otel";

/**
 * Subset of `process.env` the resolver consumes. Accepting a plain
 * record (instead of reading `process.env` directly) makes the
 * resolver trivially unit-testable: tests inject a synthetic env
 * without having to mutate global state.
 */
export type EnvBag = Readonly<Record<string, string | undefined>>;

/**
 * The shape returned to the worker bootstrap. Telemetry is included so
 * the worker boots its `worker.boot` span against the env-resolved
 * provider rather than always hard-coding `StdoutTelemetryProvider`.
 *
 * Storage is resolved here so a future track that wires storage into
 * `produceReceipt` (artifacts) gets it for free; the activities bag
 * does not yet read `storage` but threading it now lets the bootstrap
 * surface configuration mistakes (missing MinIO env, package not
 * installed) before any work is dispatched.
 */
export type ResolvedProviders = {
  readonly agent: AgentAdapter;
  readonly sandbox: SandboxProvider;
  readonly storage: StorageProvider;
  readonly telemetry: TelemetryProvider;
};

/**
 * Resolver dependencies. Splitting the dynamic `import()` out as
 * `importer` lets tests inject stubs for adapter packages without
 * having to install them on disk inside the test process.
 */
export type ProviderResolverDeps = {
  /**
   * Drizzle client. Required for adapters that persist metadata
   * (currently only `MinioStorageProvider`).
   */
  readonly db: OrcsDb;
  /**
   * Dynamic-import indirection. Defaults to the standard
   * `import(specifier)` in production. Tests pass a fake that maps
   * specifiers to in-process module objects.
   */
  readonly importer?: (specifier: string) => Promise<unknown>;
};

/**
 * Pick the provider implementations the worker registers, driven by
 * env vars. Defaults preserve the wave-1 behavior: when no env keys
 * are set, every provider is a noop, identical to what
 * `defaultProviders()` returned before this track.
 *
 * Adapter packages are loaded via `await import(...)` so the worker
 * starts even when the optional packages are absent. A typo in
 * `ORCS_AGENT_RUNTIME` (or a missing API key for the chosen runtime)
 * throws a clear error at boot, with the offending env var named so
 * operators do not have to grep the codebase.
 */
export const resolveProvidersFromEnv = async (
  env: EnvBag,
  deps: ProviderResolverDeps,
): Promise<ResolvedProviders> => {
  const importer = deps.importer ?? defaultImporter;

  const agent = await resolveAgent(env, importer);
  const sandbox = resolveSandbox();
  const storage = await resolveStorage(env, importer, deps.db);
  const telemetry = await resolveTelemetry(env, importer);

  return { agent, sandbox, storage, telemetry };
};

const defaultImporter = (specifier: string): Promise<unknown> => import(specifier);

const resolveAgent = async (
  env: EnvBag,
  importer: (specifier: string) => Promise<unknown>,
): Promise<AgentAdapter> => {
  const runtime = parseAgentRuntime(env["ORCS_AGENT_RUNTIME"]);
  switch (runtime) {
    case "noop":
      return new NoopAgentAdapter();
    case "claude-code":
      return await loadClaudeCodeAgent(env, importer);
    case "openrouter":
      return await loadOpenRouterAgent(env, importer);
  }
};

const resolveSandbox = (): SandboxProvider => {
  // Sandbox env wiring lands with the docker-sandbox track. Until then
  // every selector resolves to the noop, matching wave-1 behavior.
  return new NoopSandboxProvider();
};

const resolveStorage = async (
  env: EnvBag,
  importer: (specifier: string) => Promise<unknown>,
  db: OrcsDb,
): Promise<StorageProvider> => {
  const selector = parseStorageSelector(env["ORCS_STORAGE"]);
  switch (selector) {
    case "memory":
      return new MemoryStorageProvider();
    case "minio":
      return await loadMinioStorage(env, importer, db);
  }
};

const resolveTelemetry = async (
  env: EnvBag,
  importer: (specifier: string) => Promise<unknown>,
): Promise<TelemetryProvider> => {
  const selector = parseTelemetrySelector(env["ORCS_TELEMETRY"]);
  switch (selector) {
    case "stdout":
      return new StdoutTelemetryProvider();
    case "otel":
      return await loadOtelTelemetry(env, importer);
  }
};

// --- selector parsers ---------------------------------------------------

const parseAgentRuntime = (value: string | undefined): AgentRuntimeSelector => {
  const v = (value ?? "noop").toLowerCase();
  if (v === "noop" || v === "claude-code" || v === "openrouter") return v;
  throw new Error(
    `ORCS_AGENT_RUNTIME=${JSON.stringify(value)} is not a valid value. Expected one of: "noop", "claude-code", "openrouter".`,
  );
};

const parseStorageSelector = (value: string | undefined): StorageSelector => {
  const v = (value ?? "memory").toLowerCase();
  if (v === "memory" || v === "minio") return v;
  throw new Error(
    `ORCS_STORAGE=${JSON.stringify(value)} is not a valid value. Expected one of: "memory", "minio".`,
  );
};

const parseTelemetrySelector = (value: string | undefined): TelemetrySelector => {
  const v = (value ?? "stdout").toLowerCase();
  if (v === "stdout" || v === "otel") return v;
  throw new Error(
    `ORCS_TELEMETRY=${JSON.stringify(value)} is not a valid value. Expected one of: "stdout", "otel".`,
  );
};

// --- adapter loaders ----------------------------------------------------

const loadClaudeCodeAgent = async (
  env: EnvBag,
  importer: (specifier: string) => Promise<unknown>,
): Promise<AgentAdapter> => {
  // The Claude adapter requires the Anthropic SDK at construction time.
  // We import both lazily so the worker only pays the cost when
  // Claude is actually selected.
  const apiKey = env["ANTHROPIC_API_KEY"];
  if (!apiKey) {
    throw new Error("ORCS_AGENT_RUNTIME=claude-code requires ANTHROPIC_API_KEY to be set.");
  }

  const adapterPkg = await tryImport<{
    new (deps: { sdk: { query: (...args: unknown[]) => unknown }; model?: string }): AgentAdapter;
    ClaudeCodeAgentAdapter: new (deps: {
      sdk: { query: (...args: unknown[]) => unknown };
      model?: string;
    }) => AgentAdapter;
  }>(
    importer,
    "@orcs-to/adapter-claude-code",
    "@orcs-to/adapter-claude-code is not installed. Add it to apps/worker dependencies to enable ORCS_AGENT_RUNTIME=claude-code.",
  );

  const sdkPkg = await tryImport<{
    query: (...args: unknown[]) => unknown;
  }>(
    importer,
    "@anthropic-ai/claude-agent-sdk",
    "@anthropic-ai/claude-agent-sdk is not installed. Add it to apps/worker dependencies to enable ORCS_AGENT_RUNTIME=claude-code.",
  );

  const Adapter = adapterPkg.ClaudeCodeAgentAdapter;
  const sdk = { query: sdkPkg.query };
  const modelOpt = env["ORCS_CLAUDE_MODEL"];
  return new Adapter({ sdk, ...(modelOpt ? { model: modelOpt } : {}) });
};

const loadOpenRouterAgent = async (
  env: EnvBag,
  importer: (specifier: string) => Promise<unknown>,
): Promise<AgentAdapter> => {
  const apiKey = env["OPENROUTER_API_KEY"];
  if (!apiKey) {
    throw new Error("ORCS_AGENT_RUNTIME=openrouter requires OPENROUTER_API_KEY to be set.");
  }
  const model = env["ORCS_OPENROUTER_MODEL"] ?? "anthropic/claude-3.5-sonnet";

  const adapterPkg = await tryImport<{
    OpenRouterAgentAdapter: new (deps: {
      apiKey: string;
      model: string;
      baseURL?: string;
      httpReferer?: string;
      appName?: string;
    }) => AgentAdapter;
  }>(
    importer,
    "@orcs-to/adapter-openrouter",
    "@orcs-to/adapter-openrouter is not installed. Add it to apps/worker dependencies to enable ORCS_AGENT_RUNTIME=openrouter.",
  );

  const Adapter = adapterPkg.OpenRouterAgentAdapter;
  const baseURL = env["ORCS_OPENROUTER_BASE_URL"];
  const httpReferer = env["ORCS_OPENROUTER_HTTP_REFERER"];
  const appName = env["ORCS_OPENROUTER_APP_NAME"];
  return new Adapter({
    apiKey,
    model,
    ...(baseURL ? { baseURL } : {}),
    ...(httpReferer ? { httpReferer } : {}),
    ...(appName ? { appName } : {}),
  });
};

const loadMinioStorage = async (
  env: EnvBag,
  importer: (specifier: string) => Promise<unknown>,
  db: OrcsDb,
): Promise<StorageProvider> => {
  const adapterPkg = await tryImport<{
    MinioStorageProvider: new (
      deps: { db: OrcsDb },
      options: {
        endpoint?: string;
        region?: string;
        bucket?: string;
        credentials?: { accessKeyId: string; secretAccessKey: string };
      },
    ) => StorageProvider;
  }>(
    importer,
    "@orcs-to/adapter-storage-minio",
    "@orcs-to/adapter-storage-minio is not installed. Add it to apps/worker dependencies to enable ORCS_STORAGE=minio.",
  );

  const Adapter = adapterPkg.MinioStorageProvider;
  const endpoint = env["MINIO_ENDPOINT"] ?? "http://localhost:9000";
  const accessKeyId = env["MINIO_ACCESS_KEY"] ?? "minioadmin";
  const secretAccessKey = env["MINIO_SECRET_KEY"] ?? "minioadmin";
  const bucket = env["MINIO_BUCKET"] ?? "orcs-artifacts";
  const region = env["MINIO_REGION"] ?? "us-east-1";

  return new Adapter(
    { db },
    {
      endpoint,
      region,
      bucket,
      credentials: { accessKeyId, secretAccessKey },
    },
  );
};

const loadOtelTelemetry = async (
  env: EnvBag,
  importer: (specifier: string) => Promise<unknown>,
): Promise<TelemetryProvider> => {
  const adapterPkg = await tryImport<{
    OtelTelemetryProvider: new (options: {
      endpoint?: string;
      serviceName?: string;
      transport?: "otlp-http" | "otlp-grpc" | "in-memory";
    }) => TelemetryProvider;
  }>(
    importer,
    "@orcs-to/adapter-telemetry-otel",
    "@orcs-to/adapter-telemetry-otel is not installed. Add it to apps/worker dependencies to enable ORCS_TELEMETRY=otel.",
  );

  const Adapter = adapterPkg.OtelTelemetryProvider;
  const endpoint = env["OTEL_EXPORTER_OTLP_ENDPOINT"];
  const serviceName = env["OTEL_SERVICE_NAME"] ?? "orcs-worker";
  return new Adapter({
    serviceName,
    transport: "otlp-http",
    ...(endpoint ? { endpoint } : {}),
  });
};

// --- import helper ------------------------------------------------------

const tryImport = async <T>(
  importer: (specifier: string) => Promise<unknown>,
  specifier: string,
  notInstalledMessage: string,
): Promise<T> => {
  try {
    return (await importer(specifier)) as T;
  } catch (cause) {
    // Surface a clear, env-var-pointing error so operators do not have
    // to read TypeScript stack traces to figure out what to install.
    throw new Error(notInstalledMessage, { cause });
  }
};
