import { randomBytes } from "node:crypto";
import { type Result, err, ok } from "./result.js";

export type BootstrapUserInput = {
  readonly apiBaseUrl: string;
  readonly email: string;
  readonly name: string;
  /**
   * Test seam — defaults to global `fetch`.
   */
  readonly fetchImpl?: typeof fetch;
};

export type BootstrapUserOk = {
  readonly email: string;
  readonly password: string;
  readonly alreadyExisted: boolean;
};

export type BootstrapUserFailure =
  | { readonly kind: "signup-http-error"; readonly status: number; readonly body: string }
  | { readonly kind: "signup-network-error"; readonly message: string };

/**
 * Generate a 16-character URL-safe password. Random source is Node's
 * `crypto.randomBytes` so it is suitable for credential material.
 */
export const generatePassword = (length = 16): string => {
  const bytes = randomBytes(length);
  // Base64url-encode then trim to length so the password is printable
  // and shell-safe.
  return bytes
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")
    .slice(0, length);
};

/**
 * Sign up the default demo user via Better Auth. Idempotent against
 * "user already exists" responses — re-running `summon` is safe.
 */
export const bootstrapDefaultUser = async (
  input: BootstrapUserInput,
): Promise<Result<BootstrapUserOk, BootstrapUserFailure>> => {
  const fetchImpl = input.fetchImpl ?? fetch;
  const password = generatePassword();
  const url = `${input.apiBaseUrl.replace(/\/$/, "")}/api/auth/sign-up/email`;
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: input.email,
        password,
        name: input.name,
      }),
    });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    return err({ kind: "signup-network-error", message });
  }

  if (response.ok) {
    return ok({ email: input.email, password, alreadyExisted: false });
  }

  // Better Auth surfaces "user already exists" via several shapes
  // depending on version: HTTP 400 with `USER_ALREADY_EXISTS` in the
  // body, HTTP 409, or HTTP 422 with `already.*exist` in the body.
  // Treat all of them as success so re-runs of `summon` do not blow up.
  const body = await response.text();
  const isAlreadyExists =
    response.status === 409 ||
    response.status === 422 ||
    (response.status === 400 && /user.?already.?exists?|already.*exist/i.test(body)) ||
    /already.*exist|user.?already.?exists?/i.test(body);
  if (isAlreadyExists) {
    return ok({
      email: input.email,
      password: "<unchanged-from-previous-run>",
      alreadyExisted: true,
    });
  }

  return err({ kind: "signup-http-error", status: response.status, body });
};
