/**
 * GitHub adapter — domain-shaped types.
 *
 * The full GitHub `issues` event payload has several hundred fields. We
 * keep a minimal explicit shape here covering only what the adapter
 * consumes, so a contract drift on GitHub's side surfaces as a TypeScript
 * compile error rather than a silent miss.
 */

/**
 * The GitHub-side identity of an issue/PR pairing tied to a Mission.
 * Persisted in `mission_github_links`.
 */
export type GitHubRef = {
  readonly owner: string;
  readonly repo: string;
  readonly issueNumber: number;
  readonly prNumber?: number;
};

/**
 * The default label that triggers mission dispatch. Configurable per
 * deployment via `GITHUB_DISPATCH_LABEL`.
 */
export const DEFAULT_DISPATCH_LABEL = "orcs:dispatch";

/**
 * Subset of the GitHub `issues` webhook payload that the adapter cares
 * about. Sourced from
 * https://docs.github.com/en/webhooks/webhook-events-and-payloads#issues
 *
 * `action` is narrowed to the values the adapter handles. Other actions
 * (`closed`, `edited`, `assigned`, ...) are ignored at the route layer
 * before reaching the mapper.
 */
export type GitHubIssueEvent = {
  readonly action: "opened" | "labeled";
  readonly issue: {
    readonly number: number;
    readonly title: string;
    readonly body: string | null;
    readonly labels: ReadonlyArray<{ readonly name: string }>;
    readonly user: { readonly login: string } | null;
  };
  readonly repository: {
    readonly owner: { readonly login: string };
    readonly name: string;
    readonly full_name: string;
  };
};

/**
 * Failures that can be returned from `mapIssueToMission`. `unsupported-event`
 * is currently impossible at the function boundary (the route filters first)
 * but kept in the union so the type narrows safely if the route ever loosens.
 */
export type MapMissionFailure =
  | { readonly kind: "missing-dispatch-label"; readonly label: string }
  | { readonly kind: "unsupported-event"; readonly action: string };

/**
 * Failures that can be returned from outbound helpers (`commentOnIssue`,
 * `openPullRequest`, `setIssueLabel`). Network/HTTP errors from Octokit are
 * surfaced as `request-failed` with the underlying status code (when
 * available) so callers can branch on rate-limit vs auth failures without
 * inspecting the raw exception.
 */
export type GitHubAdapterFailure =
  | { readonly kind: "request-failed"; readonly status?: number; readonly message: string }
  | { readonly kind: "aborted" };

/**
 * Failure shapes for `verifyWebhookSignature`. Verbose enough that the
 * webhook route can log a precise diagnostic without exposing
 * implementation detail to the GitHub-side requester.
 */
export type VerifySignatureFailure =
  | { readonly kind: "missing-signature" }
  | { readonly kind: "invalid-signature" };
