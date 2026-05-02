import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import MissionDetailPage from "../app/missions/[id]/page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  notFound: () => {
    throw new Error("notFound called");
  },
}));

describe("Mission detail view", () => {
  it("renders objective, assigned orc, timeline and approvals for a checkpointed mission", async () => {
    const ui = await MissionDetailPage({
      params: Promise.resolve({ id: "msn_checkpoint_002" }),
    });
    render(ui);

    expect(screen.getByText("Migrate billing module to v2 schema")).toBeInTheDocument();
    expect(screen.getByText(/about to run a destructive migration/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /approve/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /reject/i })).toBeInTheDocument();
    // Timeline entry — checkpoint requested
    expect(screen.getByText(/checkpoint requested/i)).toBeInTheDocument();
  });
});
