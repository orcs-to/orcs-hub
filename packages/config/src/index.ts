import { z } from "zod";

/**
 * Base environment schema. Apps extend this with their own additions.
 * Empty in v0 — full env schema (DATABASE_URL, TEMPORAL_ADDRESS,
 * STRIPE_SECRET, OTel exporter URL, etc.) lands as those subsystems wire
 * in.
 */
export const baseEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

export type BaseEnv = z.infer<typeof baseEnvSchema>;

export const parseEnv = <S extends z.ZodObject<z.ZodRawShape>>(
  schema: S,
  source: NodeJS.ProcessEnv = process.env,
): z.infer<S> => {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`invalid environment: ${parsed.error.message}`);
  }
  return parsed.data;
};
