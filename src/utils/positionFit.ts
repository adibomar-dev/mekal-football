import { FIT_MULTIPLIERS, POSITION_RELATIONS, RATING_RANGE, type FitLevel } from '@/config/squadRules'
import type { Player, Position } from '@/types/player'
import { positionGroup } from '@/utils/playerRating'

export type Fit = FitLevel

export type FitTone = 'good' | 'close' | 'okay' | 'poor' | 'bad'

export const FIT_LEVELS: Fit[] = ['natural', 'secondary', 'related', 'adaptable', 'unfamiliar', 'out', 'incompatible']

export const FIT_RANK = Object.fromEntries(FIT_LEVELS.map((level, index) => [level, index])) as Record<Fit, number>

export const FIT_LABEL: Record<Fit, string> = {
    natural: 'Natural position',
    secondary: 'Registered position',
    related: 'Closely related',
    adaptable: 'Adaptable',
    unfamiliar: 'Unfamiliar',
    out: 'Out of position',
    incompatible: 'Wrong role'
}

export const FIT_TONE: Record<Fit, FitTone> = { natural: 'good', secondary: 'good', related: 'close', adaptable: 'okay', unfamiliar: 'poor', out: 'bad', incompatible: 'bad' }

export const OUT_OF_POSITION_QUIP = 'Bold decision, boss.'

export const isRegisteredFit = (fit: Fit) => fit === 'natural' || fit === 'secondary'

export const isOutOfPosition = (fit: Fit) => fit === 'out' || fit === 'incompatible'

export const positionFit = (playerPosition: Position, slotPosition: Position, secondary: readonly Position[] = []): Fit => {
    if (playerPosition === slotPosition) return 'natural'
    if (secondary.includes(slotPosition)) return 'secondary'
    if ((playerPosition === 'GK') !== (slotPosition === 'GK')) return 'incompatible'
    const { related, adaptable, unfamiliar } = POSITION_RELATIONS[playerPosition]
    if (related.includes(slotPosition)) return 'related'
    if (adaptable.includes(slotPosition)) return 'adaptable'
    if (unfamiliar.includes(slotPosition)) return 'unfamiliar'
    return positionGroup(playerPosition) === positionGroup(slotPosition) ? 'unfamiliar' : 'out'
}

export const effectiveOverall = (baseOverall: number, fit: Fit) => Math.min(RATING_RANGE.max, Math.max(RATING_RANGE.min, Math.round(baseOverall * FIT_MULTIPLIERS[fit])))

export interface Assessment {
    position: Position
    fit: Fit
    multiplier: number
    base: number
    effective: number
    delta: number
}

export const assessPlayer = (player: Pick<Player, 'position' | 'overall' | 'profile'>, slotPosition: Position): Assessment => {
    const fit = positionFit(player.position, slotPosition, player.profile.secondaryPositions)
    const effective = effectiveOverall(player.overall, fit)
    return { position: slotPosition, fit, multiplier: FIT_MULTIPLIERS[fit], base: player.overall, effective, delta: effective - player.overall }
}

export const describeAssessment = ({ base, position, multiplier, effective, delta }: Assessment) =>
    `Base OVR ${base} · ${position} fit ${Math.round(multiplier * 100)}% · Effective OVR ${effective}${delta ? ` (${delta})` : ''}`
