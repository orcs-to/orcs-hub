import type { ClanId, OrcId, OrgId, UserId } from "../types/branded.js";

/**
 * How a clan routes a mission to its members.
 *
 * - `hierarchical`: a designated leader assigns to subordinates.
 * - `mesh`: any qualified member may pick up the mission.
 * - `pipeline`: members run in declared order (e.g. drafter → reviewer).
 */
export type ChainOfCommand =
  | { readonly kind: "hierarchical"; readonly leader: OrcId }
  | { readonly kind: "mesh" }
  | { readonly kind: "pipeline"; readonly order: readonly OrcId[] };

/**
 * What happens when a member fails or rejects. `escalate-to-user` pages
 * the named human; `escalate-to-leader` defers to the chain leader;
 * `fail-fast` stops the mission immediately.
 */
export type EscalationPolicy =
  | { readonly kind: "fail-fast" }
  | { readonly kind: "escalate-to-leader" }
  | { readonly kind: "escalate-to-user"; readonly userId: UserId };

/**
 * A team of orcs. Clans give policy and routing a place to live above the
 * individual worker level — useful for "the engineering clan" or "the
 * support clan" without forcing a full org chart in v0.
 */
export type Clan = {
  readonly id: ClanId;
  readonly orgId: OrgId;
  readonly name: string;
  readonly purpose: string;
  readonly members: readonly OrcId[];
  readonly chainOfCommand: ChainOfCommand;
  readonly escalationPolicy: EscalationPolicy;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};
