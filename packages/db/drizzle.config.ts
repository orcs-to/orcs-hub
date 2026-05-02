import { defineConfig } from "drizzle-kit";

export default defineConfig({
  // drizzle-kit's loader does not handle NodeNext .js→.ts rewriting, so
  // we point it at the compiled JS output. Run `pnpm build` before
  // `pnpm db:generate` (Turborepo's `^build` dependency handles this in
  // CI; locally call them in sequence).
  schema: "./dist/schema/index.js",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env["DATABASE_URL"] ?? "postgres://orcs:orcs@localhost:5432/orcs",
  },
  verbose: true,
  strict: true,
});
