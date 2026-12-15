// 生成扩展图标（无第三方依赖：手写 PNG 编码）
import { deflateSync } from 'node:zlib';
import { mkdir, writeFile } from 'node:fs/promises';

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

function png(size, draw) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = draw(x / size, y / size);
      const o = y * (size * 3 + 1) + 1 + x * 3;
      // 简单 alpha 混合到深色底
      const bg = 22;
      raw[o] = Math.round(r * a + bg * (1 - a));
      raw[o + 1] = Math.round(g * a + bg * (1 - a));
      raw[o + 2] = Math.round(b * a + bg * (1 - a));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// 圆角红底 + 白色播放三角
const draw = (u, v) => {
  const r = 0.22;
  const qx = Math.min(u, 1 - u);
  const qy = Math.min(v, 1 - v);
  const inside = qx > r || qy > r || (qx - r) ** 2 + (qy - r) ** 2 < (r / 2) ** 2 * 4;
  if (!inside) return [0, 0, 0, 0];
  // 三角
  const cx = 0.4;
  const cy = 0.5;
  const half = 0.19;
  if (u >= cx && u <= cx + half * 1.75) {
    const t = (u - cx) / (half * 1.75);
    const w = half * (1 - t);
    if (Math.abs(v - cy) <= w) return [255, 255, 255, 1];
  }
  return [229, 72, 77, 1];
};

await mkdir('icons', { recursive: true });
for (const s of [16, 48, 128]) {
  await writeFile(`icons/${s}.png`, png(s, draw));
}
console.log('icons written');
