import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { api, ApiError } from "@/api";
import { authKeys } from "@/features/auth/api/auth-api";
import { LoginForm } from "@/features/auth/components/login-form";
import { hasPermission } from "@/features/auth/hooks/use-session";

// Stub at the transport boundary so the real feature API code is exercised.
type PostResult = Awaited<ReturnType<typeof api.POST>>;

function renderForm(onSuccess = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <LoginForm onSuccess={onSuccess} />
    </QueryClientProvider>,
  );
  return { onSuccess, client, user: userEvent.setup() };
}

async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>, password: string) {
  await user.type(screen.getByLabelText(/Email/), "a@b.co");
  await user.type(screen.getByLabelText(/Mật khẩu/), password);
  await user.click(screen.getByRole("button", { name: "Đăng nhập" }));
}

describe("LoginForm", () => {
  afterEach(() => vi.restoreAllMocks());

  it("signs in and stores the identity in the session cache", async () => {
    const me = {
      id: "1",
      email: "a@b.co",
      full_name: "A",
      roles: [],
      permissions: ["sample:read"],
    };
    const post = vi
      .spyOn(api, "POST")
      .mockResolvedValue({ data: { user: me, csrf_token: "csrf" } } as unknown as PostResult);
    const { onSuccess, client, user } = renderForm();
    await fillAndSubmit(user, "secret-pass");
    expect(post).toHaveBeenCalledWith("/auth/login", {
      body: { email: "a@b.co", password: "secret-pass" },
    });
    expect(onSuccess).toHaveBeenCalledOnce();
    expect(client.getQueryData(authKeys.session)).toEqual(me);
  });

  it("shows a generic message on invalid credentials", async () => {
    vi.spyOn(api, "POST").mockImplementation(() =>
      Promise.reject(new ApiError(401, "INVALID_CREDENTIALS", "x")),
    );
    const { onSuccess, user } = renderForm();
    await fillAndSubmit(user, "wrong");
    expect(await screen.findByRole("alert")).toHaveTextContent("Email hoặc mật khẩu không đúng.");
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("validates input before calling the API", async () => {
    const post = vi.spyOn(api, "POST");
    const { user } = renderForm();
    await user.click(screen.getByRole("button", { name: "Đăng nhập" }));
    expect(await screen.findByText("Email không hợp lệ")).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });
});

describe("hasPermission", () => {
  it("is false for anonymous users and missing codes", () => {
    expect(hasPermission(null, "users:read")).toBe(false);
    const me = { id: "1", email: "e", full_name: "n", roles: [], permissions: ["users:read"] };
    expect(hasPermission(me, "users:read")).toBe(true);
    expect(hasPermission(me, "users:create")).toBe(false);
  });
});
