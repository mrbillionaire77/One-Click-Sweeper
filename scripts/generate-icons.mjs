import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

// CRC32 table for valid PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function renderBrandIconPng(size, { maskable = false } = {}) {
  const rgba = Buffer.alloc(size * size * 4);
  const bg = [13, 13, 13, 255]; // #0D0D0D Deep Obsidian
  const bronze = [164, 113, 72, 255]; // #A47148 Warm Bronze
  const cream = [247, 245, 242, 255]; // #F7F5F2 Crisp Off-White

  const setPixel = (x, y, color) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = (y * size + x) * 4;
    rgba[idx] = color[0];
    rgba[idx + 1] = color[1];
    rgba[idx + 2] = color[2];
    rgba[idx + 3] = color[3];
  };

  // Fill obsidian background
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      setPixel(x, y, bg);
    }
  }

  // Safe zone scale: 0.72 for maskable (14% padding each side), 0.90 for standard
  const scale = maskable ? 0.72 : 0.9;
  const offset = (size * (1 - scale)) / 2;
  const mapX = (u) => offset + u * size * scale;
  const mapY = (v) => offset + v * size * scale;
  const stroke = Math.max(2, Math.round(size * scale * 0.065));

  const drawSegment = (x1, y1, x2, y2, radius, color) => {
    const minX = Math.max(0, Math.floor(Math.min(x1, x2) - radius - 1));
    const maxX = Math.min(size - 1, Math.ceil(Math.max(x1, x2) + radius + 1));
    const minY = Math.max(0, Math.floor(Math.min(y1, y2) - radius - 1));
    const maxY = Math.min(size - 1, Math.ceil(Math.max(y1, y2) + radius + 1));
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy || 1;

    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / lenSq));
        const px = x1 + t * dx;
        const py = y1 + t * dy;
        const dist = Math.hypot(x - px, y - py);
        if (dist <= radius) {
          setPixel(x, y, color);
        }
      }
    }
  };

  // Subtle bronze inner border for non-maskable icons
  if (!maskable) {
    const pad = Math.round(size * 0.04);
    const borderR = Math.max(1.5, size * 0.014);
    drawSegment(pad, pad, size - pad, pad, borderR, bronze);
    drawSegment(size - pad, pad, size - pad, size - pad, borderR, bronze);
    drawSegment(size - pad, size - pad, pad, size - pad, borderR, bronze);
    drawSegment(pad, size - pad, pad, pad, borderR, bronze);
  }

  // Upper loop stroke (crisp off-white)
  drawSegment(mapX(0.24), mapY(0.32), mapX(0.64), mapY(0.32), stroke / 2, cream);
  drawSegment(mapX(0.64), mapY(0.32), mapX(0.72), mapY(0.42), stroke / 2, cream);
  drawSegment(mapX(0.72), mapY(0.42), mapX(0.64), mapY(0.52), stroke / 2, cream);
  drawSegment(mapX(0.64), mapY(0.52), mapX(0.36), mapY(0.52), stroke / 2, cream);

  // Lower sweep arrow (warm bronze)
  drawSegment(mapX(0.24), mapY(0.68), mapX(0.76), mapY(0.68), stroke / 2, bronze);
  drawSegment(mapX(0.64), mapY(0.58), mapX(0.76), mapY(0.68), stroke / 2, bronze);
  drawSegment(mapX(0.64), mapY(0.78), mapX(0.76), mapY(0.68), stroke / 2, bronze);

  // Encode PNG scanlines (filter type 0)
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', zlib.deflateSync(raw)),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

fs.mkdirSync(PUBLIC_DIR, { recursive: true });
fs.writeFileSync(path.join(PUBLIC_DIR, 'apple-touch-icon.png'), renderBrandIconPng(180));
fs.writeFileSync(path.join(PUBLIC_DIR, 'pwa-192x192.png'), renderBrandIconPng(192));
fs.writeFileSync(path.join(PUBLIC_DIR, 'pwa-512x512.png'), renderBrandIconPng(512));
fs.writeFileSync(
  path.join(PUBLIC_DIR, 'pwa-maskable-512x512.png'),
  renderBrandIconPng(512, { maskable: true }),
);

console.log('Generated PWA PNG icons in public/ (180, 192, 512, maskable-512).');
