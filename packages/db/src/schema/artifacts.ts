import { bigint, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { missionRuns } from "./mission-runs.js";
import { organizations } from "./orgs.js";

/**
 * Metadata about an artifact stored via `StorageProvider`. Bytes live in
 * the storage backend (MinIO/S3); this row is the index entry the rest
 * of the system queries.
 */
export const artifacts = pgTable("artifacts", {
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  missionRunId: text("mission_run_id")
    .notNull()
    .references(() => missionRuns.id, { onDelete: "cascade" }),
  filename: text("filename").notNull(),
  contentType: text("content_type").notNull(),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
  sha256: text("sha256").notNull(),
  /** Backend-specific opaque key for retrieval (S3 key, MinIO path). */
  storageKey: text("storage_key").notNull(),
  storedAt: timestamp("stored_at", { withTimezone: true }).defaultNow().notNull(),
  storageVersion: integer("storage_version").notNull().default(1),
});
