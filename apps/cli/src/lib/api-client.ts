import { type Result, err, ok } from "./result.js";

/**
 * Minimal typed fetch wrapper for the orcs API endpoints the CLI needs
 * to dispatch the post-summon demo mission. Intentionally not a full
 * SDK — we hit five endpoints and stay self-contained so the CLI does
 * not pull `@orcs-to/web`'s client tree.
 */

export type ApiClientInput = {
  readonly baseUrl: string;
  /**
   * Test seam — defaults to global `fetch`.
   */
  readonly fetchImpl?: typeof fetch;
};

export type SignInInput = {
  readonly email: string;
  readonly password: string;
};

export type CreateMissionInput = {
  readonly title: string;
  readonly objective: string;
  readonly context: string;
  readonly constraints: readonly string[];
  readonly definitionOfDone: readonly string[];
  readonly riskLevel: "low" | "medium" | "high" | "critical";
  readonly budget: {
    readonly maxSpendUsd: number;
    readonly maxSandboxSeconds: number;
    readonly maxToolCalls: number;
    readonly maxWallClockSeconds: number;
  };
  readonly approvalPolicy:
    | { readonly kind: "auto" }
    | { readonly kind: "manual"; readonly reviewer: string }
    | { readonly kind: "policy"; readonly policyId: string };
};

export type MissionResponse = {
  readonly id: string;
  readonly status:
    | "draft"
    | "ready"
    | "running"
    | "checkpointed"
    | "succeeded"
    | "failed"
    | "cancelled";
  readonly title: string;
};

export type StartMissionResponse = {
  readonly missionRunId: string;
  readonly status: string;
};

export type ReceiptResponse = {
  readonly id: string;
  readonly missionId: string;
  readonly missionRunId: string;
  readonly plan: readonly string[];
  readonly finalAnswer: string;
  readonly costs: {
    readonly tokensIn: number;
    readonly tokensOut: number;
    readonly toolCalls: number;
    readonly sandboxSeconds: number;
    readonly storageBytes: number;
    readonly totalUsd: number;
  };
  readonly risks: readonly string[];
};

export type ApiError =
  | { readonly kind: "http-error"; readonly status: number; readonly body: string }
  | { readonly kind: "network-error"; readonly message: string }
  | { readonly kind: "parse-error"; readonly message: string }
  | { readonly kind: "missing-cookie" };

export type ApiClient = {
  readonly signIn: (input: SignInInput) => Promise<Result<{ readonly cookie: string }, ApiError>>;
  readonly createMission: (input: CreateMissionInput) => Promise<Result<MissionResponse, ApiError>>;
  readonly startMission: (id: string) => Promise<Result<StartMissionResponse, ApiError>>;
  readonly getMission: (id: string) => Promise<Result<MissionResponse, ApiError>>;
  readonly getReceipt: (id: string) => Promise<Result<ReceiptResponse, ApiError>>;
};

const stripTrailingSlash = (s: string): string => s.replace(/\/+$/, "");

/**
 * Extract the `name=value` portion of a Set-Cookie header — Better Auth
 * surfaces the session cookie this way and the CLI replays it on every
 * subsequent call as a `Cookie:` header. We do not parse attributes
 * (Path/Expires/HttpOnly) because the CLI is one-shot per invocation.
 */
const cookieFromSetCookie = (setCookie: string | null): string | null => {
  if (!setCookie) return null;
  const segment = setCookie.split(";")[0];
  if (!segment) return null;
  const trimmed = segment.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const causeMessage = (cause: unknown): string =>
  cause instanceof Error ? cause.message : String(cause);

/**
 * Build a per-invocation API client. `signIn` populates an internal
 * cookie slot; subsequent calls fail with `missing-cookie` if the
 * caller forgets to authenticate first.
 */
export const createApiClient = (input: ApiClientInput): ApiClient => {
  const fetchImpl = input.fetchImpl ?? fetch;
  const baseUrl = stripTrailingSlash(input.baseUrl);
  let sessionCookie: string | null = null;

  const authedFetch = async (
    path: string,
    init: RequestInit = {},
  ): Promise<Result<Response, ApiError>> => {
    if (!sessionCookie) {
      return err({ kind: "missing-cookie" });
    }
    try {
      const headers = new Headers(init.headers ?? {});
      headers.set("cookie", sessionCookie);
      if (init.body !== undefined && !headers.has("content-type")) {
        headers.set("content-type", "application/json");
      }
      const response = await fetchImpl(`${baseUrl}${path}`, { ...init, headers });
      return ok(response);
    } catch (cause) {
      return err({ kind: "network-error", message: causeMessage(cause) });
    }
  };

  const parseJson = async <T>(response: Response): Promise<Result<T, ApiError>> => {
    const text = await response.text();
    if (!response.ok) {
      return err({ kind: "http-error", status: response.status, body: text });
    }
    try {
      return ok(JSON.parse(text) as T);
    } catch (cause) {
      return err({ kind: "parse-error", message: causeMessage(cause) });
    }
  };

  return {
    signIn: async (signInInput) => {
      let response: Response;
      try {
        response = await fetchImpl(`${baseUrl}/api/auth/sign-in/email`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            email: signInInput.email,
            password: signInInput.password,
          }),
        });
      } catch (cause) {
        return err({ kind: "network-error", message: causeMessage(cause) });
      }
      if (!response.ok) {
        const body = await response.text();
        return err({ kind: "http-error", status: response.status, body });
      }
      const cookie = cookieFromSetCookie(response.headers.get("set-cookie"));
      if (!cookie) {
        return err({ kind: "missing-cookie" });
      }
      sessionCookie = cookie;
      return ok({ cookie });
    },

    createMission: async (missionInput) => {
      const result = await authedFetch("/missions", {
        method: "POST",
        body: JSON.stringify(missionInput),
      });
      if (!result.ok) return result;
      return parseJson<MissionResponse>(result.value);
    },

    startMission: async (id) => {
      const result = await authedFetch(`/missions/${encodeURIComponent(id)}/start`, {
        method: "POST",
      });
      if (!result.ok) return result;
      return parseJson<StartMissionResponse>(result.value);
    },

    getMission: async (id) => {
      const result = await authedFetch(`/missions/${encodeURIComponent(id)}`, { method: "GET" });
      if (!result.ok) return result;
      return parseJson<MissionResponse>(result.value);
    },

    getReceipt: async (id) => {
      const result = await authedFetch(`/missions/${encodeURIComponent(id)}/receipt`, {
        method: "GET",
      });
      if (!result.ok) return result;
      return parseJson<ReceiptResponse>(result.value);
    },
  };
};
