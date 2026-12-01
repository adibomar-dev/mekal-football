import { Player as EnginePlayer, Position as EnginePosition, Team as EngineTeam, type PlayerAttributes } from '@bleckert/football-simulator'
import type { Position } from '../../types/player.js'
import { SIM_CALIBRATION } from '../config.js'
import type { SimPlayerInput, SimSideInput } from '../types.js'

const toScale = (value: number) => Math.min(20, Math.max(1, Math.round(1 + ((value - SIM_CALIBRATION.attributeFloor) * 19) / (99 - SIM_CALIBRATION.attributeFloor))))
const avg = (...values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

const lane = (x: number) => (x < 42 ? 'left' : x > 58 ? 'right' : 'centre')

export const toEnginePosition = (position: Position, slotX: number): EnginePosition => {
    const side = lane(slotX)
    switch (position) {
        case 'GK': return EnginePosition.GK
        case 'CB': return side === 'left' ? EnginePosition.LCB : side === 'right' ? EnginePosition.RCB : EnginePosition.CB
        case 'LB': return EnginePosition.LB
        case 'RB': return EnginePosition.RB
        case 'LWB': return EnginePosition.LWB
        case 'RWB': return EnginePosition.RWB
        case 'CDM': return side === 'left' ? EnginePosition.LDM : side === 'right' ? EnginePosition.RDM : EnginePosition.DM
        case 'CM': return side === 'left' ? EnginePosition.LCM : side === 'right' ? EnginePosition.RCM : EnginePosition.CM
        case 'CAM': return side === 'left' ? EnginePosition.LCOM : side === 'right' ? EnginePosition.RCOM : EnginePosition.COM
        case 'LM': return EnginePosition.LM
        case 'RM': return EnginePosition.RM
        case 'LW': return EnginePosition.LW
        case 'RW': return EnginePosition.RW
        case 'CF': return EnginePosition.CF
        case 'ST': return EnginePosition.ST
    }
}

export const toEngineAttributes = (input: Pick<SimPlayerInput, 'attributes' | 'position' | 'fitMultiplier'>): PlayerAttributes => {
    const m = input.fitMultiplier
    const s = (value: number) => toScale(value * m)
    const { pac, sho, pas, dri, def, phy } = input.attributes
    if (input.position === 'GK') {
        const div = pac, han = sho, kic = pas, ref = dri, spd = def, pos = phy
        const overall = avg(div, han, kic, ref, spd, pos)
        return {
            aggression: 8, anticipation: s(pos), bravery: s(avg(div, pos)), composure: s(avg(han, pos)), concentration: s(pos), decisions: s(overall), determination: s(overall), flair: 6, leadership: s(overall), offTheBall: 5, positioning: s(pos), teamwork: s(overall), vision: s(kic), workRate: s(overall),
            acceleration: s(spd), agility: s(div), balance: s(div), jumpingReach: s(div), naturalFitness: s(overall), pace: s(spd), stamina: s(overall), strength: s(pos),
            corners: 4, crossing: 4, dribbling: 5, finishing: 3, firstTouch: s(kic), freeKickTaking: 5, heading: 5, longShots: 3, longThrows: 5, marking: 5, passing: s(kic), penaltyTaking: 6, tackling: 4, technique: s(kic),
            aerialReach: s(avg(han, pos)), commandOfArea: s(pos), communication: s(pos), eccentricity: 8, handling: s(han), oneOnOnes: s(avg(div, ref)), reflexes: s(ref), rushingOut: s(spd), tendencyToPunch: 8, throwing: s(kic)
        }
    }
    const overall = avg(pac, sho, pas, dri, def, phy)
    return {
        aggression: s(phy), anticipation: s(def), bravery: s(phy), composure: s(avg(sho, pas)), concentration: s(def), decisions: s(overall), determination: s(overall), flair: s(dri), leadership: s(overall), offTheBall: s(avg(pac, sho)), positioning: s(def), teamwork: s(overall), vision: s(pas), workRate: s(phy),
        acceleration: s(pac), agility: s(dri), balance: s(dri), jumpingReach: s(phy), naturalFitness: s(phy), pace: s(pac), stamina: s(phy), strength: s(phy),
        corners: s(pas), crossing: s(pas), dribbling: s(dri), finishing: s(sho), firstTouch: s(avg(dri, pas)), freeKickTaking: s(pas), heading: s(avg(phy, sho)), longShots: s(sho), longThrows: s(phy), marking: s(def), passing: s(pas), penaltyTaking: s(sho), tackling: s(def), technique: s(avg(pas, dri)),
        aerialReach: 3, commandOfArea: 3, communication: 3, eccentricity: 3, handling: 3, oneOnOnes: 3, reflexes: 3, rushingOut: 3, tendencyToPunch: 3, throwing: 3
    }
}

export interface BuiltTeam {
    team: EngineTeam
    lookup: WeakMap<EnginePlayer, SimPlayerInput>
}

const toEnginePlayer = (input: SimPlayerInput, position: EnginePosition) =>
    new EnginePlayer({ name: input.name, number: input.number }, { height: input.heightCm ?? 176, weight: 74 }, toEngineAttributes(input), position)

export const buildEngineTeam = (side: SimSideInput, home: boolean): BuiltTeam => {
    const lookup = new WeakMap<EnginePlayer, SimPlayerInput>()
    const starters = side.starters.map((input) => {
        const player = toEnginePlayer(input, toEnginePosition(input.slotPosition, input.slotX))
        lookup.set(player, input)
        return player
    })
    const bench = side.bench.slice(0, SIM_CALIBRATION.benchSize).map((input) => {
        const player = toEnginePlayer({ ...input, fitMultiplier: 1 }, toEnginePosition(input.position, 50))
        lookup.set(player, input)
        return player
    })
    return { team: new EngineTeam(home, side.name, [...starters, ...bench]), lookup }
}
