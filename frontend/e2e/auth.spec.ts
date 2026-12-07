import { expect, test } from "@playwright/test";

import { ADMIN, login } from "./support";

test.describe("authentication", () => {
  test("rejects wrong credentials with a generic message", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(ADMIN.email);
    await page.getByLabel("Mật khẩu").fill("definitely-wrong-password");
    await page.getByRole("button", { name: "Đăng nhập" }).click();
    await expect(page.getByRole("alert")).toHaveText("Email hoặc mật khẩu không đúng.");
  });

  test("redirects to the requested page after login and logs out @mobile", async ({ page }) => {
    await page.goto("/sample/products");
    await expect(page).toHaveURL(/\/login\?redirect=/);
    await page.getByLabel("Email").fill(ADMIN.email);
    await page.getByLabel("Mật khẩu").fill(ADMIN.password);
    await page.getByRole("button", { name: "Đăng nhập" }).click();
    await expect(page.getByRole("heading", { name: "Sản phẩm mẫu" })).toBeVisible();

    await page.getByRole("button", { name: /Đăng xuất/ }).click();
    await expect(page).toHaveURL(/\/login/);
    // The server-side session is revoked: protected pages redirect again.
    await page.goto("/users");
    await expect(page).toHaveURL(/\/login/);
  });

  test("an expired session sends the user back to login", async ({ page, context }) => {
    await login(page, ADMIN.email, ADMIN.password);
    await context.clearCookies(); // simulates server-side expiry/revocation
    await page.goto("/audit-logs");
    await expect(page).toHaveURL(/\/login\?redirect=/);
  });
});
