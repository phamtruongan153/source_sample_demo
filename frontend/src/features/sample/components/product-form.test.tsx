import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ApiError } from "@/api";
import { ProductForm } from "@/features/sample/components/product-form";

function setup(onSubmit = vi.fn().mockResolvedValue(undefined)) {
  render(<ProductForm submitLabel="Tạo mới" onSubmit={onSubmit} onCancel={vi.fn()} />);
  return { onSubmit, user: userEvent.setup() };
}

describe("ProductForm", () => {
  it("validates required fields and price format before submitting", async () => {
    const { onSubmit, user } = setup();
    await user.type(screen.getByLabelText(/Giá/), "-5");
    await user.click(screen.getByRole("button", { name: "Tạo mới" }));
    expect(await screen.findByText("SKU tối thiểu 2 ký tự")).toBeInTheDocument();
    expect(screen.getByText("Vui lòng nhập tên")).toBeInTheDocument();
    expect(screen.getByText(/Giá phải là số không âm/)).toBeInTheDocument();
    expect(screen.getByLabelText(/SKU/)).toHaveAttribute("aria-invalid", "true");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits valid values", async () => {
    const { onSubmit, user } = setup();
    await user.type(screen.getByLabelText(/SKU/), "AB-1");
    await user.type(screen.getByLabelText(/Tên sản phẩm/), "Keyboard");
    await user.type(screen.getByLabelText(/Giá/), "10.50");
    await user.click(screen.getByRole("button", { name: "Tạo mới" }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ sku: "AB-1", name: "Keyboard", price: "10.50", status: "active" }),
    );
  });

  it("maps server field errors onto inputs", async () => {
    const conflict = new ApiError(409, "SKU_TAKEN", "Mã SKU đã tồn tại", [
      { field: "sku", code: "SKU_TAKEN" },
    ]);
    const { user } = setup(vi.fn().mockRejectedValue(conflict));
    await user.type(screen.getByLabelText(/SKU/), "AB-1");
    await user.type(screen.getByLabelText(/Tên sản phẩm/), "Keyboard");
    await user.type(screen.getByLabelText(/Giá/), "1");
    await user.click(screen.getByRole("button", { name: "Tạo mới" }));
    expect(await screen.findByText("Mã SKU đã tồn tại")).toBeInTheDocument();
    expect(screen.getByLabelText(/SKU/)).toHaveAttribute("aria-invalid", "true");
  });

  it("shows a form-level message for non-field errors", async () => {
    const { user } = setup(vi.fn().mockRejectedValue(new ApiError(403, "FORBIDDEN", "x")));
    await user.type(screen.getByLabelText(/SKU/), "AB-1");
    await user.type(screen.getByLabelText(/Tên sản phẩm/), "Keyboard");
    await user.type(screen.getByLabelText(/Giá/), "1");
    await user.click(screen.getByRole("button", { name: "Tạo mới" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Bạn không có quyền");
  });
});
