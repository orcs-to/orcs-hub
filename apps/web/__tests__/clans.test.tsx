import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ClansPage from "../app/clans/page";

describe("Clans view", () => {
  it("renders clans with their members and chain of command", async () => {
    const ui = await ClansPage();
    render(ui);

    expect(screen.getByText("Engineering")).toBeInTheDocument();
    expect(screen.getByText("Research")).toBeInTheDocument();
    expect(screen.getByText("claude-eng")).toBeInTheDocument();
    expect(screen.getByText("codex-qa")).toBeInTheDocument();
    expect(screen.getByText(/hierarchical/i)).toBeInTheDocument();
  });
});
