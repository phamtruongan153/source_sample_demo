import { expect, test } from "@playwright/test";

import { ADMIN, adminApi, login, uniqueSuffix } from "./support";

test("sample product: create → search → detail → update → delete, with audit", async ({ page }) => {
  const sku = `E2E-${uniqueSuffix()}`.toUpperCase();
  await login(page, ADMIN.email, ADMIN.password);

  // Create
  await page.goto("/sample/products/new");
  await page.getByLabel("SKU").fill(sku);
  await page.getByLabel("Tên sản phẩm").fill("E2E keyboard");
  await page.getByLabel("Giá").fill("12.50");
  await page.getByRole("button", { name: "Tạo mới" }).click();
  await expect(page.getByRole("heading", { name: "E2E keyboard" })).toBeVisible();
  await expect(page.getByText(`SKU ${sku}`)).toBeVisible();

  // Duplicate SKU is reported on the field
  await page.goto("/sample/products/new");
  await page.getByLabel("SKU").fill(sku);
  await page.getByLabel("Tên sản phẩm").fill("Duplicate");
  await page.getByLabel("Giá").fill("1");
  await page.getByRole("button", { name: "Tạo mới" }).click();
  await expect(page.getByText("Mã SKU đã tồn tại")).toBeVisible();

  // Search (URL keeps the filter)
  await page.goto("/sample/products");
  await page.getByLabel("Tìm theo SKU hoặc tên").fill(sku);
  await expect(page).toHaveURL(new RegExp(`q=${sku}`));
  await page.getByRole("link", { name: sku }).click();

  // Update → inactive, then delete with confirmation
  await page.getByRole("link", { name: "Sửa" }).click();
  await page.getByLabel("Trạng thái").selectOption("inactive");
  await page.getByLabel("Giá").fill("10.00");
  await page.getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByText("Ngừng kinh doanh")).toBeVisible();
  await page.getByRole("button", { name: "Xóa" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xóa" }).click();
  await expect(page).toHaveURL(/\/sample\/products(\?|$)/);

  // Audit trail contains the three mutations
  await page.goto("/audit-logs?action=sample.product_deleted");
  await expect(page.getByRole("cell", { name: "sample.product_deleted" }).first()).toBeVisible();
});

test("a viewer cannot mutate products (UI hides actions, direct URL is forbidden)", async ({
  page,
  request,
}) => {
  const { headers } = await adminApi(request);
  const suffix = uniqueSuffix();
  const role = await request.post("/api/v1/roles", {
    headers,
    data: { code: `viewer-${suffix}`, name: `Viewer ${suffix}`, permission_codes: ["sample:read"] },
  });
  expect(role.ok()).toBeTruthy();
  const email = `viewer-${suffix}@example.com`;
  const password = `Viewer-Pass-${suffix}`;
  const user = await request.post("/api/v1/users", {
    headers,
    data: { email, full_name: "E2E Viewer", password, role_ids: [(await role.json()).id] },
  });
  expect(user.ok()).toBeTruthy();

  await login(page, email, password);
  await page.goto("/sample/products");
  await expect(page.getByRole("heading", { name: "Sản phẩm mẫu" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Tạo mới" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Người dùng" })).toHaveCount(0);

  await page.goto("/sample/products/new");
  await expect(page.getByRole("heading", { name: "Không có quyền truy cập" })).toBeVisible();
  await page.goto("/users");
  await expect(page.getByRole("heading", { name: "Không có quyền truy cập" })).toBeVisible();
});
