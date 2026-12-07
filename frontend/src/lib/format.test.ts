import { describe, expect, it } from "vitest";

import { formatDateTime, formatMoney } from "@/lib/format";

describe("formatMoney", () => {
  it("formats decimal strings without float rounding", () => {
    expect(formatMoney("1234567.5", "en-US")).toBe("1,234,567.50");
    expect(formatMoney("99999999999.99", "en-US")).toBe("99,999,999,999.99");
    expect(formatMoney("0", "en-US")).toBe("0");
  });
});

describe("formatDateTime", () => {
  it("renders in the requested timezone", () => {
    const value = formatDateTime("2026-01-01T00:00:00Z", "Asia/Ho_Chi_Minh", "en-GB");
    expect(value).toContain("07:00");
  });

  it("shows a dash for missing values", () => {
    expect(formatDateTime(null, "UTC")).toBe("—");
  });
});
