// Generates the Apka Tournament web + Android icons and splash screens
// without any native image libraries. Usage: node scripts/gen-icons.mjs
import { writeFileSync, mkdirSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

const S = 1024
const px = new Float32Array(S * S * 4)

const lerp = (a, b, t) => a + (b - a) * t
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))

function hex(h) {
  const n = parseInt(h.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const c1 = hex('#141b2b')
const c2 = hex('#06080f')
const f1 = hex('#c9f45a')
const f2 = hex('#a6e63b')
const f3 = hex('#8b7bff')

function blend(x, y, [r, g, b], a = 1) {
  if (x < 0 || y < 0 || x >= S || y >= S) return
  const i = (y * S + x) * 4
  px[i] = lerp(px[i], r, a)
  px[i + 1] = lerp(px[i + 1], g, a)
  px[i + 2] = lerp(px[i + 2], b, a)
  px[i + 3] = clamp(px[i + 3] + a)
}

// background with rounded corners
const R = 232
for (let y = 0; y < S; y++) {
  for (let x = 0; x < S; x++) {
    const qx = Math.max(R - x, x - (S - 1 - R), 0)
    const qy = Math.max(R - y, y - (S - 1 - R), 0)
    const inCorner = qx > 0 && qy > 0
    const inside = !inCorner || qx * qx + qy * qy <= R * R
    if (!inside) continue
    const t2 = clamp((y * 0.65 + x * 0.35) / S)
    const col = [lerp(c1[0], c2[0], t2), lerp(c1[1], c2[1], t2), lerp(c1[2], c2[2], t2)]
    const dx = (x - S / 2) / S
    const dy = (y - S / 2) / S
    const glow = clamp(0.18 - Math.sqrt(dx * dx + dy * dy) * 0.3, 0, 0.18)
    blend(x, y, col, 1)
    if (glow > 0) blend(x, y, f1, glow * 0.45)
  }
}

function stroke(x0, y0, x1, y1, w, colorFn) {
  const minX = Math.floor(Math.min(x0, x1) - w)
  const maxX = Math.ceil(Math.max(x0, x1) + w)
  const minY = Math.floor(Math.min(y0, y1) - w)
  const maxY = Math.ceil(Math.max(y0, y1) + w)
  const dx = x1 - x0
  const dy = y1 - y0
  const len2 = dx * dx + dy * dy || 1
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      let t = ((x - x0) * dx + (y - y0) * dy) / len2
      t = clamp(t)
      const cx = x0 + dx * t
      const cy = y0 + dy * t
      const d = Math.hypot(x - cx, y - cy)
      if (d <= w) blend(x, y, colorFn(cx, cy), clamp(w - d + 0.5))
    }
  }
}

function circle(cx, cy, r, colorFn) {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const d = Math.hypot(x - cx, y - cy)
      if (d <= r) blend(x, y, colorFn(x, y), clamp(r - d + 0.5))
    }
  }
}

const arena = (x, y) => {
  const t = clamp((x - 180 + (y - 120) * 0.65) / 700)
  if (t < 0.5) {
    const k = t / 0.5
    return [lerp(f1[0], f2[0], k), lerp(f1[1], f2[1], k), lerp(f1[2], f2[2], k)]
  }
  const k = (t - 0.5) / 0.5
  return [lerp(f2[0], f3[0], k), lerp(f2[1], f3[1], k), lerp(f2[2], f3[2], k)]
}
const white = () => [238, 242, 249]

// shield outline
const shield = [
  [512, 116],
  [800, 220],
  [800, 512],
  [512, 906],
  [224, 512],
  [224, 220],
]
for (let i = 0; i < shield.length; i++) {
  const a = shield[i]
  const b = shield[(i + 1) % shield.length]
  stroke(a[0], a[1], b[0], b[1], 23, arena)
}
circle(512, 152, 32, arena)
circle(512, 736, 26, arena)
stroke(512, 300, 512, 686, 32, white)
stroke(344, 470, 680, 470, 32, white)
stroke(396, 838, 628, 838, 27, white)

