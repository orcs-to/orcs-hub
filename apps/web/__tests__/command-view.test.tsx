import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import CommandPage from "../app/page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

describe("Command view", () => {
  it("renders the textarea heading and dispatches counters", async () => {
    const ui = await CommandPage();
    render(ui);
    expect(screen.getByText(/what do you want done/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/describe the mission/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /dispatch/i })).toBeInTheDocument();
    // Counters reflect at-least-one mission in fixtures (one running, one
    // checkpointed, one succeeded, one failed).
    expect(screen.getByText(/Active/)).toBeInTheDocument();
    expect(screen.getByText(/Needs approval/)).toBeInTheDocument();
  });
});
