import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? "admin@example.com",
  password: process.env.E2E_ADMIN_PASSWORD ?? "",
};

if (!ADMIN.password) {
  throw new Error("Set E2E_ADMIN_PASSWORD (the bootstrap admin password of the stack under test)");
}

export async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu").fill(password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByRole("heading", { name: /Xin chào/ })).toBeVisible();
}

/** Signed-in API helper (cookie + CSRF) used to arrange test data quickly. */
export async function adminApi(request: APIRequestContext) {
  const response = await request.post("/api/v1/auth/login", {
    data: { email: ADMIN.email, password: ADMIN.password },
  });
  expect(response.ok()).toBeTruthy();
  const { csrf_token } = (await response.json()) as { csrf_token: string };
  return { headers: { "X-CSRF-Token": csrf_token } };
}

export function uniqueSuffix() {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
}
