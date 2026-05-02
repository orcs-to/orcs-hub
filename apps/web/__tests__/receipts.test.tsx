import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ReceiptsPage from "../app/receipts/page";

describe("Receipts view", () => {
  it("lists receipts and renders the selected receipt body", async () => {
    const ui = await ReceiptsPage();
    render(ui);

    expect(screen.getByText("Summarize the React 19 release notes")).toBeInTheDocument();
    expect(screen.getByText(/final answer/i)).toBeInTheDocument();
    expect(screen.getByText(/React 19 lands stable use\(\)/)).toBeInTheDocument();

    // Search filter narrows the list.
    const search = screen.getByPlaceholderText(/search receipts/i);
    fireEvent.change(search, { target: { value: "react" } });
    expect(screen.getByText("Summarize the React 19 release notes")).toBeInTheDocument();
  });
});
