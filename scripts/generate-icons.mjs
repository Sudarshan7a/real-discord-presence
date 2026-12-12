import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const assetsDir = path.resolve(__dirname, '..', 'assets');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function drawBadgeIcon(size, dotRgb) {
  const buf = Buffer.alloc(size * size * 4);
  const bg = [21, 24, 31, 255];
  const border = [88, 101, 242, 255];
  const dotCenter = size * 0.68;
  const dotRadius = size * 0.24;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const inOuter = x >= 2 && x < size - 2 && y >= 2 && y < size - 2;
      const isBorder = inOuter && (x < 4 || x >= size - 4 || y < 4 || y >= size - 4);
      const dx = x - dotCenter;
      const dy = y - dotCenter;
      const dist = Math.sqrt(dx * dx + dy * dy);

      let px = [0, 0, 0, 0];
      if (dist <= dotRadius) {
        px = [dotRgb[0], dotRgb[1], dotRgb[2], 255];
      } else if (dist <= dotRadius + 1.8 && inOuter) {
        px = [14, 16, 20, 255];
      } else if (isBorder) {
        px = border;
      } else if (inOuter) {
        px = bg;
      }

      buf[idx] = px[0];
      buf[idx + 1] = px[1];
      buf[idx + 2] = px[2];
      buf[idx + 3] = px[3];
    }
  }
  return encodeRgbaPng(size, size, buf);
}

fs.mkdirSync(assetsDir, { recursive: true });

const TRAY_STATES = [
  ['tray-idle.png', [116, 127, 141]],
  ['tray-active.png', [35, 165, 90]],
  ['tray-reconnecting.png', [240, 178, 50]],
  ['tray-paused.png', [88, 101, 242]],
  ['tray-error.png', [218, 55, 60]],
];

for (const [filename, rgb] of TRAY_STATES) {
  fs.writeFileSync(path.join(assetsDir, filename), drawBadgeIcon(32, rgb));
}

const appIconPath = path.join(assetsDir, 'icon.png');
if (!fs.existsSync(appIconPath) || process.argv.includes('--force-icon')) {
  fs.writeFileSync(appIconPath, drawBadgeIcon(128, [35, 165, 90]));
}

console.log('Generated 5 state tray PNGs in assets/.');
