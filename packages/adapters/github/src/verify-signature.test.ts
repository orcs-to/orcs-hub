import { sign } from "@octokit/webhooks-methods";
import { isErr, isOk } from "@orcs-to/core";
import { describe, expect, it } from "vitest";
import { verifyWebhookSignature } from "./verify-signature.js";

const SECRET = "shh-test-secret";
const PAYLOAD = JSON.stringify({ action: "opened", issue: { number: 1 } });

describe("verifyWebhookSignature", () => {
  it("accepts a payload signed with the matching secret", async () => {
    const signature = await sign(SECRET, PAYLOAD);
    const result = await verifyWebhookSignature({
      secret: SECRET,
      payload: PAYLOAD,
      signature,
    });
    expect(isOk(result)).toBe(true);
  });

  it("rejects a tampered payload", async () => {
    const signature = await sign(SECRET, PAYLOAD);
    const result = await verifyWebhookSignature({
      secret: SECRET,
      payload: `${PAYLOAD}TAMPERED`,
      signature,
    });
    expect(isErr(result)).toBe(true);
    if (!isErr(result)) return;
    expect(result.error.kind).toBe("invalid-signature");
  });

  it("rejects a signature signed with a different secret", async () => {
    const signature = await sign("not-the-secret", PAYLOAD);
    const result = await verifyWebhookSignature({
      secret: SECRET,
      payload: PAYLOAD,
      signature,
    });
    expect(isErr(result)).toBe(true);
    if (!isErr(result)) return;
    expect(result.error.kind).toBe("invalid-signature");
  });

  it("returns missing-signature when the header is absent", async () => {
    const result = await verifyWebhookSignature({
      secret: SECRET,
      payload: PAYLOAD,
      signature: null,
    });
    expect(isErr(result)).toBe(true);
    if (!isErr(result)) return;
    expect(result.error.kind).toBe("missing-signature");
  });

  it("returns missing-signature on an empty header", async () => {
    const result = await verifyWebhookSignature({
      secret: SECRET,
      payload: PAYLOAD,
      signature: "",
    });
    expect(isErr(result)).toBe(true);
    if (!isErr(result)) return;
    expect(result.error.kind).toBe("missing-signature");
  });
});
