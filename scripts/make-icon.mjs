// Gera os ícones do app a partir de build/icon.svg: node scripts/make-icon.mjs
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import sharp from 'sharp'

const svg = 'build/icon.svg'
const render = (size, out) => sharp(svg, { density: Math.ceil((72 * size) / 1024) * 2 }).resize(size, size).png().toFile(out)

mkdirSync('build/icons', { recursive: true })
for (const size of [16, 32, 48, 64, 128, 256, 512, 1024]) await render(size, `build/icons/${size}x${size}.png`)
await render(1024, 'build/icon.png')
await render(256, 'docs/icon.png')

if (process.platform === 'darwin') {
  const set = 'build.noindex/icon.iconset'
  rmSync(set, { recursive: true, force: true })
  mkdirSync(set, { recursive: true })
  for (const s of [16, 32, 128, 256, 512]) {
    await render(s, `${set}/icon_${s}x${s}.png`)
    await render(s * 2, `${set}/icon_${s}x${s}@2x.png`)
  }
  execFileSync('iconutil', ['-c', 'icns', set, '-o', 'build/icon.icns'])
}
console.log('ícones gerados')
