// Pitch geometry, clock and match lifecycle timing. Units: metres and seconds.

export const RULES = {
    pitch: {
        length: 105,
        width: 68,
        /** Distance between the posts. */
        goalWidth: 7.32,
        /** Height of the crossbar. A ball crossing the line above it is a miss. */
        crossbar: 2.44,
        /** How far a scored ball travels into the net before it stops. */
        goalDepth: 1.8,
        penaltyAreaDepth: 16.5,
        penaltyAreaWidth: 40.32,
        goalAreaDepth: 5.5,
        /** Opponents keep this distance from a restart (centre circle radius). */
        restartDistance: 9.15,
        /** Players may run this far beyond the lines (run-off area). */
        runOff: 1.5
    },
    /** Fixed simulation step. 0.05 s = 20 Hz. Decisions and rendering run on their own cadences. */
    timestep: 0.05,
    /** Length of one half without added time. 2700 s = 45 minutes. */
    halfLength: 2700,
    /**
     * The ball rests in the net this long before players walk back for the kick-off. s
     * Stoppages keep the ball out of play for roughly a third of the match, as in real football; shorter values
     * pack more contests into each match minute (and widen gaps between unequal teams).
     */
    goalCelebration: 15,
    /** After the ball leaves the pitch it rolls on for this long before the restart is set up. s */
    deadBallPause: 3,
    /** Minimum set-up time per restart before the taker may play the ball. s */
    restartMinPrep: { kickoff: 8, throw_in: 7, goal_kick: 12, corner: 15 },
    /**
     * If the taker still has not reached the ball after this long, the taker is placed at the ball. s
     * This is the only teleport in open play and is marked as a discontinuity for the renderer. Keep it above every restartMinPrep.
     */
    restartMaxPrep: 25,
    /** Same limit for walking back to kick-off positions after a goal. Stragglers are placed (marked discontinuity). s */
    kickoffMaxPrep: 30,
    /** A player counts as "in position" for a restart within this distance of the target. */
    arriveTolerance: 1.2,
    /** A goalkeeper holding the ball releases it after a random time in this range (s). */
    keeperHold: [1.5, 3.5] as [number, number]
}

export type RulesConfig = typeof RULES
