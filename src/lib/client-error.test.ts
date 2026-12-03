import { describe, expect, it } from "vitest";
import {
  clientErrorSchema,
  createRateLimiter,
  createReportGate,
  isClientSideError,
  routeFromPath,
} from "./client-error";

describe("routeFromPath", () => {
  it("drops query and hash and hides ids and numbers", () => {
    expect(routeFromPath("/sales/0b8f3a52-1c2d-4e5f-8a9b-0c1d2e3f4a5b?print=1#top")).toBe("/sales/[id]");
    expect(routeFromPath("/customers/0911223344/statement")).toBe("/customers/[n]/statement");
    expect(routeFromPath("/stock/orders/new")).toBe("/stock/orders/new");
    expect(routeFromPath("/")).toBe("/");
  });
});

describe("isClientSideError", () => {
  it("skips server errors that carry a digest and anything that is not an Error", () => {
    expect(isClientSideError(new TypeError("x is undefined"))).toBe(true);
    expect(isClientSideError(Object.assign(new Error("boom"), { digest: "123" }))).toBe(false);
    expect(isClientSideError("boom")).toBe(false);
    expect(isClientSideError(null)).toBe(false);
  });
});

describe("createReportGate", () => {
  it("sends each error once and stops after the limit", () => {
    const gate = createReportGate(2);
    expect(gate("a")).toBe(true);
    expect(gate("a")).toBe(false);
    expect(gate("b")).toBe(true);
    expect(gate("c")).toBe(false);
  });
});

describe("createRateLimiter", () => {
  it("allows max reports per window per user, then frees up after the window", () => {
    const allow = createRateLimiter(2, 1000);
    expect(allow("u1", 0)).toBe(true);
    expect(allow("u1", 10)).toBe(true);
    expect(allow("u1", 20)).toBe(false);
    expect(allow("u2", 20)).toBe(true);
    expect(allow("u1", 1500)).toBe(true);
  });
});

describe("clientErrorSchema", () => {
  it("needs an app path and refuses oversized fields", () => {
    expect(clientErrorSchema.safeParse({ name: "TypeError", message: "x", path: "/sell" }).success).toBe(true);
    expect(clientErrorSchema.safeParse({ message: "x", path: "https://evil.example/" }).success).toBe(false);
    expect(clientErrorSchema.safeParse({ message: "x".repeat(2001), path: "/" }).success).toBe(false);
  });
});
