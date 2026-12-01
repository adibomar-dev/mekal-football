import { stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'

const ROOT = process.cwd()
const SOURCE = process.argv[2] ?? join(homedir(), 'Downloads')
const ICON_DIR = join(ROOT, 'src/assets/playstyles')
const FLAG_DIR = join(ROOT, 'src/assets/flags')

const ICON_SIZE = 256
const ICON_PADDING = 8
const FLAG_HEIGHT = 64
const SOLID = 200

const ICONS: Record<string, string> = {
    'Orange Target Soccer Goal Badge-2.png': 'clinical-finisher',
    'Orange Fox Soccer Goal Badge-1.png': 'fox-in-the-box',
    'Dynamic Football Header Badge.png': 'aerial-threat',
    'Orange Soccer Ball Target Badge.png': 'long-shot-specialist',
    'Bicycle Kick Soccer Icon.png': 'acrobatic-finisher',
    'Trivela Kick Icon.png': 'trivela',
    'Orange Sprint Badge Icon-3.png': 'quick-burst',
    'Speeding Football Cleat Icon.png': 'speedster',
    'Soccer Dribble Flair Icon.png': 'trickster',
    'Press-Resistant Soccer Shield Icon.png': 'press-resistant',
    'Magnetic Soccer Ball Control.png': 'close-control',
    'playmaker.png': 'playmaker',
    'Precision Through Pass Icon.png': 'through-ball-specialist',
    'Soccer Ball Long-Pass Icon.png': 'long-ball-specialist',
    'Precise Soccer Cross Badge.png': 'pinpoint-crosser',
    'Orange Maestro Soccer Vision Badge.png': 'maestro',
    'Defensive Soccer Tackle Icon.png': 'ball-winner',
    'Orange Shield with Soccer Ball.png': 'the-wall',
    'Soccer Shield Intercept Emblem.png': 'interceptor',
    'Last-Man Tackle Badge.png': 'last-man',
    'Football Enforcer Badge.png': 'enforcer',
    'Orange Stamina Sprint Icon.png': 'engine',
    'Relentless Soccer Press Icon.png': 'relentless-press',
    'Soccer Penalty Target Icon.png': 'penalty-taker',
    'Curved Free Kick Goal Icon.png': 'free-kick-specialist',
    'Soccer Free Kick Target Sign.png': 'dead-ball-specialist',
    'Goalkeeper Gloves Save Badge.png': 'safe-hands',
    'Diving Goalkeeper Road Sign.png': 'quick-reflexes',
    'Quick Reflexes Goalkeeper.png': 'sweeper-keeper',
    'Penalty Save Goalkeeper Icon.png': 'penalty-stopper'
}

const FLAGS: Record<string, string> = {
    'johor.png': 'johor',
    'kedah.png': 'kedah',
    'kelantan.webp': 'kelantan',
    'melaka.png': 'melaka',
    'negeri-sembilan.webp': 'negeri-sembilan',
    'pahang.png': 'pahang',
    'pulau-pinang.png': 'pulau-pinang',
    'perak.png': 'perak',
    'perlis.svg': 'perlis',
    'sabah.png': 'sabah',
    'sarawak.png': 'sarawak',
    'selangor.png': 'selangor',
    'terengganu.webp': 'terengganu',
    'wilayah-persekutuan.webp': 'kuala-lumpur',
    'labuan.png': 'labuan',
    'wilayah-putrajaya.png': 'putrajaya'
}

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)}KB`

const largestComponent = (solid: Uint8Array, width: number, height: number) => {
    const seen = new Uint8Array(solid.length)
    let best: number[] = []
    for (let start = 0; start < solid.length; start++) {
        if (!solid[start] || seen[start]) continue
        const stack = [start]
        const members: number[] = []
        seen[start] = 1
        while (stack.length) {
            const index = stack.pop()!
            members.push(index)
            const x = index % width
            const neighbours = [x > 0 ? index - 1 : -1, x < width - 1 ? index + 1 : -1, index - width, index + width]
            for (const next of neighbours) {
                if (next < 0 || next >= solid.length || seen[next] || !solid[next]) continue
                seen[next] = 1
                stack.push(next)
            }
        }
        if (members.length > best.length) best = members
    }
    const mask = new Uint8Array(solid.length)
    best.forEach((index) => (mask[index] = 255))
    return fillHoles(mask, width, height)
}

const fillHoles = (mask: Uint8Array, width: number, height: number) => {
    const outside = new Uint8Array(mask.length)
    const stack: number[] = []
    for (let x = 0; x < width; x++) stack.push(x, (height - 1) * width + x)
    for (let y = 0; y < height; y++) stack.push(y * width, y * width + width - 1)
    while (stack.length) {
        const index = stack.pop()!
        if (outside[index] || mask[index]) continue
        outside[index] = 1
        const x = index % width
        if (x > 0) stack.push(index - 1)
        if (x < width - 1) stack.push(index + 1)
        if (index >= width) stack.push(index - width)
        if (index < mask.length - width) stack.push(index + width)
    }
    return mask.map((value, index) => (outside[index] ? 0 : 255))
}

const smoothMask = async (mask: Uint8Array, width: number, height: number) => {
    const raw = { width, height, channels: 1 as const }
    const rounded = await sharp(mask, { raw }).blur(3).threshold(128).toColourspace('b-w').raw().toBuffer()
    return new Uint8Array(await sharp(rounded, { raw }).blur(0.8).toColourspace('b-w').raw().toBuffer())
}

const nearestSolid = (data: Buffer, width: number, height: number, x: number, y: number) => {
    for (let radius = 1; radius <= 6; radius++) {
        for (let dy = -radius; dy <= radius; dy++) {
            for (let dx = -radius; dx <= radius; dx++) {
                const nx = x + dx
                const ny = y + dy
                if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
                const offset = (ny * width + nx) * 4
                if (data[offset + 3] >= SOLID) return offset
            }
        }
    }
    return -1
}

const cleanBadge = async (file: string) => {
    const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    const { width, height } = info
    const solid = new Uint8Array(width * height).map((_, index) => (data[index * 4 + 3] >= SOLID ? 1 : 0))
    const alpha = await smoothMask(largestComponent(solid, width, height), width, height)
    const output = Buffer.alloc(data.length)
    for (let index = 0; index < alpha.length; index++) {
        const offset = index * 4
        if (!alpha[index]) continue
        const source = data[offset + 3] >= SOLID ? offset : nearestSolid(data, width, height, index % width, Math.floor(index / width))
        if (source < 0) continue
        data.copy(output, offset, source, source + 3)
        output[offset + 3] = alpha[index]
    }
    return sharp(output, { raw: { width, height, channels: 4 } }).trim({ threshold: 0 }).png().toBuffer()
}

const optimizeIcon = async ([source, id]: [string, string]) => {
    const input = join(SOURCE, source)
    const inner = ICON_SIZE - ICON_PADDING * 2
    const badge = await cleanBadge(input)
    const info = await sharp(badge)
        .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: 'lanczos3' })
        .extend({ top: ICON_PADDING, bottom: ICON_PADDING, left: ICON_PADDING, right: ICON_PADDING, background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .webp({ quality: 92, alphaQuality: 100, effort: 6, smartSubsample: true })
        .toFile(join(ICON_DIR, `${id}.webp`))
    console.log(`${source} → playstyles/${id}.webp  ${info.width}×${info.height}  ${kb((await stat(input)).size)} → ${kb(info.size)}`)
}

const optimizeFlag = async ([source, id]: [string, string]) => {
    const input = join(SOURCE, 'state-flags', source)
    const info = await sharp(input, { density: 300 })
        .resize({ height: FLAG_HEIGHT, width: FLAG_HEIGHT * 2, fit: 'fill', kernel: 'lanczos3' })
        .webp({ quality: 92, effort: 6, smartSubsample: true })
        .toFile(join(FLAG_DIR, `${id}.webp`))
    console.log(`state-flags/${source} → flags/${id}.webp  ${info.width}×${info.height}  ${kb((await stat(input)).size)} → ${kb(info.size)}`)
}

for (const entry of Object.entries(ICONS)) await optimizeIcon(entry)
for (const entry of Object.entries(FLAGS)) await optimizeFlag(entry)
