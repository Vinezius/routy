// Gera os ícones PNG do Routy sem dependências (rasterização por SDF + encoder PNG).
// Uso: npm run icons
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
mkdirSync(OUT, { recursive: true });

const C1 = [0x2a, 0xa8, 0x8f]; // topo-esquerda
const C2 = [0x17, 0x74, 0x63]; // base-direita

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const len = (x, y) => Math.hypot(x, y);

function roundedRectSD(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  return len(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
function segmentSD(px, py, ax, ay, bx, by, hw) {
  const pax = px - ax, pay = py - ay, bax = bx - ax, bay = by - ay;
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay));
  return len(pax - bax * h, pay - bay * h) - hw;
}
function ringSD(px, py, cx, cy, r, hw) {
  return Math.abs(len(px - cx, py - cy) - r) - hw;
}

/** Desenha o símbolo (anel + check) — coordenadas normalizadas 0..1 */
function glyphCoverage(x, y, N, scale) {
  const s = N * scale;
  const o = (N - s) / 2;
  const u = (v) => o + v * s;
  const ring = ringSD(x, y, u(0.5), u(0.5), 0.3 * s, 0.045 * s);
  const w = 0.05 * s;
  const a = segmentSD(x, y, u(0.37), u(0.51), u(0.46), u(0.6), w);
  const b = segmentSD(x, y, u(0.46), u(0.6), u(0.64), u(0.41), w);
  const sd = Math.min(ring, a, b);
  return clamp(0.5 - sd);
}

function render(N, { fullBleed = false, glyphScale = 1, mono = false } = {}) {
  const px = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = i + 0.5, y = j + 0.5;
      const k = (j * N + i) * 4;
      const fg = glyphCoverage(x, y, N, glyphScale);
      if (mono) {
        px[k] = px[k + 1] = px[k + 2] = 255;
        px[k + 3] = Math.round(fg * 255);
        continue;
      }
      const bgA = fullBleed ? 1 : clamp(0.5 - roundedRectSD(x, y, N / 2, N / 2, N / 2, N / 2, N * 0.23));
      const t = clamp((x + y) / (2 * N));
      const bg = C1.map((c, n) => c + (C2[n] - c) * t);
      const col = bg.map((c) => c + (255 - c) * fg);
      px[k] = Math.round(col[0]);
      px[k + 1] = Math.round(col[1]);
      px[k + 2] = Math.round(col[2]);
      px[k + 3] = Math.round(bgA * 255);
    }
  }
  return px;
}

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const t = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([lenBuf, t, data, crcBuf]);
}
function png(N, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(N, 0);
  ihdr.writeUInt32BE(N, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((N * 4 + 1) * N);
  for (let y = 0; y < N; y++) {
    raw[y * (N * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, y * N * 4, N * 4).copy(raw, y * (N * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const jobs = [
  ['icon-192.png', 192, {}],
  ['icon-512.png', 512, {}],
  ['maskable-512.png', 512, { fullBleed: true, glyphScale: 0.8 }],
  ['apple-touch-icon.png', 180, { fullBleed: true, glyphScale: 0.86 }],
  ['badge-96.png', 96, { mono: true, glyphScale: 1.25 }],
];
for (const [name, N, opts] of jobs) {
  writeFileSync(join(OUT, name), png(N, render(N, opts)));
  console.log('ok', name);
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#2AA88F"/><stop offset="1" stop-color="#177463"/>
  </linearGradient></defs>
  <rect width="100" height="100" rx="23" fill="url(#g)"/>
  <circle cx="50" cy="50" r="30" fill="none" stroke="#fff" stroke-width="9"/>
  <path d="M37 51 46 60 64 41" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`;
writeFileSync(join(OUT, 'icon.svg'), svg);
console.log('ok icon.svg');
