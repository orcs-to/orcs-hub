import { verify } from "@octokit/webhooks-methods";
import type { Result } from "@orcs-to/core";
import { err, ok } from "@orcs-to/core";
import type { VerifySignatureFailure } from "./types.js";

export type VerifyWebhookSignatureInput = {
  readonly secret: string;
  readonly payload: string;
  readonly signature: string | null | undefined;
};

/**
 * Validate a GitHub webhook payload's `X-Hub-Signature-256` header against
 * the configured shared secret. Returns `ok(true)` on a match. Returns
 * `err("missing-signature")` if the header is absent (a misconfigured
 * App, not malice — but still rejected). Returns `err("invalid-signature")`
 * on a mismatch.
 *
 * Implementation is delegated to `@octokit/webhooks-methods` so this code
 * keeps up with future signing-algorithm changes (sha256 → ???) without
 * a hand-rolled HMAC drifting.
 *
 * The function works on the **raw request body** — re-serializing JSON
 * before verification will fail because GitHub signs the bytes-on-the-wire
 * exactly. The webhook route is responsible for capturing the raw body
 * before any framework-level JSON parsing.
 */
export const verifyWebhookSignature = async (
  input: VerifyWebhookSignatureInput,
): Promise<Result<true, VerifySignatureFailure>> => {
  if (!input.signature || input.signature.length === 0) {
    return err({ kind: "missing-signature" });
  }

  const matches = await verify(input.secret, input.payload, input.signature);
  if (!matches) {
    return err({ kind: "invalid-signature" });
  }
  return ok(true);
};
