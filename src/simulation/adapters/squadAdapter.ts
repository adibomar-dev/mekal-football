import type { Formation } from '../../data/formations.js'
import type { Attribute, Attributes, Player, Position } from '../../types/player.js'
import { computeOverall } from '../../utils/playerRating.js'
import type { LineupEntry } from '../../utils/squadAnalysis.js'
import { SIM_CONFIG } from '../config.js'
import type { SimPlayerInput, SimSideInput } from '../types.js'

const ATTRIBUTE_SHAPE: Record<Position, Attributes> = {
    GK: { pac: 2, sho: 2, pas: -6, dri: 2, def: -4, phy: 2 },
    CB: { pac: -4, sho: -18, pas: -6, dri: -10, def: 8, phy: 6 },
    LB: { pac: 6, sho: -16, pas: -2, dri: -4, def: 4, phy: 0 },
    RB: { pac: 6, sho: -16, pas: -2, dri: -4, def: 4, phy: 0 },
    LWB: { pac: 6, sho: -12, pas: 0, dri: 0, def: 2, phy: -2 },
    RWB: { pac: 6, sho: -12, pas: 0, dri: 0, def: 2, phy: -2 },
    CDM: { pac: -8, sho: -10, pas: 2, dri: -4, def: 6, phy: 4 },
    CM: { pac: -4, sho: -4, pas: 6, dri: 2, def: -4, phy: -2 },
    CAM: { pac: -2, sho: 2, pas: 6, dri: 6, def: -22, phy: -10 },
    LM: { pac: 6, sho: -4, pas: 2, dri: 4, def: -14, phy: -8 },
    RM: { pac: 6, sho: -4, pas: 2, dri: 4, def: -14, phy: -8 },
    LW: { pac: 6, sho: 0, pas: -2, dri: 6, def: -26, phy: -10 },
    RW: { pac: 6, sho: 0, pas: -2, dri: 6, def: -26, phy: -10 },
    CF: { pac: 0, sho: 6, pas: 0, dri: 4, def: -26, phy: -4 },
    ST: { pac: 2, sho: 8, pas: -8, dri: 0, def: -28, phy: 2 }
}

const KEYS: Attribute[] = ['pac', 'sho', 'pas', 'dri', 'def', 'phy']

export const profileAttributes = (position: Position, target: number, tilt: Partial<Attributes> = {}): Attributes => {
    let offset = target
    let best = { gap: Infinity, attributes: {} as Attributes }
    for (let step = 0; step < 12; step += 1) {
        const attributes = Object.fromEntries(KEYS.map((key) => [key, Math.min(99, Math.max(30, Math.round(offset + ATTRIBUTE_SHAPE[position][key] + (tilt[key] ?? 0))))])) as Attributes
        const gap = target - computeOverall(position, attributes)
        if (Math.abs(gap) < Math.abs(best.gap)) best = { gap, attributes }
        if (gap === 0) break
        offset += Math.sign(gap) * Math.max(1, Math.abs(gap) - step)
    }
    return best.attributes
}

export const guestPlayer = (slotId: string, position: Position, slotX: number, slotY: number, number: number): SimPlayerInput => ({
    id: `guest-${slotId}`,
    name: `Guest ${position}`,
    number,
    position,
    slotPosition: position,
    slotX,
    slotY,
    attributes: profileAttributes(position, SIM_CONFIG.guestOverall),
    fitMultiplier: 1,
    playstyles: [],
    heightCm: null,
    guest: true
})

const fromPlayer = (player: Player, slotPosition: Position, slotX: number, slotY: number, fitMultiplier: number): SimPlayerInput => ({
    id: player.id,
    name: player.name,
    number: player.shirtNumber ?? 0,
    position: player.position,
    slotPosition,
    slotX,
    slotY,
    attributes: { ...player.attributes },
    fitMultiplier,
    playstyles: [...player.traits],
    heightCm: player.profile.heightCm,
    guest: false,
    secondaryPositions: [...player.profile.secondaryPositions],
    preferredFoot: player.preferredFoot
})

export const buildMekalSide = ({ formation, entries, bench, captainId }: { formation: Formation; entries: LineupEntry[]; bench: Player[]; captainId: string | null }): SimSideInput => {
    const used = new Set(entries.flatMap((entry) => (entry.player?.shirtNumber ? [entry.player.shirtNumber] : [])))
    let guestNumber = 40
    const nextNumber = () => {
        while (used.has(guestNumber)) guestNumber += 1
        used.add(guestNumber)
        return guestNumber
    }
    return {
        name: 'Mekal FC',
        formation: formation.id,
        style: 'balanced',
        starters: entries.map(({ slot, player, assessment }) =>
            player ? fromPlayer(player, slot.position, slot.x, slot.y, assessment?.multiplier ?? 1) : guestPlayer(slot.id, slot.position, slot.x, slot.y, nextNumber())
        ),
        bench: bench.map((player) => fromPlayer(player, player.position, 50, 50, 1)),
        captainId
    }
}
