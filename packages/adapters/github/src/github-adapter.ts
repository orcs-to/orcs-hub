import { Octokit } from "@octokit/rest";
import type { OrgId, Result, UserId } from "@orcs-to/core";
import { err, ok } from "@orcs-to/core";
import type { MapIssueToMissionOutput } from "./map-issue-to-mission.js";
import { mapIssueToMission } from "./map-issue-to-mission.js";
import type {
  GitHubAdapterFailure,
  GitHubIssueEvent,
  GitHubRef,
  MapMissionFailure,
} from "./types.js";

/**
 * Minimal Octokit surface the adapter actually consumes. Allows callers
 * (and tests) to inject a stub without bringing the full Octokit API.
 */
export type OctokitLike = {
  readonly issues: {
    readonly createComment: (input: {
      readonly owner: string;
      readonly repo: string;
      readonly issue_number: number;
      readonly body: string;
      readonly request?: { readonly signal?: AbortSignal };
    }) => Promise<{ readonly status: number; readonly data: { readonly id: number } }>;
    readonly addLabels: (input: {
      readonly owner: string;
      readonly repo: string;
      readonly issue_number: number;
      readonly labels: readonly string[];
      readonly request?: { readonly signal?: AbortSignal };
    }) => Promise<{ readonly status: number }>;
    readonly removeLabel: (input: {
      readonly owner: string;
      readonly repo: string;
      readonly issue_number: number;
      readonly name: string;
      readonly request?: { readonly signal?: AbortSignal };
    }) => Promise<{ readonly status: number }>;
  };
  readonly pulls: {
    readonly create: (input: {
      readonly owner: string;
      readonly repo: string;
      readonly title: string;
      readonly head: string;
      readonly base: string;
      readonly body?: string;
      readonly request?: { readonly signal?: AbortSignal };
    }) => Promise<{ readonly status: number; readonly data: { readonly number: number } }>;
  };
};

export type GitHubAdapterDeps = {
  /**
   * Pre-authenticated Octokit instance (or test stub). Production callers
   * pass `new Octokit({ auth: process.env.GITHUB_APP_INSTALLATION_TOKEN })`;
   * tests pass an in-memory double.
   */
  readonly octokit: OctokitLike;
};

export type CommentInput = {
  readonly ref: GitHubRef;
  readonly body: string;
  readonly signal?: AbortSignal;
};

export type OpenPullRequestInput = {
  readonly ref: GitHubRef;
  readonly title: string;
  readonly head: string;
  readonly base: string;
  readonly body?: string;
  readonly signal?: AbortSignal;
};

export type SetIssueLabelInput = {
  readonly ref: GitHubRef;
  readonly add?: readonly string[];
  readonly remove?: readonly string[];
  readonly signal?: AbortSignal;
};

export type MapIssueInput = {
  readonly event: GitHubIssueEvent;
  readonly orgId: OrgId;
  readonly missionId: string;
  readonly systemUserId: UserId;
  readonly dispatchLabel?: string;
};

/**
 * High-level adapter for the GitHub edge of the v0.1 mission lifecycle.
 *
 * Inbound: `mapIssueToMission` is exposed as a class method (alongside
 * the standalone export) so the webhook route, the missions API, and any
 * future workflow that wants to "treat this issue as a Mission" share one
 * mapping function.
 *
 * Outbound: `commentOnIssue`, `openPullRequest`, `setIssueLabel` are thin
 * Octokit wrappers that surface failures as a `Result` instead of throwing.
 *
 * Octokit is injected via the constructor (not constructed inline) so
 * tests can swap in a deterministic double; production callers pass a
 * real `new Octokit(...)`.
 */
export class GitHubAdapter {
  readonly #octokit: OctokitLike;

  constructor(deps: GitHubAdapterDeps) {
    this.#octokit = deps.octokit;
  }

  /**
   * Pure deterministic mapping. Delegates to the standalone
   * `mapIssueToMission` so the function is independently testable without
   * an `Octokit` in scope.
   */
  mapIssueToMission(input: MapIssueInput): Result<MapIssueToMissionOutput, MapMissionFailure> {
    return mapIssueToMission(input);
  }

  async commentOnIssue(
    input: CommentInput,
  ): Promise<Result<{ readonly commentId: number }, GitHubAdapterFailure>> {
    if (input.signal?.aborted === true) {
      return err({ kind: "aborted" });
    }
    try {
      const res = await this.#octokit.issues.createComment({
        owner: input.ref.owner,
        repo: input.ref.repo,
        issue_number: input.ref.issueNumber,
        body: input.body,
        ...(input.signal ? { request: { signal: input.signal } } : {}),
      });
      return ok({ commentId: res.data.id });
    } catch (caught) {
      return err(asAdapterFailure(caught));
    }
  }

  async openPullRequest(
    input: OpenPullRequestInput,
  ): Promise<Result<{ readonly prNumber: number }, GitHubAdapterFailure>> {
    if (input.signal?.aborted === true) {
      return err({ kind: "aborted" });
    }
    try {
      const res = await this.#octokit.pulls.create({
        owner: input.ref.owner,
        repo: input.ref.repo,
        title: input.title,
        head: input.head,
        base: input.base,
        ...(input.body !== undefined ? { body: input.body } : {}),
        ...(input.signal ? { request: { signal: input.signal } } : {}),
      });
      return ok({ prNumber: res.data.number });
    } catch (caught) {
      return err(asAdapterFailure(caught));
    }
  }

  async setIssueLabel(input: SetIssueLabelInput): Promise<Result<true, GitHubAdapterFailure>> {
    if (input.signal?.aborted === true) {
      return err({ kind: "aborted" });
    }
    try {
      if (input.add && input.add.length > 0) {
        await this.#octokit.issues.addLabels({
          owner: input.ref.owner,
          repo: input.ref.repo,
          issue_number: input.ref.issueNumber,
          labels: input.add,
          ...(input.signal ? { request: { signal: input.signal } } : {}),
        });
      }
      if (input.remove) {
        for (const name of input.remove) {
          await this.#octokit.issues.removeLabel({
            owner: input.ref.owner,
            repo: input.ref.repo,
            issue_number: input.ref.issueNumber,
            name,
            ...(input.signal ? { request: { signal: input.signal } } : {}),
          });
        }
      }
      return ok(true);
    } catch (caught) {
      return err(asAdapterFailure(caught));
    }
  }
}

/**
 * Factory that constructs a real `GitHubAdapter` with a token-authenticated
 * `Octokit`. Provided so production callers do not import `Octokit`
 * directly and so the constructor stays test-friendly.
 */
export const createGitHubAdapter = (input: { readonly token: string }): GitHubAdapter => {
  const octokit = new Octokit({ auth: input.token });
  // Octokit's runtime methods match `OctokitLike`; the structural cast is
  // safe and confined to this constructor boundary.
  return new GitHubAdapter({ octokit: octokit as unknown as OctokitLike });
};

const asAdapterFailure = (caught: unknown): GitHubAdapterFailure => {
  if (caught instanceof Error && caught.name === "AbortError") {
    return { kind: "aborted" };
  }
  if (
    typeof caught === "object" &&
    caught !== null &&
    "status" in caught &&
    typeof (caught as { readonly status: unknown }).status === "number"
  ) {
    const status = (caught as { readonly status: number }).status;
    const message = caught instanceof Error ? caught.message : String(caught);
    return { kind: "request-failed", status, message };
  }
  return {
    kind: "request-failed",
    message: caught instanceof Error ? caught.message : String(caught),
  };
};
