import { describe, expect, it } from "vitest";

import { visibleNavigation } from "@/app/navigation";
import { safeRedirect } from "@/app/safe-redirect";

describe("safeRedirect", () => {
  it("keeps same-app relative paths", () => {
    expect(safeRedirect("/sample/products?page=2")).toBe("/sample/products?page=2");
  });

  it.each([
    undefined,
    "",
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
  ])("falls back to / for %s", (value) => {
    expect(safeRedirect(value)).toBe("/");
  });
});

describe("visibleNavigation", () => {
  it("only lists entries the user is permitted to see", () => {
    const allowed = new Set(["sample:read"]);
    const entries = visibleNavigation((code) => allowed.has(code)).map((e) => e.to);
    expect(entries).toEqual(["/", "/sample/products"]);
  });
});
