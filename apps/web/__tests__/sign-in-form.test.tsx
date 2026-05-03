import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SignInForm } from "../components/sign-in-form";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
}));

const API_BASE = "http://api.test.local";

const fillAndSubmit = async (
  email = "operator@orcs.local",
  password = "hunter2hunter2",
): Promise<void> => {
  fireEvent.change(screen.getByLabelText(/email/i), { target: { value: email } });
  fireEvent.change(screen.getByLabelText(/password/i), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: /sign in/i }));
  // Yield to the form's async submit handler.
  await waitFor(() => undefined);
};

describe("SignInForm", () => {
  it("posts to /api/auth/sign-in/email with credentials and routes to / on success", async () => {
    push.mockReset();
    refresh.mockReset();
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ token: "tok-1" })));
    render(<SignInForm next={null} fetchImpl={fetchImpl} apiBaseUrl={API_BASE} />);
    await fillAndSubmit();

    await waitFor(() => expect(fetchImpl).toHaveBeenCalled());
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${API_BASE}/api/auth/sign-in/email`);
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    expect(init.headers).toMatchObject({ "content-type": "application/json" });
    expect(JSON.parse(String(init.body))).toEqual({
      email: "operator@orcs.local",
      password: "hunter2hunter2",
    });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
  });

  it("routes to the `next` query target after a successful sign-in", async () => {
    push.mockReset();
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ token: "tok-1" })));
    render(<SignInForm next="/missions/abc" fetchImpl={fetchImpl} apiBaseUrl={API_BASE} />);
    await fillAndSubmit();

    await waitFor(() => expect(push).toHaveBeenCalledWith("/missions/abc"));
  });

  it("renders an error and does not redirect when the api returns 401", async () => {
    push.mockReset();
    const fetchImpl = vi.fn(async () => new Response("invalid credentials", { status: 401 }));
    render(<SignInForm next={null} fetchImpl={fetchImpl} apiBaseUrl={API_BASE} />);
    await fillAndSubmit();

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(push).not.toHaveBeenCalled();
  });
});
