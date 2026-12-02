import { describe, expect, it } from "vitest";

import { scrubEvent, scrubText, scrubUrl } from "./scrub";

describe("scrub", () => {
  it("borra emails de cualquier texto", () => {
    expect(scrubText("No se pudo mandar a ana.perez@frgp.utn.edu.ar (y a BETO@Gmail.com)")).toBe("No se pudo mandar a [email] (y a [email])");
  });

  it("filtra códigos y tokens de las URLs, pero no el resto", () => {
    expect(scrubUrl("https://campustime.com.ar/auth/callback?code=abc123&next=/inicio")).toBe(
      "https://campustime.com.ar/auth/callback?code=[filtrado]&next=/inicio",
    );
    expect(scrubUrl("https://x.supabase.co/auth/v1/verify?token_hash=zzz&type=email")).toBe(
      "https://x.supabase.co/auth/v1/verify?token_hash=[filtrado]&type=[filtrado]",
    );
    expect(scrubUrl("/sesiones?pedida=1")).toBe("/sesiones?pedida=1");
  });

  it("deja de la persona solo el id y limpia el request", () => {
    const event = scrubEvent({
      message: "Falló el aviso a ana@uba.ar",
      user: { id: "u-1", email: "ana@uba.ar", ip_address: "1.2.3.4", username: "Ana" },
      request: {
        url: "https://campustime.com.ar/auth/callback?code=secreto",
        query_string: "code=secreto",
        cookies: { "sb-access-token": "x" },
        data: { email: "ana@uba.ar" },
        headers: { Cookie: "sb=1", Authorization: "Bearer x", "User-Agent": "Firefox", "x-forwarded-for": "1.2.3.4" },
      },
      exception: { values: [{ value: "duplicate key: ana@uba.ar" }] },
      breadcrumbs: [{ message: "fetch ana@uba.ar", data: { url: "/api?access_token=abc" } }],
    });
    expect(event).toEqual({
      message: "Falló el aviso a [email]",
      user: { id: "u-1" },
      request: {
        url: "https://campustime.com.ar/auth/callback?code=[filtrado]",
        query_string: "[filtrado]",
        headers: { "User-Agent": "Firefox" },
      },
      exception: { values: [{ value: "duplicate key: [email]" }] },
      breadcrumbs: [{ message: "fetch [email]", data: { url: "/api?access_token=[filtrado]" } }],
    });
  });

  it("sin datos de la persona, no inventa un usuario", () => {
    expect(scrubEvent({ user: { email: "x@y.com" } }).user).toBeUndefined();
  });
});
