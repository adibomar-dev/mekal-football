// App-level match settings. Gameplay tuning lives in src/matchcore/config.
export const SIM_CONFIG = {
    guestOverall: 60,
    matchLengthSeconds: 5400,
    /** Engine frames sent to the renderer per second of match time (simulation itself runs at 20 Hz). */
    frameSeconds: 0.2,
    benchSize: 7
} as const

export const randomSeed = () => Math.floor(Math.random() * 2 ** 31)
