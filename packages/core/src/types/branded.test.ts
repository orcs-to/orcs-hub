import { describe, expectTypeOf, it } from "vitest";
import { type MissionId, type OrcId, type UserId, missionId, orcId, userId } from "./branded.js";

describe("branded IDs", () => {
  it("constructs distinct types from strings", () => {
    const m = missionId("msn_1");
    const o = orcId("orc_1");
    const u = userId("usr_1");
    expectTypeOf(m).toEqualTypeOf<MissionId>();
    expectTypeOf(o).toEqualTypeOf<OrcId>();
    expectTypeOf(u).toEqualTypeOf<UserId>();
  });

  it("values remain plain strings at runtime", () => {
    const m = missionId("msn_1");
    expectTypeOf(m).toMatchTypeOf<string>();
  });

  it("rejects cross-type assignment at compile time", () => {
    const m = missionId("msn_1");
    const o = orcId("orc_1");

    // @ts-expect-error MissionId is not assignable to OrcId
    const wrong1: OrcId = m;
    // @ts-expect-error OrcId is not assignable to MissionId
    const wrong2: MissionId = o;
    // @ts-expect-error raw string is not assignable to MissionId without constructor
    const wrong3: MissionId = "msn_1";

    void wrong1;
    void wrong2;
    void wrong3;
  });
});
