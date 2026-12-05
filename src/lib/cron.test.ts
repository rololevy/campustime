import { describe, expect, it } from "vitest";

import { isCronAuthorized } from "./cron";

describe("isCronAuthorized", () => {
  it("solo con el header exacto de Vercel", () => {
    expect(isCronAuthorized("Bearer s3cr3t", "s3cr3t")).toBe(true);
    expect(isCronAuthorized("Bearer otro", "s3cr3t")).toBe(false);
    expect(isCronAuthorized("s3cr3t", "s3cr3t")).toBe(false);
    expect(isCronAuthorized(null, "s3cr3t")).toBe(false);
  });

  it("sin secreto configurado no pasa nadie", () => {
    expect(isCronAuthorized("Bearer ", null)).toBe(false);
    expect(isCronAuthorized("Bearer null", null)).toBe(false);
  });
});
