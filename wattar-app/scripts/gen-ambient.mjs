/**
 * gen-ambient.mjs — توليد خلفيات AmbientBackdrop كصور PNG
 * ------------------------------------------------------------
 * سبب الوجود: كانت الهالات تُرسم كـ3 مستطيلات SVG بتدرجات قطنية بملء الشاشة
 * فوق تدرج الأساس — أي 5 طبقات alpha متراكبة بملء الشاشة على كل شاشة في التطبيق
 * = overdraw ثقيل على GPU الهاتف (كل بكسل يُرسم ~6 مرات كل إطار).
 *
 * هذا السكربت «يخبز» الهالات الثلاث في صورة PNG واحدة (نفس رياضيات SVG radial:
 * مسافة بيضاوية مطبَّعة + stops خطية بالترتيب top ثم side ثم bottom) لتُرسم
 * كطبقة صورة واحدة رخيصة على الـGPU. تدرج الـvignette يبقى LinearGradient
 * منفصلاً لأنه لا يتغير بين الـvariants.
 *
 * الاستخدام: node scripts/gen-ambient.mjs   (يكتب إلى assets/ambient/*.png)
 * الإخراج: بلا مخرجات عند النجاح (يكتب الملفات بصمت).
 */
import { deflateSync, inflateSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const W = 480;
const H = 800;

const PALETTE = {
  primary: [169, 71, 245], // #A947F5
  blue: [111, 168, 255], // #6FA8FF
  teal: [88, 214, 193], // #58D6C1
  gold: [244, 189, 85], // #F4BD55
};

function ramp(variant) {
  if (variant === 'warm') return { top: PALETTE.gold, side: PALETTE.primary, bottom: PALETTE.teal };
  if (variant === 'cool') return { top: PALETTE.blue, side: PALETTE.teal, bottom: PALETTE.primary };
  return { top: PALETTE.primary, side: PALETTE.blue, bottom: PALETTE.teal };
}

/* نفس stops الـSVG الأصلية (Screen.tsx قبل التحويل) */
const GLOWS = [
  { key: 'top', cx: 0.86, cy: -0.08, rx: 0.78, ry: 0.62, stops: [[0, 0.34], [0.5, 0.11], [1, 0]] },
  { key: 'side', cx: -0.12, cy: 0.46, rx: 0.6, ry: 0.54, stops: [[0, 0.2], [0.6, 0.05], [1, 0]] },
  { key: 'bottom', cx: 0.62, cy: 1.08, rx: 0.7, ry: 0.48, stops: [[0, 0.16], [1, 0]] },
];

function stopsAlpha(stops, d) {
  if (d <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (d <= stops[i][0]) {
      const [x0, y0] = stops[i - 1];
      const [x1, y1] = stops[i];
      return y0 + (y1 - y0) * ((d - x0) / (x1 - x0));
    }
  }
  return 0;
}

/* تراكب over بالترتيب نفسه الذي يرسم به الـSVG */
function renderVariant(variant) {
  const colors = ramp(variant);
  const img = new Float64Array(W * H * 4); // straight alpha غير مضروبة مسبقاً
  for (const g of GLOWS) {
    const color = colors[g.key];
    for (let y = 0; y < H; y++) {
      const ny = y / (H - 1);
      for (let x = 0; x < W; x++) {
        const nx = x / (W - 1);
        const dx = (nx - g.cx) / g.rx;
        const dy = (ny - g.cy) / g.ry;
        const d = Math.sqrt(dx * dx + dy * dy);
        const a = stopsAlpha(g.stops, d);
        if (a <= 0) continue;
        const i = (y * W + x) * 4;
        const dstA = img[i + 3];
        const outA = a + dstA * (1 - a);
        for (let c = 0; c < 3; c++) {
          img[i + c] = (color[c] * a + img[i + c] * dstA * (1 - a)) / outA;
        }
        img[i + 3] = outA;
      }
    }
  }
  return img;
}

/* --- ترميز PNG بلا مكتبات خارجية --- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

/* مصفوفة Bayer 8x8 للـordered dithering — تبدد حلقات تكميم الألفا 8-بت على التدرجات الخافتة */
const BAYER8 = (() => {
  const grow = (m) => {
    const n = m.length;
    const out = Array.from({ length: n * 2 }, () => new Array(n * 2).fill(0));
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const v = 4 * m[y][x];
        out[y][x] = v;
        out[y][x + n] = v + 2;
        out[y + n][x] = v + 3;
        out[y + n][x + n] = v + 1;
      }
    }
    return out;
  };
  let b = [[0]];
  for (let i = 0; i < 3; i++) b = grow(b); /* 1→2→4→8 */
  /* تقييس 0..63 إلى -0.5..0.5 */
  return b.map((row) => row.map((v) => v / 64 - 0.5));
})();

