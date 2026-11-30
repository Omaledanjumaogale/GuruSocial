// Regenerates every installed-app icon and the social preview from the brand
// source SVGs. Run with `npm run brand:assets` after editing the mark.
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const markSvg = await readFile('design-assets/brand/gurusocial-mark.svg');
const maskableSvg = await readFile('design-assets/brand/gurusocial-maskable.svg');

const render = (svg, size) =>
  sharp(svg, { density: 512 })
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toBuffer();

await writeFile('static/icons/icon-192.png', await render(markSvg, 192));
await writeFile('static/icons/icon-512.png', await render(markSvg, 512));
await writeFile('static/icons/icon-maskable-512.png', await render(maskableSvg, 512));
await writeFile('static/icons/apple-touch-icon.png', await render(maskableSvg, 180));

const mark64 = markSvg.toString('base64');
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="edge" x1="0" y1="0" x2="1200" y2="0" gradientUnits="userSpaceOnUse">
      <stop stop-color="#8B5CF6"/><stop offset="0.5" stop-color="#3B82F6"/><stop offset="1" stop-color="#06B6D4"/>
    </linearGradient>
    <radialGradient id="violet" cx="0.15" cy="0.1" r="0.75">
      <stop stop-color="#7C3AED" stop-opacity="0.38"/><stop offset="1" stop-color="#7C3AED" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="cyan" cx="0.9" cy="0.95" r="0.8">
      <stop stop-color="#06B6D4" stop-opacity="0.26"/><stop offset="1" stop-color="#06B6D4" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="#05060B"/>
  <rect width="1200" height="630" fill="url(#violet)"/>
  <rect width="1200" height="630" fill="url(#cyan)"/>
  <image x="88" y="84" width="130" height="130" href="data:image/svg+xml;base64,${mark64}"/>
  <text x="248" y="158" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="64" font-weight="700" letter-spacing="-1.5" fill="#FFFFFF">GuruSocial</text>
  <text x="250" y="204" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="25" fill="#A5B4FC">Social Command Center</text>
  <text x="88" y="330" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="43" font-weight="600" fill="#E5E7EB">Publish, engage and measure across 15 platforms.</text>
  <text x="88" y="390" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="28" fill="#94A3B8">AI composer · unified inbox · analytics · CRM · automations · API + MCP</text>
  <rect x="88" y="466" width="1024" height="1" fill="#1F2937"/>
  <text x="88" y="526" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="23" fill="#64748B">gurusocial.ewinproject.org</text>
  <text x="1112" y="526" text-anchor="end" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="23" fill="#64748B">E-WIN Project Ecosystem</text>
  <rect width="1200" height="6" fill="url(#edge)"/>
</svg>`;
await sharp(Buffer.from(og)).png({ compressionLevel: 9 }).toFile('static/og-image.png');

console.log('[brand] wrote 4 icons + og-image.png');