// downsample with box filter
function resize(target) {
  const scale = S / target
  const out = Buffer.alloc(target * target * 4)
  for (let y = 0; y < target; y++) {
    for (let x = 0; x < target; x++) {
      let r = 0, g = 0, b = 0, a = 0, n = 0
      const y0 = Math.floor(y * scale)
      const y1 = Math.max(y0 + 1, Math.floor((y + 1) * scale))
      const x0 = Math.floor(x * scale)
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * scale))
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const i = (sy * S + sx) * 4
          r += px[i] * px[i + 3]
          g += px[i + 1] * px[i + 3]
          b += px[i + 2] * px[i + 3]
          a += px[i + 3]
          n++
        }
      }
      const i = (y * target + x) * 4
      out[i] = a ? clamp(r / a) : 0
      out[i + 1] = a ? clamp(g / a) : 0
      out[i + 2] = a ? clamp(b / a) : 0
      out[i + 3] = clamp(a / n) * 255
    }
  }
  return out
}

function crc32(buf) {
  let c
  const table = []
  for (let n = 0; n < 256; n++) {
    c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  let crc = 0xffffffff
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const t = Buffer.from(type)
  const c = Buffer.alloc(4)
  c.writeUInt32BE(crc32(Buffer.concat([t, data])))
  return Buffer.concat([len, t, data, c])
}

function png(rgba, width, height = width) {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// Compose a dark splash canvas with the logo centred.
function splash(width, height) {
  const bg = [6, 8, 15]
  const out = Buffer.alloc(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    out[i * 4] = bg[0]
    out[i * 4 + 1] = bg[1]
    out[i * 4 + 2] = bg[2]
    out[i * 4 + 3] = 255
  }
  const logoSize = Math.round(Math.min(width, height) * 0.42)
  const logo = resize(logoSize)
  const ox = Math.floor((width - logoSize) / 2)
  const oy = Math.floor((height - logoSize) / 2)
  for (let y = 0; y < logoSize; y++) {
    for (let x = 0; x < logoSize; x++) {
      const si = (y * logoSize + x) * 4
      const a = logo[si + 3] / 255
      if (!a) continue
      const di = ((oy + y) * width + ox + x) * 4
      out[di] = lerp(out[di], logo[si], a)
      out[di + 1] = lerp(out[di + 1], logo[si + 1], a)
      out[di + 2] = lerp(out[di + 2], logo[si + 2], a)
    }
  }
  return png(out, width, height)
}

mkdirSync('public', { recursive: true })
for (const [name, size] of [['logo.png', 512], ['logo-512.png', 512], ['logo-192.png', 192]]) {
  writeFileSync(`public/${name}`, png(resize(size), size))
  console.log('public/' + name)
}

const res = 'android/app/src/main/res'
const legacy = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 }
const adaptive = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 }

for (const [density, size] of Object.entries(legacy)) {
  mkdirSync(`${res}/mipmap-${density}`, { recursive: true })
  const buf = png(resize(size), size)
  writeFileSync(`${res}/mipmap-${density}/ic_launcher.png`, buf)
  writeFileSync(`${res}/mipmap-${density}/ic_launcher_round.png`, buf)
}
for (const [density, size] of Object.entries(adaptive)) {
  mkdirSync(`${res}/mipmap-${density}`, { recursive: true })
  writeFileSync(`${res}/mipmap-${density}/ic_launcher_foreground.png`, png(resize(size), size))
}

const splashSizes = {
  drawable: [1080, 1920],
  'drawable-land-mdpi': [480, 320],
  'drawable-land-hdpi': [800, 480],
  'drawable-land-xhdpi': [1280, 720],
  'drawable-land-xxhdpi': [1600, 960],
  'drawable-land-xxxhdpi': [1920, 1280],
  'drawable-port-mdpi': [320, 480],
  'drawable-port-hdpi': [480, 800],
  'drawable-port-xhdpi': [720, 1280],
  'drawable-port-xxhdpi': [960, 1600],
  'drawable-port-xxxhdpi': [1280, 1920],
}
for (const [dir, [w, h]] of Object.entries(splashSizes)) {
  mkdirSync(`${res}/${dir}`, { recursive: true })
  writeFileSync(`${res}/${dir}/splash.png`, splash(w, h))
}

writeFileSync(
  `${res}/values/ic_launcher_background.xml`,
  '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#06080f</color>\n</resources>\n',
)
console.log('Android icons + splash generated.')
