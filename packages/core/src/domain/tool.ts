import type { OrgId, ToolCredentialId, ToolId } from "../types/branded.js";

/**
 * How orcs reach the tool. MCP is the default and preferred protocol
 * (Anthropic's open standard). HTTP and CLI cover ad-hoc integrations
 * during the v0 era; `local` covers in-process tools.
 */
export type ToolProtocol = "mcp" | "http" | "cli" | "local";

/**
 * Risk classification for a tool invocation. Drives default checkpoint
 * policy: `dangerous` tools always require approval regardless of mission
 * risk level.
 *
 * - `safe`: read-only, no external effects (`grep`, `cat`).
 * - `caution`: writes inside the sandbox only.
 * - `external`: writes outside the sandbox (PR creation, ticket posting).
 * - `dangerous`: irreversible, prod-touching, or financial.
 */
export type ToolRiskClass = "safe" | "caution" | "external" | "dangerous";

/**
 * A capability registered for use by orcs. The `schema` field carries the
 * MCP-style input contract serialized as JSON Schema. Auth is referenced
 * by ID into the secrets store rather than inlined.
 */
export type Tool = {
  readonly id: ToolId;
  readonly orgId: OrgId;
  readonly name: string;
  readonly description: string;
  readonly protocol: ToolProtocol;
  readonly endpoint: string;
  readonly schema: string;
  readonly riskClass: ToolRiskClass;
  readonly credentialId: ToolCredentialId | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

/**
 * Reference to a credential held by the secrets store. The actual secret
 * material never lives in the `Tool` row; this is a pointer for the
 * provider to resolve at invocation time.
 */
export type ToolCredential = {
  readonly id: ToolCredentialId;
  readonly orgId: OrgId;
  readonly toolId: ToolId;
  readonly kind: "bearer" | "basic" | "oauth2" | "api-key" | "none";
  readonly secretRef: string;
  readonly createdAt: Date;
};
