import { describe, expect, it } from "vitest";

import { affiliationCodeEmail } from "@/lib/email/templates";

import { affiliationCodeErrorMessage, domainRequestSchema, profileSchema, verificationMessage } from "./profile";

describe("profileSchema", () => {
  it("recorta el nombre y exige un rol válido", () => {
    expect(profileSchema.parse({ displayName: "  Ana  ", roleType: "estudiante" })).toEqual({
      displayName: "Ana",
      roleType: "estudiante",
    });
    expect(profileSchema.safeParse({ displayName: "A", roleType: "estudiante" }).success).toBe(false);
    expect(profileSchema.safeParse({ displayName: "Ana", roleType: "rector" }).success).toBe(false);
  });
});

describe("domainRequestSchema", () => {
  it("la sede es opcional", () => {
    expect(domainRequestSchema.parse({ universityName: "UNSJ", campusName: "  " })).toEqual({
      universityName: "UNSJ",
      campusName: undefined,
    });
  });
});

describe("mensajes de acreditación", () => {
  it("traduce los errores de la base", () => {
    expect(affiliationCodeErrorMessage("webmail_not_allowed")).toMatch(/personal/);
    expect(affiliationCodeErrorMessage("email_in_use")).toMatch(/otra cuenta/);
    expect(affiliationCodeErrorMessage("rate_limited")).toMatch(/muchos códigos/);
    expect(affiliationCodeErrorMessage("algo raro")).toMatch(/Probá de nuevo/);
    expect(verificationMessage("expired")).toMatch(/venció/);
  });

  it("el email del código solo acepta 6 dígitos", () => {
    expect(affiliationCodeEmail("a@frgp.utn.edu.ar", "012345").text).toContain("012345");
    expect(() => affiliationCodeEmail("a@frgp.utn.edu.ar", "<script>")).toThrow();
  });
});
