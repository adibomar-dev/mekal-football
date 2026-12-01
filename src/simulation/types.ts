import type { Attributes, Position } from '../types/player.js'

export type Side = 'home' | 'away'

export interface SimPlayerInput {
    id: string
    name: string
    number: number
    position: Position
    slotPosition: Position
    /** Formation slot in squad-builder coordinates: x 0–100 left → right, y 0–100 attacking end → own goal. */
    slotX: number
    slotY: number
    attributes: Attributes
    fitMultiplier: number
    playstyles: string[]
    heightCm: number | null
    guest: boolean
    secondaryPositions?: Position[]
    preferredFoot?: 'left' | 'right' | 'both'
}

export interface SimSideInput {
    name: string
    formation: string
    style: 'balanced' | 'possession' | 'direct' | 'counter' | 'low_block' | 'high_press'
    starters: SimPlayerInput[]
    bench: SimPlayerInput[]
    captainId: string | null
}

export interface PlaystyleActivation {
    time: number
    playerId: string
    playstyle: string
    hook: string
}
