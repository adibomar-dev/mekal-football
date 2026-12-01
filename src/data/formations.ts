import type { Position } from '@/types/player'

export interface FormationSlot {
    id: string
    position: Position
    x: number
    y: number
}

export interface Formation {
    id: string
    label: string
    slots: FormationSlot[]
}

const slot = (id: string, position: Position, x: number, y: number): FormationSlot => ({ id, position, x, y })

const BACK_FOUR = [slot('gk', 'GK', 50, 89), slot('lb', 'LB', 12, 70), slot('lcb', 'CB', 37, 73), slot('rcb', 'CB', 63, 73), slot('rb', 'RB', 88, 70)]
const BACK_THREE = [slot('gk', 'GK', 50, 89), slot('lcb', 'CB', 25, 73), slot('cb', 'CB', 50, 72), slot('rcb', 'CB', 75, 73)]
const FRONT_THREE = [slot('lw', 'LW', 16, 22), slot('st', 'ST', 50, 15), slot('rw', 'RW', 84, 22)]
const FRONT_TWO = [slot('ls', 'ST', 36, 17), slot('rs', 'ST', 64, 17)]

export const FORMATIONS: Formation[] = [
    {
        id: '4-3-3',
        label: '4-3-3',
        slots: [...BACK_FOUR, slot('lcm', 'CM', 28, 50), slot('cm', 'CM', 50, 54), slot('rcm', 'CM', 72, 50), ...FRONT_THREE]
    },
    {
        id: '4-3-3-holding',
        label: '4-3-3 Holding',
        slots: [...BACK_FOUR, slot('cdm', 'CDM', 50, 57), slot('lcm', 'CM', 30, 43), slot('rcm', 'CM', 70, 43), ...FRONT_THREE]
    },
    {
        id: '4-4-2',
        label: '4-4-2',
        slots: [...BACK_FOUR, slot('lm', 'LM', 12, 46), slot('lcm', 'CM', 37, 50), slot('rcm', 'CM', 63, 50), slot('rm', 'RM', 88, 46), ...FRONT_TWO]
    },
    {
        id: '4-2-3-1',
        label: '4-2-3-1',
        slots: [...BACK_FOUR, slot('lcdm', 'CDM', 36, 57), slot('rcdm', 'CDM', 64, 57), slot('lm', 'LM', 16, 34), slot('cam', 'CAM', 50, 34), slot('rm', 'RM', 84, 34), slot('st', 'ST', 50, 13)]
    },
    {
        id: '4-1-2-1-2',
        label: '4-1-2-1-2',
        slots: [...BACK_FOUR, slot('cdm', 'CDM', 50, 57), slot('lcm', 'CM', 26, 45), slot('rcm', 'CM', 74, 45), slot('cam', 'CAM', 50, 33), slot('ls', 'ST', 35, 14), slot('rs', 'ST', 65, 14)]
    },
    {
        id: '3-5-2',
        label: '3-5-2',
        slots: [...BACK_THREE, slot('lwb', 'LWB', 10, 46), slot('lcm', 'CM', 31, 49), slot('cdm', 'CDM', 50, 55), slot('rcm', 'CM', 69, 49), slot('rwb', 'RWB', 90, 46), slot('ls', 'ST', 37, 18), slot('rs', 'ST', 63, 18)]
    },
    {
        id: '3-4-3',
        label: '3-4-3',
        slots: [...BACK_THREE, slot('lm', 'LM', 12, 48), slot('lcm', 'CM', 37, 52), slot('rcm', 'CM', 63, 52), slot('rm', 'RM', 88, 48), slot('lw', 'LW', 18, 22), slot('st', 'ST', 50, 15), slot('rw', 'RW', 82, 22)]
    },
    {
        id: '5-3-2',
        label: '5-3-2',
        slots: [slot('gk', 'GK', 50, 89), slot('lwb', 'LWB', 9, 62), slot('lcb', 'CB', 29, 74), slot('cb', 'CB', 50, 72), slot('rcb', 'CB', 71, 74), slot('rwb', 'RWB', 91, 62), slot('lcm', 'CM', 28, 46), slot('cm', 'CM', 50, 50), slot('rcm', 'CM', 72, 46), ...FRONT_TWO.map((s) => ({ ...s, y: 18 }))]
    }
]

export const DEFAULT_FORMATION_ID = '4-3-3'

export const BENCH_SIZE = 7

export const findFormation = (id: string) => FORMATIONS.find((formation) => formation.id === id) ?? FORMATIONS[0]!

const EXTRA_SPOTS: Partial<Record<Position, { x: number; y: number }>> = { CF: { x: 50, y: 26 } }

export const POSITION_SPOTS = FORMATIONS.flatMap((formation) => formation.slots).reduce<Partial<Record<Position, { x: number; y: number; count: number }>>>((spots, { position, x, y }) => {
    const spot = spots[position] ?? { x: 0, y: 0, count: 0 }
    return { ...spots, [position]: { x: spot.x + x, y: spot.y + y, count: spot.count + 1 } }
}, {})

export const positionSpot = (position: Position) => {
    const spot = POSITION_SPOTS[position]
    return spot ? { x: Math.round(spot.x / spot.count), y: Math.round(spot.y / spot.count) } : EXTRA_SPOTS[position] ?? { x: 50, y: 50 }
}