function encodePng(rgba) {
  const stride = W * 4;
  const raw = Buffer.alloc((stride + 1) * H);
  for (let y = 0; y < H; y++) {
    raw[y * (stride + 1)] = 1; /* فلتر Sub: يضغط التدرجات الناعمة بكفاءة */
    for (let x = 0; x < W; x++) {
      const i = y * stride + x * 4;
      const o = y * (stride + 1) + 1 + x * 4;
      const dither = BAYER8[y % 8][x % 8];
      for (let c = 0; c < 4; c++) {
        /* RGB بمقياس 0..255، أما الألفا فمخزنة 0..1 فتُحوَّل إلى 0..255 */
        const rawValue = (c < 3 ? rgba[i + c] : rgba[i + c] * 255) + dither;
        const value = Math.max(0, Math.min(255, Math.round(rawValue)));
        /* الـleft المرجعي لفلتر Sub يجب أن يشمل dither البكسل السابق —
           وإلا تراكم انزياح ±1 على طول الصف وفسد فك الترميز تدريجياً */
        const leftRaw = x > 0 ? (c < 3 ? rgba[y * stride + (x - 1) * 4 + c] : rgba[y * stride + (x - 1) * 4 + c] * 255) + BAYER8[y % 8][(x - 1) % 8] : 0;
        const left = Math.max(0, Math.min(255, Math.round(leftRaw)));
        raw[o + c] = (value - left) & 0xff;
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; /* bit depth */
  ihdr[9] = 6; /* RGBA */
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'assets', 'ambient');
mkdirSync(outDir, { recursive: true });

/* تحقق ذاتي: فك الملف المكتوب ومقارنته بالأصل (يتوقف بخطأ عند أي فساد) */
function verifyRoundtrip(path, original) {
  const buf = readFileSync(path);
  let pos = 8;
  let w = 0, h = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); }
    if (type === 'IDAT') idat.push(data);
    pos += 12 + len;
  }
  if (w !== W || h !== H) throw new Error(`أبعاد خاطئة: ${w}x${h}`);
  const out = inflateSync(Buffer.concat(idat));
  const stride = W * 4;
  const recon = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) {
    const f = out[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? recon[y * stride + x - 4] : 0;
      const b = y > 0 ? recon[(y - 1) * stride + x] : 0;
      const c = y > 0 && x >= 4 ? recon[(y - 1) * stride + x - 4] : 0;
      let v = out[rowStart + x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      recon[y * stride + x] = v & 0xff;
    }
  }
  let maxErr = 0;
  for (let i = 0; i < W * H * 4; i++) {
    const expected = i % 4 === 3 ? Math.round(original[i] * 255) : Math.round(original[i]);
    maxErr = Math.max(maxErr, Math.abs(recon[i] - expected));
  }
  if (maxErr > 1) throw new Error(`فشل التحقق الذاتي: أقصى فرق ${maxErr}`);
}

for (const variant of ['default', 'warm', 'cool']) {
  const rendered = renderVariant(variant);
  const png = encodePng(rendered);
  const out = join(outDir, `${variant}.png`);
  writeFileSync(out, png);
  verifyRoundtrip(out, rendered);
  console.log(`${variant}.png -> ${(png.length / 1024).toFixed(1)} KB (roundtrip OK)`);
}
