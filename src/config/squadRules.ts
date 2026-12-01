import type { Attribute, Position, PositionGroup } from '@/types/player'

export type FitLevel = 'natural' | 'secondary' | 'related' | 'adaptable' | 'unfamiliar' | 'out' | 'incompatible'

export type SquadUnit = 'attack' | 'midfield' | 'defence' | 'goalkeeping'

export const FIT_MULTIPLIERS: Record<FitLevel, number> = {
    natural: 1,
    secondary: 1,
    related: 0.95,
    adaptable: 0.9,
    unfamiliar: 0.8,
    out: 0.65,
    incompatible: 0.45
}

export const RATING_RANGE = { min: 1, max: 99 } as const

const relation = (related: Position[], adaptable: Position[] = [], unfamiliar: Position[] = []) => ({ related, adaptable, unfamiliar })

export const POSITION_RELATIONS: Record<Position, { related: Position[]; adaptable: Position[]; unfamiliar: Position[] }> = {
    GK: relation([]),
    CB: relation([], ['CDM', 'LB', 'RB']),
    LB: relation(['LWB'], ['CB', 'LM']),
    RB: relation(['RWB'], ['CB', 'RM']),
    LWB: relation(['LB', 'LM'], ['LW']),
    RWB: relation(['RB', 'RM'], ['RW']),
    CDM: relation(['CM'], ['CB']),
    CM: relation(['CDM', 'CAM'], ['LM', 'RM']),
    CAM: relation(['CM', 'CF'], ['LW', 'RW', 'ST']),
    LM: relation(['LW', 'LWB'], ['CM', 'LB'], ['RW']),
    RM: relation(['RW', 'RWB'], ['CM', 'RB'], ['LW']),
    LW: relation(['LM'], ['RW', 'CF', 'ST', 'CAM'], ['RM', 'LWB']),
    RW: relation(['RM'], ['LW', 'CF', 'ST', 'CAM'], ['LM', 'RWB']),
    CF: relation(['ST', 'CAM'], ['LW', 'RW'], ['LM', 'RM', 'CM']),
    ST: relation(['CF'], ['LW', 'RW', 'CAM'], ['LM', 'RM'])
}

export const UNIT_BY_GROUP: Record<PositionGroup, SquadUnit> = { FWD: 'attack', MID: 'midfield', DEF: 'defence', GK: 'goalkeeping' }

export const STRENGTH_WEIGHTS: Record<SquadUnit, Partial<Record<Attribute, number>>> = {
    attack: { sho: 0.35, pac: 0.25, dri: 0.25, pas: 0.15 },
    midfield: { pas: 0.35, dri: 0.25, def: 0.2, phy: 0.2 },
    defence: { def: 0.5, phy: 0.3, pac: 0.2 },
    goalkeeping: { pac: 0.3, dri: 0.3, sho: 0.2, phy: 0.15, pas: 0.05 }
}

export const AUTO_PICK = {
    fitBonus: { natural: 4, secondary: 4, related: 2, adaptable: 0, unfamiliar: 0, out: 0, incompatible: 0 } as Record<FitLevel, number>,
    excluded: ['out', 'incompatible'] as FitLevel[]
}
