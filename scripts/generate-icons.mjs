// Genera los íconos PNG de la app instalable (PWA) a partir del logo.
// Uso: node scripts/generate-icons.mjs  (los PNG se commitean; se regeneran solo si cambia el logo)
import { mkdirSync } from "node:fs";

import sharp from "sharp";

const PRIMARY = "#4338ca";
const ACCENT = "#f59e0b";

// El reloj de arena del logo, en una grilla de 32×32 (mismo dibujo que src/app/icon.svg).
const glyph = `
  <path d="M10.5 8h11M10.5 24h11M12 8c0 4.2 4 5.6 4 8s-4 3.8-4 8M20 8c0 4.2-4 5.6-4 8s4 3.8 4 8"
        fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M13.6 21.6h4.8L16 19.4z" fill="${ACCENT}"/>`;

/** Logo con esquinas redondeadas y fondo transparente (íconos "any"). */
const rounded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="7" fill="${PRIMARY}"/>${glyph}
</svg>`;

/**
 * Fondo a sangre y dibujo dentro de la zona segura (círculo del 80 %): Android
 * recorta los íconos "maskable" con la forma que quiera. iOS tampoco usa transparencia.
 */
const fullBleed = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" fill="${PRIMARY}"/>
  <g transform="translate(16 16) scale(0.72) translate(-16 -16)">${glyph}</g>
</svg>`;

const outputs = [
  { svg: rounded, size: 192, file: "public/icons/icon-192.png" },
  { svg: rounded, size: 512, file: "public/icons/icon-512.png" },
  { svg: fullBleed, size: 192, file: "public/icons/maskable-192.png" },
  { svg: fullBleed, size: 512, file: "public/icons/maskable-512.png" },
  { svg: fullBleed, size: 180, file: "src/app/apple-icon.png" },
];

mkdirSync("public/icons", { recursive: true });
for (const { svg, size, file } of outputs) {
  await sharp(Buffer.from(svg), { density: (size / 32) * 72 })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(file);
  console.log(`${file} (${size}×${size})`);
}
