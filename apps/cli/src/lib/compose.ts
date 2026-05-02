import { dump } from "js-yaml";

/**
 * Image tags for the orcs services. The `ghcr.io/orcs-to/*` images do
 * not exist in any registry yet — they are the v0.1 release artifacts.
 *
 * TODO(cli-summon): publish web/api/worker images to ghcr.io as part
 * of the 0.1.0 release pipeline; until then `summon` requires the
 * workspace-build path (run from inside the orcs-hub checkout).
 */
export const IMAGE_TAGS = {
  postgres: "postgres:17-alpine",
  temporal: "temporalio/auto-setup:1.25.2",
  temporalUi: "temporalio/ui:2.31.2",
  minio: "minio/minio:RELEASE.2024-12-13T22-19-12Z",
  jaeger: "jaegertracing/all-in-one:1.62.0",
  web: "ghcr.io/orcs-to/web:0.1.0",
  api: "ghcr.io/orcs-to/api:0.1.0",
  worker: "ghcr.io/orcs-to/worker:0.1.0",
} as const;

export const SERVICE_NAMES = [
  "postgres",
  "temporal",
  "temporal-ui",
  "minio",
  "jaeger",
  "api",
  "worker",
  "web",
] as const;

export type ServiceName = (typeof SERVICE_NAMES)[number];

export type ComposeMode = "workspace-build" | "registry-pull";

export type BuildOrcsComposeInput = {
  readonly mode: ComposeMode;
  /**
   * Repo root used as `context` for workspace-build image blocks.
   * Ignored when `mode === "registry-pull"`.
   */
  readonly contextDir?: string;
};

type ServiceDef = Record<string, unknown>;

type ComposeDoc = {
  readonly services: Record<ServiceName, ServiceDef>;
  readonly volumes: Record<string, Record<string, string> | null>;
};

const POSTGRES_PASSWORD = "orcs";

/**
 * Build the orcs compose document. The shape is stable enough to
 * snapshot in tests; callers should not mutate the returned object.
 */
export const buildOrcsCompose = (input: BuildOrcsComposeInput): ComposeDoc => {
  const ctx = input.contextDir ?? ".";

  const appImageOrBuild = (service: "web" | "api" | "worker"): ServiceDef => {
    if (input.mode === "registry-pull") {
      return { image: IMAGE_TAGS[service] };
    }
    return {
      image: `orcs-to/${service}:local`,
      build: {
        context: ctx,
        dockerfile: `apps/${service}/Dockerfile`,
      },
    };
  };

  return {
    services: {
      postgres: {
        image: IMAGE_TAGS.postgres,
        environment: {
          POSTGRES_USER: "orcs",
          POSTGRES_PASSWORD,
          POSTGRES_DB: "orcs",
        },
        ports: ["5432:5432"],
        volumes: ["orcs-postgres-data:/var/lib/postgresql/data"],
        healthcheck: {
          test: ["CMD", "pg_isready", "-U", "orcs"],
          interval: "2s",
          timeout: "5s",
          retries: 30,
        },
      },
      temporal: {
        image: IMAGE_TAGS.temporal,
        depends_on: { postgres: { condition: "service_healthy" } },
        environment: {
          DB: "postgres12",
          DB_PORT: "5432",
          POSTGRES_USER: "orcs",
          POSTGRES_PWD: POSTGRES_PASSWORD,
          POSTGRES_SEEDS: "postgres",
          DYNAMIC_CONFIG_FILE_PATH: "config/dynamicconfig/development-sql.yaml",
        },
        ports: ["7233:7233"],
        healthcheck: {
          test: ["CMD", "tctl", "--address", "127.0.0.1:7233", "cluster", "health"],
          interval: "5s",
          timeout: "5s",
          retries: 30,
        },
      },
      "temporal-ui": {
        image: IMAGE_TAGS.temporalUi,
        depends_on: ["temporal"],
        environment: {
          TEMPORAL_ADDRESS: "temporal:7233",
          TEMPORAL_CORS_ORIGINS: "http://localhost:3000",
        },
        ports: ["8233:8080"],
      },
      minio: {
        image: IMAGE_TAGS.minio,
        command: 'server /data --console-address ":9001"',
        environment: {
          MINIO_ROOT_USER: "orcsadmin",
          MINIO_ROOT_PASSWORD: "orcsadmin",
        },
        ports: ["9000:9000", "9001:9001"],
        volumes: ["orcs-minio-data:/data"],
        healthcheck: {
          test: ["CMD", "curl", "-f", "http://localhost:9000/minio/health/ready"],
          interval: "5s",
          timeout: "5s",
          retries: 30,
        },
      },
      jaeger: {
        image: IMAGE_TAGS.jaeger,
        environment: { COLLECTOR_OTLP_ENABLED: "true" },
        ports: ["16686:16686", "4317:4317", "4318:4318"],
        healthcheck: {
          test: ["CMD-SHELL", "wget -q --spider http://localhost:16686/ || exit 1"],
          interval: "5s",
          timeout: "5s",
          retries: 30,
        },
      },
      api: {
        ...appImageOrBuild("api"),
        depends_on: {
          postgres: { condition: "service_healthy" },
          temporal: { condition: "service_healthy" },
        },
        environment: {
          PORT: "3001",
          ORCS_DATABASE_URL: "postgres://orcs:orcs@postgres:5432/orcs",
          ORCS_TEMPORAL_ADDRESS: "temporal:7233",
          ORCS_AUTH_BASE_URL: "http://localhost:3001",
          OTEL_EXPORTER_OTLP_ENDPOINT: "http://jaeger:4318",
        },
        ports: ["3001:3001"],
        healthcheck: {
          test: ["CMD-SHELL", "wget -q --spider http://localhost:3001/healthz || exit 1"],
          interval: "5s",
          timeout: "5s",
          retries: 30,
        },
      },
      worker: {
        ...appImageOrBuild("worker"),
        depends_on: {
          postgres: { condition: "service_healthy" },
          temporal: { condition: "service_healthy" },
        },
        environment: {
          ORCS_DATABASE_URL: "postgres://orcs:orcs@postgres:5432/orcs",
          ORCS_TEMPORAL_ADDRESS: "temporal:7233",
          OTEL_EXPORTER_OTLP_ENDPOINT: "http://jaeger:4318",
        },
      },
      web: {
        ...appImageOrBuild("web"),
        depends_on: ["api"],
        environment: {
          PORT: "3000",
          NEXT_PUBLIC_API_URL: "http://localhost:3001",
        },
        ports: ["3000:3000"],
        healthcheck: {
          test: ["CMD-SHELL", "wget -q --spider http://localhost:3000/ || exit 1"],
          interval: "5s",
          timeout: "5s",
          retries: 30,
        },
      },
    },
    volumes: {
      "orcs-postgres-data": null,
      "orcs-minio-data": null,
    },
  };
};

/**
 * Serialize a compose document to YAML with a leading banner comment
 * so users opening the file see it is generated.
 */
export const serializeCompose = (doc: ComposeDoc): string => {
  const banner =
    "# Generated by `orcs summon`. Edit at your own risk; running\n" +
    "# `orcs summon` again will regenerate this file unless you pass\n" +
    "# --file <path> to point at a different compose file.\n";
  const yaml = dump(doc, { lineWidth: 120, noRefs: true, sortKeys: false });
  return `${banner}\n${yaml}`;
};

export const DEFAULT_COMPOSE_FILENAME = "docker-compose.orcs.yml";
