import { AUTO_PICK } from '../config/squadRules.js'
import type { Formation, FormationSlot } from '../data/formations.js'
import type { Attributes, Position } from '../types/player.js'
import { computeOverall } from '../utils/playerRating.js'
import { effectiveOverall, isRegisteredFit, positionFit, type Fit } from '../utils/positionFit.js'
import { solveAssignment } from '../utils/squadSelection.js'

// In-match formation planning: propose where each of the current eleven plays in a new formation, let the manager
// swap players, and describe the result. Pure functions; nothing here touches the live match until it is applied.

export interface LineupPlayer {
    id: string
    name: string
    number: number
    position: Position
    secondaryPositions: readonly Position[]
    attributes: Attributes
    goalkeeper: boolean
    /** Where the player plays now (position and squad-builder coordinates). */
    current: { position: Position; x: number; y: number } | null
}

/** slot id → player id */
export type Assignment = Record<string, string>

export const PLAN_TUNING = {
    /** Bonus for keeping a player in the position he already plays (stability between formations). */
    keepPosition: 3,
    /** Score for positions the squad builder never auto-picks (out of position): heavily discouraged, still possible. */
    excludedPenalty: 100,
    /** Outfield player in goal, or the keeper outfield: only as a last resort. */
    wrongRolePenalty: 1000
}

const assess = (player: LineupPlayer, position: Position) => {
    const fit = positionFit(player.position, position, player.secondaryPositions)
    const base = computeOverall(player.position, player.attributes)
    return { fit, base, effective: effectiveOverall(base, fit) }
}

const score = (player: LineupPlayer, slot: FormationSlot) => {
    if (player.goalkeeper !== (slot.position === 'GK')) return -PLAN_TUNING.wrongRolePenalty
    const { fit, effective } = assess(player, slot.position)
    const keep = player.current?.position === slot.position ? PLAN_TUNING.keepPosition : 0
    if (AUTO_PICK.excluded.includes(fit)) return effective - PLAN_TUNING.excludedPenalty + keep
    return effective + AUTO_PICK.fitBonus[fit] + keep
}

/** Best assignment of exactly these players to the formation's slots (every player once, every slot filled). */
export const proposeAssignment = (formation: Formation, players: readonly LineupPlayer[]): Assignment => {
    const ordered = [...players].sort((a, b) => a.id.localeCompare(b.id))
    const picks = solveAssignment(formation.slots.map((slot) => ordered.map((player) => score(player, slot))))
    const assignment: Assignment = {}
    const used = new Set<string>()
    formation.slots.forEach((slot, index) => {
        const column = picks[index]
        const player = column === null || column === undefined ? undefined : ordered[column]
        if (player) {
            assignment[slot.id] = player.id
            used.add(player.id)
        }
    })
    // Safety net: any slot the solver left empty takes a remaining player, so nobody is ever dropped.
    const spare = ordered.filter((player) => !used.has(player.id))
    formation.slots.forEach((slot) => {
        if (!assignment[slot.id] && spare.length) assignment[slot.id] = spare.shift()!.id
    })
    return assignment
}

/**
 * The arrangement on the pitch now, expressed as slots of `formation` (normally the formation in use): each player
 * takes the slot nearest the spot he currently holds. Used so an unchanged formation previews exactly as it is.
 */
export const currentAssignment = (formation: Formation, players: readonly LineupPlayer[]): Assignment => {
    if (players.some((player) => !player.current)) return proposeAssignment(formation, players)
    const ordered = [...players].sort((a, b) => a.id.localeCompare(b.id))
    const picks = solveAssignment(formation.slots.map((slot) => ordered.map((player) => {
        const spot = player.current!
        const distance = Math.hypot(spot.x - slot.x, spot.y - slot.y) + (spot.position === slot.position ? 0 : 50)
        return player.goalkeeper !== (slot.position === 'GK') ? -PLAN_TUNING.wrongRolePenalty : -distance
    })))
    const assignment: Assignment = {}
    formation.slots.forEach((slot, index) => {
        const column = picks[index]
        const player = column === null || column === undefined ? undefined : ordered[column]
        if (player) assignment[slot.id] = player.id
    })
    return isCompletePlan(formation, assignment, players) ? assignment : proposeAssignment(formation, players)
}

/** True when two assignments put the same players in the same slots. */
export const sameAssignment = (a: Assignment, b: Assignment) => {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    return [...keys].every((key) => a[key] === b[key])
}

/** Swaps the players of two slots. */
export const swapSlots = (assignment: Assignment, a: string, b: string): Assignment => ({ ...assignment, [a]: assignment[b]!, [b]: assignment[a]! })

export interface PlannedSlot {
    slot: FormationSlot
    player: LineupPlayer
    fit: Fit
    base: number
    effective: number
    /** The player's position before the change, or null if unchanged. */
    from: Position | null
}

export const describePlan = (formation: Formation, assignment: Assignment, players: readonly LineupPlayer[]): PlannedSlot[] => {
    const byId = new Map(players.map((player) => [player.id, player]))
    return formation.slots.flatMap((slot) => {
        const player = byId.get(assignment[slot.id] ?? '')
        if (!player) return []
        const { fit, base, effective } = assess(player, slot.position)
        return [{ slot, player, fit, base, effective, from: player.current && player.current.position !== slot.position ? player.current.position : null }]
    })
}

/** Players placed somewhere they are not registered for (natural or secondary position). */
export const suitabilityWarnings = (plan: readonly PlannedSlot[]) => plan.filter((item) => !isRegisteredFit(item.fit))

/** True when every player appears exactly once and every slot is filled. */
export const isCompletePlan = (formation: Formation, assignment: Assignment, players: readonly LineupPlayer[]) => {
    const ids = formation.slots.map((slot) => assignment[slot.id])
    return ids.every(Boolean) && new Set(ids).size === players.length && ids.length === players.length
}
