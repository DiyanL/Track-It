// scripts/generate-icons.js
// Generates PNG icons using only Node.js built-ins (no npm deps).
// Run once: node scripts/generate-icons.js

'use strict';

const fs   = require('fs');
const path = require('path');
const zlib = require('zlib');

// --- CRC32 ---
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c;
  }
  return t;
})();

function crc32(buf) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

// --- PNG chunk writer ---
function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf  = Buffer.allocUnsafe(4);
  const crcBuf  = Buffer.allocUnsafe(4);
  lenBuf.writeUInt32BE(data.length, 0);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

// --- PNG encoder ---
// drawPixel(x, y, size) → [r, g, b, a]
function makePNG(size, drawPixel) {
  // One filter byte (0 = None) + RGBA per pixel, per row
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    const rowOffset = y * (1 + size * 4);
    raw[rowOffset] = 0; // filter: None
    for (let x = 0; x < size; x++) {
      const px = drawPixel(x, y, size);
      const i  = rowOffset + 1 + x * 4;
      raw[i]   = px[0]; // R
      raw[i+1] = px[1]; // G
      raw[i+2] = px[2]; // B
      raw[i+3] = px[3]; // A
    }
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); // width
  ihdr.writeUInt32BE(size, 4); // height
  ihdr[8]  = 8; // bit depth
  ihdr[9]  = 6; // color type: RGBA
  ihdr[10] = 0; // compression method
  ihdr[11] = 0; // filter method
  ihdr[12] = 0; // interlace method

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), // PNG signature
    chunk('IHDR', ihdr),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// --- Icon drawing function ---
// Design: black bg + lime (#ccff00) fill + black "T" monogram

// Solid colors as [r, g, b, a]
const BLACK = [0,   0,   0,   255];
const LIME  = [204, 255, 0,   255];

function drawIcon(x, y, size) {
  // ── Rounded-rect fill (lime) ───────────────────────────────────────────────
  // For apple-touch-icon and maskable, iOS/Android apply their own mask, so we
  // keep the lime as a full-bleed background and inset only a small margin for
  // the non-maskable 192px variant. For simplicity all sizes use the same draw.
  const margin = Math.round(size * 0.10);
  const radius = Math.round(size * 0.18);

  const rx = margin;
  const ry = margin;
  const rw = size - margin * 2;
  const rh = size - margin * 2;

  function inRoundedRect(px, py) {
    if (px < rx || py < ry || px >= rx + rw || py >= ry + rh) return false;
    const lx = px - rx, ly = py - ry; // local coords inside rect

    const inLeft   = lx < radius;
    const inRight  = lx >= rw - radius;
    const inTop    = ly < radius;
    const inBottom = ly >= rh - radius;

    if (inLeft && inTop) {
      const dx = lx - radius, dy = ly - radius;
      return dx*dx + dy*dy <= radius * radius;
    }
    if (inRight && inTop) {
      const dx = lx - (rw - radius - 1), dy = ly - radius;
      return dx*dx + dy*dy <= radius * radius;
    }
    if (inLeft && inBottom) {
      const dx = lx - radius, dy = ly - (rh - radius - 1);
      return dx*dx + dy*dy <= radius * radius;
    }
    if (inRight && inBottom) {
      const dx = lx - (rw - radius - 1), dy = ly - (rh - radius - 1);
      return dx*dx + dy*dy <= radius * radius;
    }
    return true;
  }

  if (!inRoundedRect(x, y)) return BLACK;

  // ── "T" monogram (black on lime) ──────────────────────────────────────────
  // Bar: horizontal stroke across the top third
  const barTop    = Math.round(size * 0.26);
  const barBottom = Math.round(size * 0.42);
  const barLeft   = Math.round(size * 0.20);
  const barRight  = Math.round(size * 0.80);

  // Stem: vertical stroke from bar bottom to near bottom
  const stemLeft   = Math.round(size * 0.41);
  const stemRight  = Math.round(size * 0.59);
  const stemBottom = Math.round(size * 0.80);

  const inBar  = y >= barTop && y <= barBottom && x >= barLeft && x <= barRight;
  const inStem = y > barBottom && y <= stemBottom && x >= stemLeft && x <= stemRight;

  if (inBar || inStem) return BLACK;

  return LIME;
}

// --- Write icons ---
const OUT_DIR = path.join(__dirname, '..', 'icons');
fs.mkdirSync(OUT_DIR, { recursive: true });

const ICONS = [
  { size: 180, name: 'apple-touch-icon.png' },
  { size: 192, name: 'icon-192.png'         },
  { size: 512, name: 'icon-512.png'         },
];

for (const { size, name } of ICONS) {
  const buf = makePNG(size, drawIcon);
  fs.writeFileSync(path.join(OUT_DIR, name), buf);
  console.log(`✓  icons/${name}  (${size}×${size})`);
}

console.log('\nIcons written to ./icons/');

