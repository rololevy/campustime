import { describe, expect, it } from "vitest";

import { sameKey, urlBase64ToUint8Array } from "./push-client";

describe("urlBase64ToUint8Array", () => {
  it("convierte la clave pública VAPID (65 bytes, empieza con 0x04)", () => {
    const key = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";
    const bytes = urlBase64ToUint8Array(key);
    expect(bytes.byteLength).toBe(65);
    expect(bytes[0]).toBe(4);
    expect(Buffer.from(bytes).toString("base64url")).toBe(key);
  });

  it("sameKey compara bytes", () => {
    const a = urlBase64ToUint8Array("AQID");
    expect(sameKey(a.buffer, new Uint8Array([1, 2, 3]))).toBe(true);
    expect(sameKey(a.buffer, new Uint8Array([1, 2, 4]))).toBe(false);
    expect(sameKey(null, a)).toBe(false);
  });
});
