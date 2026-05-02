import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MissionsQueue } from "../components/missions-queue";
import { fixtureMissions } from "../lib/fixtures";

describe("Missions queue", () => {
  it("lists all fixture missions and filters by status", () => {
    render(<MissionsQueue missions={fixtureMissions} />);

    expect(screen.getByText("Fix the flaky checkout test")).toBeInTheDocument();
    expect(screen.getByText("Migrate billing module to v2 schema")).toBeInTheDocument();
    expect(screen.getByText("Auto-triage prod alerts in the last 24h")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /needs approval/i }));

    expect(screen.getByText("Migrate billing module to v2 schema")).toBeInTheDocument();
    expect(screen.queryByText("Fix the flaky checkout test")).not.toBeInTheDocument();
    expect(screen.queryByText("Auto-triage prod alerts in the last 24h")).not.toBeInTheDocument();
  });
});
