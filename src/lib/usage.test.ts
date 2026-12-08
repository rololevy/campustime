import { describe, expect, it } from "vitest";

import { FREE_PLAN, formatBytes, supabaseProjectRef, usageLevel, usagePercent } from "./usage";

describe("cupos", () => {
  it("avisa al llegar al disparador del plan y marca el límite", () => {
    expect(usageLevel(100 * 1024 * 1024, FREE_PLAN.database)).toBe("ok");
    expect(usageLevel(400 * 1024 * 1024, FREE_PLAN.database)).toBe("warn");
    expect(usageLevel(500 * 1024 * 1024, FREE_PLAN.database)).toBe("over");
  });

  it("tamaños y porcentajes legibles", () => {
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(12.34 * 1024 * 1024)).toBe("12,3 MB");
    expect(formatBytes(1.5 * 1024 * 1024 * 1024)).toBe("1,5 GB");
    expect(usagePercent(25, 500)).toBe(5);
    expect(usagePercent(900, 500)).toBe(100);
  });

  it("saca la referencia del proyecto de la URL", () => {
    expect(supabaseProjectRef("https://kmyujtlgvpnwiroudfut.supabase.co")).toBe("kmyujtlgvpnwiroudfut");
    expect(supabaseProjectRef("http://127.0.0.1:54321")).toBeNull();
  });
});
