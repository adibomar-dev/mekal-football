import type { TeamInfo } from '../highlights/types.js'
import type { Opponent } from '../simulation/opponents/index.js'

const KITS = 'Characters/Kits/Male/'

// Average shirt colours. Mekal kits were measured from the sprite sheets; plain kits follow their file names.
const COLOURS: Record<string, [number, number, number]> = {
    'Mekal/Mekal_Home.png': [100, 107, 164],
    'Mekal/Mekal_Away.png': [127, 89, 101],
    'Mekal/Mekal_GK_Green.png': [116, 166, 109],
    'Mekal/Mekal_GK_Gray.png': [139, 133, 133],
    'Plain/Plain_White.png': [236, 236, 236],
    'Plain/Plain_Black.png': [32, 32, 36],
    'Plain/Plain_Yellow.png': [232, 200, 48],
    'Plain/Plain_Red.png': [204, 44, 44],
    'Plain/Plain_SkyBlue.png': [120, 182, 232],
    'Plain/Plain_Navy.png': [34, 44, 92],
    'Plain/Plain_Purple.png': [112, 62, 152],
    'Goalkeeper/GK_Orange.png': [240, 130, 40],
    'Goalkeeper/GK_Lime.png': [170, 220, 60],
    'Goalkeeper/GK_Pink.png': [236, 120, 170],
    'Goalkeeper/GK_Cyan.png': [60, 200, 210],
    'Goalkeeper/GK_Yellow.png': [236, 214, 60],
    'Goalkeeper/GK_Black.png': [30, 30, 30]
}

// Opponent kits from the production manifest.
const TEAM_KITS: Record<string, { home: string; away: string }> = {
    amateur: { home: 'Plain/Plain_White.png', away: 'Plain/Plain_Black.png' },
    malaysian: { home: 'Plain/Plain_Yellow.png', away: 'Plain/Plain_Black.png' },
    asian: { home: 'Plain/Plain_Red.png', away: 'Plain/Plain_White.png' },
    european: { home: 'Plain/Plain_SkyBlue.png', away: 'Plain/Plain_Navy.png' },
    world: { home: 'Plain/Plain_Purple.png', away: 'Plain/Plain_White.png' }
}

const KEEPER_OPTIONS = ['Goalkeeper/GK_Orange.png', 'Goalkeeper/GK_Lime.png', 'Goalkeeper/GK_Pink.png', 'Goalkeeper/GK_Cyan.png', 'Goalkeeper/GK_Yellow.png', 'Goalkeeper/GK_Black.png']
const CLEAR = 150

const distance = (a: string, b: string) => {
    const [r1, g1, b1] = COLOURS[a]!
    const [r2, g2, b2] = COLOURS[b]!
    const mean = (r1 + r2) / 2
    return Math.sqrt((2 + mean / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - mean) / 256) * (b1 - b2) ** 2)
}

const keeperFor = (avoid: string[]) => KEEPER_OPTIONS.slice().sort((a, b) => Math.min(...avoid.map((kit) => distance(b, kit))) - Math.min(...avoid.map((kit) => distance(a, kit))))[0]!

export interface KitChoice {
    mekal: string
    mekalKeeper: string
    opponent: string
    opponentKeeper: string
    colours: { mekal: string; opponent: string }
}

const hex = (kit: string) => `#${COLOURS[kit]!.map((value) => value.toString(16).padStart(2, '0')).join('')}`

// Mekal wear home unless the colours clash; the opponent changes first, then Mekal switch to their away kit.
export const chooseKits = (opponent: Opponent): KitChoice => {
    const theirs = TEAM_KITS[opponent.kitKey] ?? TEAM_KITS.amateur!
    const options: [string, string][] = [['Mekal/Mekal_Home.png', theirs.home], ['Mekal/Mekal_Home.png', theirs.away], ['Mekal/Mekal_Away.png', theirs.home], ['Mekal/Mekal_Away.png', theirs.away]]
    const [mekal, other] = options.find(([a, b]) => distance(a, b) >= CLEAR) ?? options.slice().sort((x, y) => distance(y[0], y[1]) - distance(x[0], x[1]))[0]!
    const mekalKeeper = ['Mekal/Mekal_GK_Green.png', 'Mekal/Mekal_GK_Gray.png'].sort((a, b) => Math.min(distance(b, mekal), distance(b, other)) - Math.min(distance(a, mekal), distance(a, other)))[0]!
    const opponentKeeper = keeperFor([mekal, other, mekalKeeper])
    return { mekal, mekalKeeper, opponent: other, opponentKeeper, colours: { mekal: hex(mekal), opponent: hex(other) } }
}

export const teamInfo = (side: 'home' | 'away', name: string, short: string, kit: string, keeper: string): TeamInfo => ({ side, name, short, kit: `${KITS}${kit}`, goalkeeperKit: `${KITS}${keeper}` })
