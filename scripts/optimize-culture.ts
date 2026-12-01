import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'

const ROOT = process.cwd()
const OUT_DIR = join(ROOT, 'src/assets/culture')
const PHOTOS = [
  { file: 'kita-v-kita.webp', width: 840 },
  { file: 'baju-melayu.webp', width: 566 },
  { file: 'fun.webp', width: 960 }
]

const optimize = async ({ file, width }: { file: string; width: number }) => {
  const source = join(ROOT, file)
  const target = join(OUT_DIR, file)
  const info = await sharp(source).resize({ width, withoutEnlargement: true }).webp({ quality: 78, effort: 6 }).toFile(target)
  const before = (await stat(source)).size
  console.log(`${file}  ${info.width}×${info.height}  ${(before / 1024).toFixed(0)}KB → ${(info.size / 1024).toFixed(0)}KB`)
}

await Promise.all(PHOTOS.map(optimize))
