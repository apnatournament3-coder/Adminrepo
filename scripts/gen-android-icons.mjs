import sharp from 'sharp'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const svg = readFileSync('public/logo.svg')
const res = 'android/app/src/main/res'

const web = [
  ['public/logo.png', 512],
  ['public/logo-512.png', 512],
  ['public/logo-192.png', 192],
]
for (const [out, size] of web) {
  await sharp(svg, { density: 512 }).resize(size, size).png().toFile(out)
}

const legacy = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 }
const adaptive = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 }

for (const [density, size] of Object.entries(legacy)) {
  const dir = join(res, `mipmap-${density}`)
  await sharp(svg, { density: 512 }).resize(size, size).png().toFile(join(dir, 'ic_launcher.png'))
  await sharp(svg, { density: 512 }).resize(size, size).png().toFile(join(dir, 'ic_launcher_round.png'))
}

for (const [density, size] of Object.entries(adaptive)) {
  const dir = join(res, `mipmap-${density}`)
  const inner = Math.round(size * 0.62)
  const logo = await sharp(svg, { density: 512 }).resize(inner, inner).png().toBuffer()
  await sharp({
    create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toFile(join(dir, 'ic_launcher_foreground.png'))
}

const splashSizes = {
  'drawable': [1080, 1920],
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
  const logoSize = Math.round(Math.min(w, h) * 0.42)
  const logo = await sharp(svg, { density: 512 }).resize(logoSize, logoSize).png().toBuffer()
  await sharp({ create: { width: w, height: h, channels: 4, background: '#06080f' } })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toFile(join(res, dir, 'splash.png'))
}

const bg = `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#06080f</color>\n</resources>\n`
writeFileSync(join(res, 'values/ic_launcher_background.xml'), bg)
console.log('Android + web icons and splash generated.')
