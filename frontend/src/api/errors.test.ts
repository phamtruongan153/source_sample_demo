import { describe, expect, it } from "vitest";

import { ApiError, isApiError } from "@/api/errors";

describe("ApiError", () => {
  it("parses the backend error contract", () => {
    const error = ApiError.fromResponse(409, {
      error: {
        code: "SKU_TAKEN",
        message: "Mã SKU đã tồn tại",
        details: [{ field: "sku", code: "SKU_TAKEN" }],
        request_id: "req-1",
      },
    });
    expect(error).toMatchObject({ status: 409, code: "SKU_TAKEN", requestId: "req-1" });
    expect(error.fieldErrors).toEqual({ sku: "Mã SKU đã tồn tại" });
    expect(isApiError(error, 409)).toBe(true);
    expect(isApiError(error, 404)).toBe(false);
  });

  it("falls back safely for unknown bodies", () => {
    expect(ApiError.fromResponse(502, "<html>").code).toBe("INTERNAL_ERROR");
    expect(ApiError.fromResponse(418, null).code).toBe("UNKNOWN");
  });

  it("localises known codes and keeps the server message otherwise", () => {
    expect(new ApiError(401, "INVALID_CREDENTIALS", "x").userMessage).toBe(
      "Email hoặc mật khẩu không đúng.",
    );
    expect(new ApiError(409, "ROLE_IN_USE", "Vai trò đang được gán").userMessage).toBe(
      "Vai trò đang được gán",
    );
  });
});
