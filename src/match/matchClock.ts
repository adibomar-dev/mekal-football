import { SIM_CONFIG } from '../simulation/config.js'

// Display helpers for the match screen clock. Match time is playback seconds from kick-off (0 → match length).

export const MATCH_LENGTH = SIM_CONFIG.matchLengthSeconds

/** "36:12" from playback seconds. */
export const formatMatchTime = (seconds: number) => {
    const whole = Math.max(0, Math.floor(seconds))
    return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`
}

/** Fraction of the match played, 0–1. */
export const matchFraction = (seconds: number) => Math.min(1, Math.max(0, seconds / MATCH_LENGTH))
