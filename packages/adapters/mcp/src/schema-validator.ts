import { Ajv, type ValidateFunction } from "ajv";
import * as addFormatsModule from "ajv-formats";

type AddFormatsFn = (ajv: Ajv) => Ajv;
// `ajv-formats` ships as a CJS module whose runtime export is the
// function itself (`module.exports = formatsPlugin`); the TS d.ts only
// surfaces the function via `default`. We accept either shape here so
// the import works with both `verbatimModuleSyntax` and bundlers that
// strip the namespace wrapper.
const addFormats: AddFormatsFn = ((): AddFormatsFn => {
  const mod = addFormatsModule as unknown as AddFormatsFn | { readonly default: AddFormatsFn };
  return typeof mod === "function" ? mod : mod.default;
})();

type CacheEntry = {
  readonly fingerprint: string;
  readonly validate: ValidateFunction;
};

/**
 * JSON-Schema validator with a per-tool cache. The cache key is the tool
 * id; the entry is invalidated when the schema fingerprint changes
 * (callers pass `updatedAt.toISOString()` as the fingerprint, so a tool
 * row update naturally drops stale validators).
 *
 * The validator is configured permissively: unknown keywords are allowed
 * (MCP servers ship a wide variety of dialects) and `ajv-formats`
 * registers `email`, `uri`, `date-time`, etc.
 */
export class SchemaValidator {
  private readonly ajv: Ajv;
  private readonly cache = new Map<string, CacheEntry>();

  constructor() {
    this.ajv = new Ajv({
      allErrors: true,
      strict: false,
      useDefaults: false,
      coerceTypes: false,
    });
    addFormats(this.ajv);
  }

  /**
   * Validate `input` against the schema string for the given tool. Returns
   * `null` on success or a human-readable error message on failure.
   */
  validate(input: {
    readonly toolId: string;
    readonly schemaJson: string;
    readonly fingerprint: string;
    readonly value: unknown;
  }): string | null {
    const validator = this.getValidator(input.toolId, input.schemaJson, input.fingerprint);
    if (validator === null) {
      return "tool schema is not valid JSON";
    }
    const ok = validator(input.value);
    if (ok) return null;
    return formatErrors(validator);
  }

  private getValidator(
    toolId: string,
    schemaJson: string,
    fingerprint: string,
  ): ValidateFunction | null {
    const cached = this.cache.get(toolId);
    if (cached && cached.fingerprint === fingerprint) {
      return cached.validate;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(schemaJson);
    } catch {
      return null;
    }
    const validate = this.ajv.compile(parsed as Record<string, unknown>);
    this.cache.set(toolId, { fingerprint, validate });
    return validate;
  }
}

const formatErrors = (validator: ValidateFunction): string => {
  const errors = validator.errors ?? [];
  if (errors.length === 0) return "schema validation failed";
  return errors
    .map((err) => {
      const path = err.instancePath || "/";
      return `${path} ${err.message ?? "invalid"}`.trim();
    })
    .join("; ");
};
