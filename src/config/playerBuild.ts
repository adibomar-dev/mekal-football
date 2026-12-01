export type PlaystyleTier = 'situational' | 'standard' | 'highImpact'

export interface AttributePriceBand {
    from: number
    to: number
    cost: number
}

export interface PlayerBuildConfig {
    version: number
    initialPoints: number
    minimumAttribute: number
    maximumAttribute: number
    maximumPlaystyles: number
    maximumSecondaryPositions: number
    invitationDurationHours: number
    attributePricing: AttributePriceBand[]
    playstylePricing: Record<PlaystyleTier, number>
}

export const PLAYER_BUILD_CONFIGS: Record<number, PlayerBuildConfig> = {
    1: {
        version: 1,
        initialPoints: 500,
        minimumAttribute: 40,
        maximumAttribute: 99,
        maximumPlaystyles: 6,
        maximumSecondaryPositions: 2,
        invitationDurationHours: 24,
        attributePricing: [
            { from: 40, to: 70, cost: 1 },
            { from: 70, to: 80, cost: 2 },
            { from: 80, to: 90, cost: 3 },
            { from: 90, to: 99, cost: 5 }
        ],
        playstylePricing: { situational: 25, standard: 40, highImpact: 60 }
    }
}

export const CURRENT_BUILD_VERSION = 1

export const getBuildConfig = (version: number = CURRENT_BUILD_VERSION) => {
    const config = PLAYER_BUILD_CONFIGS[version]
    if (!config) throw new Error(`Unknown player build version: ${version}`)
    return config
}

/** Name length limits, shared by the creator form and server validation. */
export const NAME_LIMITS = { fullName: 80, displayName: 20, minimum: 2 }

export const PHOTO_RULES = {
    maxBytes: 3 * 1024 * 1024,
    minWidth: 300,
    minHeight: 300,
    maxDimension: 6000,
    outputHeight: 1400,
    formats: ['jpeg', 'png', 'webp'] as const
}
