import type { Attribute, Attributes, Position, PositionGroup, Rarity } from '../types/player.ts'

type Weights = Record<Attribute, number>

const w = (pac: number, sho: number, pas: number, dri: number, def: number, phy: number): Weights => ({ pac, sho, pas, dri, def, phy })

const POSITION_WEIGHTS: Record<Position, Weights> = {
  GK: w(0.24, 0.22, 0.06, 0.24, 0.04, 0.2),
  CB: w(0.12, 0.02, 0.08, 0.04, 0.46, 0.28),
  LB: w(0.24, 0.02, 0.16, 0.12, 0.3, 0.16),
  RB: w(0.24, 0.02, 0.16, 0.12, 0.3, 0.16),
  LWB: w(0.26, 0.04, 0.18, 0.16, 0.24, 0.12),
  RWB: w(0.26, 0.04, 0.18, 0.16, 0.24, 0.12),
  CDM: w(0.06, 0.04, 0.22, 0.12, 0.34, 0.22),
  CM: w(0.08, 0.12, 0.32, 0.22, 0.14, 0.12),
  CAM: w(0.1, 0.2, 0.32, 0.3, 0.02, 0.06),
  LM: w(0.24, 0.12, 0.24, 0.26, 0.06, 0.08),
  RM: w(0.24, 0.12, 0.24, 0.26, 0.06, 0.08),
  LW: w(0.26, 0.2, 0.16, 0.3, 0.02, 0.06),
  RW: w(0.26, 0.2, 0.16, 0.3, 0.02, 0.06),
  CF: w(0.16, 0.3, 0.16, 0.26, 0.02, 0.1),
  ST: w(0.2, 0.38, 0.08, 0.18, 0.02, 0.14)
}

const GROUPS: Record<Position, PositionGroup> = {
  GK: 'GK',
  CB: 'DEF',
  LB: 'DEF',
  RB: 'DEF',
  LWB: 'DEF',
  RWB: 'DEF',
  CDM: 'MID',
  CM: 'MID',
  CAM: 'MID',
  LM: 'MID',
  RM: 'MID',
  LW: 'FWD',
  RW: 'FWD',
  CF: 'FWD',
  ST: 'FWD'
}

const OUTFIELD_LABELS: Record<Attribute, string> = { pac: 'PAC', sho: 'SHO', pas: 'PAS', dri: 'DRI', def: 'DEF', phy: 'PHY' }
const GK_LABELS: Record<Attribute, string> = { pac: 'DIV', sho: 'HAN', pas: 'KIC', dri: 'REF', def: 'SPD', phy: 'POS' }

const OUTFIELD_NAMES: Record<Attribute, string> = { pac: 'Pace', sho: 'Shooting', pas: 'Passing', dri: 'Dribbling', def: 'Defending', phy: 'Physical' }
const GK_NAMES: Record<Attribute, string> = { pac: 'Diving', sho: 'Handling', pas: 'Kicking', dri: 'Reflexes', def: 'Speed', phy: 'Positioning' }

export const POINT_BUY_BUDGET = 360
export const ATTRIBUTE_MIN = 0
export const ATTRIBUTE_MAX = 99

const RARITY_FLOORS: [Rarity, number][] = [
  ['gold', 75],
  ['silver', 65],
  ['bronze', 0]
]

const clamp = (value: number, min = ATTRIBUTE_MIN, max = ATTRIBUTE_MAX) => Math.min(max, Math.max(min, value))

export const clampAttribute = (value: unknown) => clamp(Math.round(Number(value) || 0))

export const normalizeAttributes = (raw: Partial<Record<Attribute, unknown>>): Attributes => ({
  pac: clampAttribute(raw.pac),
  sho: clampAttribute(raw.sho),
  pas: clampAttribute(raw.pas),
  dri: clampAttribute(raw.dri),
  def: clampAttribute(raw.def),
  phy: clampAttribute(raw.phy)
})

const keyAttributes = (position: Position) => {
  const weights = POSITION_WEIGHTS[position]
  return (Object.keys(weights) as Attribute[]).sort((a, b) => weights[b] - weights[a]).slice(0, 2)
}

export const computeOverall = (position: Position, attributes: Attributes) => {
  const weights = POSITION_WEIGHTS[position]
  const weighted = (Object.keys(weights) as Attribute[]).reduce((sum, key) => sum + attributes[key] * weights[key], 0)
  const keyStats = keyAttributes(position).map((key) => attributes[key])
  const eliteBonus = keyStats.filter((value) => value >= 90).length
  return clamp(Math.round(weighted + eliteBonus), 1, 99)
}

export const positionGroup = (position: Position) => GROUPS[position]

export const statLabels = (position: Position) => (position === 'GK' ? GK_LABELS : OUTFIELD_LABELS)

export const statNames = (position: Position) => (position === 'GK' ? GK_NAMES : OUTFIELD_NAMES)

export const topAttributes = (position: Position, attributes: Attributes, count = 3) =>
  (Object.keys(attributes) as Attribute[])
    .map((key) => ({ key, value: attributes[key], weight: POSITION_WEIGHTS[position][key] }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, count)
    .map(({ key, value }) => ({ key, label: statLabels(position)[key], value }))

export const suggestedRarity = (overall: number): Rarity => RARITY_FLOORS.find(([, floor]) => overall >= floor)?.[0] ?? 'bronze'

export const totalPoints = (attributes: Attributes) => Object.values(attributes).reduce((sum, value) => sum + value, 0)

export const remainingPoints = (attributes: Attributes, budget = POINT_BUY_BUDGET) => budget - totalPoints(attributes)

export const isWithinBudget = (attributes: Attributes, budget = POINT_BUY_BUDGET) => remainingPoints(attributes, budget) >= 0

export const ratingTier = (value: number) => (value >= 85 ? 'elite' : value >= 75 ? 'high' : value >= 60 ? 'mid' : 'low')
