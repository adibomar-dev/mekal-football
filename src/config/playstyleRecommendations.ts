import type { Position } from '@/types/player'

// Display-only suggestions per primary position. Eligibility, requirements and costs still come from the build rules.
const FULL_BACK = ['speedster', 'pinpoint-crosser', 'interceptor', 'relentless-press', 'engine', 'quick-burst']
const WIDE = ['speedster', 'quick-burst', 'trickster', 'pinpoint-crosser', 'trivela', 'close-control']

export const RECOMMENDED_PLAYSTYLES: Record<Position, readonly string[]> = {
    GK: ['safe-hands', 'quick-reflexes', 'sweeper-keeper', 'penalty-stopper'],
    CB: ['the-wall', 'last-man', 'interceptor', 'ball-winner', 'aerial-threat', 'long-ball-specialist'],
    LB: FULL_BACK,
    RB: FULL_BACK,
    LWB: FULL_BACK,
    RWB: FULL_BACK,
    CDM: ['ball-winner', 'interceptor', 'press-resistant', 'long-ball-specialist', 'engine', 'enforcer'],
    CM: ['playmaker', 'maestro', 'press-resistant', 'engine', 'through-ball-specialist', 'long-shot-specialist'],
    CAM: ['playmaker', 'through-ball-specialist', 'trickster', 'close-control', 'long-shot-specialist', 'free-kick-specialist'],
    LM: WIDE,
    RM: WIDE,
    LW: WIDE,
    RW: WIDE,
    CF: ['clinical-finisher', 'playmaker', 'close-control', 'long-shot-specialist', 'trickster', 'penalty-taker'],
    ST: ['clinical-finisher', 'fox-in-the-box', 'aerial-threat', 'acrobatic-finisher', 'quick-burst', 'penalty-taker']
}
