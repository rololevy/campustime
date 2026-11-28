import { siteConfig } from "@/config/site";

import type { Email } from "./send";

/** Código para verificar un email institucional. `code` son siempre 6 dígitos. */
export function affiliationCodeEmail(to: string, code: string): Email {
  if (!/^\d{6}$/.test(code)) throw new Error("Código inválido");
  return {
    to,
    subject: `Tu código para acreditarte en ${siteConfig.name}`,
    text: [
      `Usá este código para confirmar tu email institucional en ${siteConfig.name}: ${code}`,
      "",
      "Vence en 10 minutos. Si no lo pediste, ignorá este mail.",
    ].join("\n"),
    html: `<h2>Confirmá tu email institucional</h2>
<p>Usá este código en ${siteConfig.name}:</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p>
<p>Vence en 10 minutos. Si no lo pediste, ignorá este mail.</p>`,
  };
}
