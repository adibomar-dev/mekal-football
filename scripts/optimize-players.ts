import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'

const ROOT = process.cwd()
const OUT_DIR = join(ROOT, 'src/assets/players')
const SIZES = [{ suffix: '', height: 1400 }, { suffix: '-sm', height: 760 }]

const optimize = async (file: string) => {
  const base = file.replace(/\.png$/, '')
  const trimmed = await sharp(join(ROOT, file)).trim({ threshold: 1 }).toBuffer()
  for (const { suffix, height } of SIZES) {
    const target = join(OUT_DIR, `${base}${suffix}.webp`)
    const info = await sharp(trimmed).resize({ height, withoutEnlargement: true }).webp({ quality: 80, alphaQuality: 90, effort: 6 }).toFile(target)
    const before = (await stat(join(ROOT, file))).size
    console.log(`${file} → ${base}${suffix}.webp  ${info.width}×${info.height}  ${(before / 1024).toFixed(0)}KB → ${(info.size / 1024).toFixed(0)}KB`)
  }
}

const files = (await readdir(ROOT)).filter((name) => /^player-.*\.png$/.test(name)).sort()
await Promise.all(files.map(optimize))
