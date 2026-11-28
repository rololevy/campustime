import { describe, expect, it } from "vitest";

import { addSkillSchema, newSkillSchema, searchQuerySchema } from "./skills";

const id = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("addSkillSchema", () => {
  it("el nivel es opcional y un valor vacío cuenta como ausente", () => {
    expect(addSkillSchema.parse({ skillId: id, direction: "teach", level: "avanzado" }).level).toBe("avanzado");
    expect(addSkillSchema.parse({ skillId: id, direction: "learn", level: "" }).level).toBeUndefined();
  });

  it("rechaza ids, direcciones o niveles inválidos", () => {
    expect(addSkillSchema.safeParse({ skillId: "x", direction: "teach" }).success).toBe(false);
    expect(addSkillSchema.safeParse({ skillId: id, direction: "vender" }).success).toBe(false);
    expect(addSkillSchema.safeParse({ skillId: id, direction: "teach", level: "experto" }).success).toBe(false);
  });
});

describe("newSkillSchema y búsqueda", () => {
  it("valida el nombre y la categoría", () => {
    expect(newSkillSchema.parse({ name: "  Arduino ", categorySlug: "programacion" }).name).toBe("Arduino");
    expect(newSkillSchema.safeParse({ name: "A", categorySlug: "programacion" }).success).toBe(false);
    expect(newSkillSchema.safeParse({ name: "Arduino", categorySlug: "" }).success).toBe(false);
  });

  it("la búsqueda necesita al menos 2 caracteres", () => {
    expect(searchQuerySchema.safeParse(" a ").success).toBe(false);
    expect(searchQuerySchema.parse(" am1 ")).toBe("am1");
  });
});
