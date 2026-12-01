// Off-ball positioning and team roles. Formation slots are references: the team shape slides, compresses and
// stretches around them with the ball and the phase of play.

export const POSITIONING = {
    /** Seconds between team role assignments (who presses, supports, runs, marks). */
    assignInterval: 0.2,
    /** A team counts as being in transition for this long after possession changes. s */
    transitionTime: 3,
    /** With nobody in control for this long, possession is "contested". s */
    contestedAfter: 1.2,

    shape: {
        /** Distance from the back line to the front line. m */
        attackingSpan: 40,
        defendingSpan: 26,
        /** Share of the pitch width the outfield players spread over (before tactic width). */
        attackingWidth: 0.86,
        defendingWidth: 0.55,
        /** How far the block shifts towards the ball sideways (0 = not at all, 1 = fully). */
        attackingBallShift: 0.15,
        defendingBallShift: 0.4,
        /** Back-line height: ball progress minus behindBall, kept within [min, max] from the own goal line. m */
        attackingLine: { behindBall: 34, min: 22, max: 56 },
        defendingLine: { behindBall: 19, min: 11, max: 42 }
    },

    goalkeeper: {
        /** Depth off the goal line at ideal positioning, from ball far away to ball close. m */
        depth: [9, 3] as [number, number],
        /** The keeper only steps forward when the ball is within this distance. m */
        activeDistance: 40
    },

    support: {
        /** Teammates near the ball who look for a passing angle. */
        maxSupporters: 2,
        /** Distances from the carrier at which support spots are tried. m */
        radii: [10, 15, 20],
        /** Angles relative to the attack direction. degrees */
        angles: [-140, -90, -45, -15, 15, 45, 90, 140],
        /** Value lost per metre away from the player's own reference position. */
        referencePull: 0.0012,
        /** Bonus for keeping the previous support spot (stops flip-flopping). */
        hysteresis: 0.004
    },

    runs: {
        /** Forward runners at once, by mentality. */
        maxRunners: { defensive: 1, balanced: 1, attacking: 2 },
        /** Runs start only when the ball is at least this far up the pitch (fraction of length). */
        minBallProgress: 0.4,
        /** Runs aim this far beyond the opponents' last line. m */
        depth: 12,
        /** Without a run, attackers stay this far on the own side of the opponents' last line. m */
        lineMargin: 1,
        /** How long a run is committed to. s */
        commit: [2.2, 3.4] as [number, number]
    },

    pressing: {
        /** At most this many defenders engage the ball at once (presser + cover). */
        maxEngaged: 2,
        /** Within this distance of the own goal more defenders close the carrier down. m */
        dangerZone: 32,
        dangerEngaged: 3,
        /** The keeper comes out to smother a carrier this close to goal when no defender is goal-side. m */
        keeperRush: 13,
        /** Penalty in seconds per metre between a defender's reference position and the ball (keeps shape). */
        responsibility: 0.03,
        /** The presser approaches to this distance goal-side of the carrier. m */
        goalSideOffset: 0.9,
        /** The cover player sits this far behind the presser on the carrier–goal line. m */
        coverDistance: 7
    },

    marking: {
        /** A defender only marks attackers within this distance of his reference position. m */
        radius: 15
    },

    /** Urgency for walking back into shape: distances above `far` jog, above `sprint` sprint. m */
    urgency: { near: 0.25, far: 8, sprint: 22 }
}

export type PositioningConfig = typeof POSITIONING
