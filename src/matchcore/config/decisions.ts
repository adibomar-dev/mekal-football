// Ball-carrier decision-making. Every option is scored as an expected value in "goal probability" units:
// how likely this possession ends in a goal after the action, minus the cost of losing the ball.
// The carrier then picks among the best options with a softmax, so good options win most of the time
// without play becoming identical every time.

export const DECISIONS = {
    /**
     * Seconds between carrier re-evaluations (random within the range). Shorter = more actions per minute,
     * which also compounds rating differences over more contests.
     */
    carrierInterval: [0.5, 0.85] as [number, number],
    /** After gaining control the carrier settles this long before deciding, unless an opponent is within interruptRadius. s */
    receiveSettle: 0.5,
    /** A dribble is kept for this long unless circumstances change. s */
    dribbleCommit: [0.9, 1.4] as [number, number],
    /** An opponent this close to the carrier interrupts a commitment and forces a new decision. m */
    interruptRadius: 2.4,
    /** A pressed carrier (dribbling, holding or just settled) may decide this much earlier than scheduled. s */
    pressedEarlyDecision: 0.35,
    /** Softmax temperature in value units. Lower = more predictable, higher = more varied (and more mistakes). */
    temperature: 0.006,
    /** Only the best N options take part in the softmax. */
    maxOptions: 6,

    /** Positional value V = base + progress·(progress/length)² + chance·xG(position). */
    value: { base: 0.006, progress: 0.06, chance: 0.18 },
    /** Losing the ball costs base + weight·(opponent's value at that spot). */
    turnover: { base: 0.012, weight: 0.85 },

    /**
     * Expected-goals model: logistic(intercept + angle·visibleAngle + distance·metres), then reduced by
     * blockers in the shooting cone, pressure on the shooter and how well the keeper covers the goal.
     */
    xg: {
        intercept: 0.1,
        angle: 1.2,
        distance: -0.156,
        /** Multiplier per outfield opponent inside the shooting cone. */
        blockerFactor: 0.6,
        /** Multiplier at full pressure (opponent touching the shooter). */
        pressureFactor: 0.55,
        /** Multiplier when the keeper perfectly covers the goal. */
        keeperFactor: 0.6,
        /** Headers are harder to place. */
        headerFactor: 0.55
    },

    shooting: {
        /** Shots are only considered inside this distance from the goal centre. m */
        maxDistance: 30,
        /** Shots from narrower visible goal angles are not considered. rad */
        minAngle: 0.18,
        /** Extra value added to shooting (positive = shoot more). */
        bias: 0
    },

    passing: {
        /** Teammates closer than this are not pass options. m */
        minDistance: 5,
        /** Points checked along a pass when estimating interception risk. */
        laneSamples: 7,
        /** Converts the time margin (opponent arrival − ball arrival) into a risk via logistic(−margin / scale). s */
        riskScale: 0.22,
        /** Opponents within this distance of the receiver reduce the value of the pass. m */
        spaceRadius: 6,
        /** Value lost when an opponent is on top of the receiver. */
        spacePenalty: 0.03,
        /** Passes longer than this are played in the air. m */
        loftDistance: 30,
        /** Through balls are aimed this far ahead of a running teammate (scaled by the runner's speed). s of run */
        throughLead: [0.9, 1.8] as [number, number],
        /** Runners must be moving forward at least this fast to be through-ball targets. m/s */
        throughMinSpeed: 3,
        /** Through balls are aimed at least this far from the goal line and touchlines, so they do not roll out. m */
        throughMargin: { goalLine: 8, touchline: 4 },
        /** Crosses are considered from wide positions this close to the goal line. m */
        crossZone: { maxDistanceFromGoalLine: 26, minWidthFromCentre: 11 }
    },

    dribbling: {
        /** Length of the dribble path evaluated per direction. m */
        step: 6,
        /** Directions relative to straight at goal. degrees */
        directions: [-90, -55, -25, 0, 25, 55, 90],
        /** Converts time margin into dribble loss risk. s */
        riskScale: 0.35,
        /** Value lost for dribbling towards a touchline or goal line within this distance. m */
        boundaryDistance: 5,
        boundaryPenalty: 0.02
    },

    hold: {
        /** Holding is risky when an opponent is this close. m */
        pressureRadius: 4,
        /** Base risk of keeping the ball when an opponent is touching the carrier. */
        maxRisk: 0.45
    },

    clearance: {
        /** Clearing is only an option within this distance of the own goal line. m */
        ownZone: 30,
        /** Minimum pressure (0–1) before a clearance is considered. */
        minPressure: 0.45,
        /** Clearances are kicked this far upfield. m */
        length: 42
    },

    /** Execution of physical contests: receiving, tackling, intercepting, blocking, saving. */
    contests: {
        /** After any attempt to play the ball (won or not) a player waits this long before trying again. s */
        retryDelay: 0.35,
        /** Ball speed relative to the player above which first touch gets harder; zero chance at +softness. m/s */
        controlSpeedComfort: 12,
        controlSpeedSoftness: 32,
        /** First-touch multiplier for balls between foot and chest height. */
        chestControlFactor: 0.8,
        /** First-touch multiplier at full pressure. */
        pressureControlFactor: 0.85,
        /** A defender this close to the ball can tackle. m */
        tackleRange: 1.7,
        /** Seconds between tackle attempts by the same defender. */
        tackleCooldown: 0.8,
        /** A defender only commits to a tackle with at least this success chance (otherwise jockeys)… */
        tackleThreshold: 0.4,
        /** …unless the carrier is this close to the defender's goal. m */
        desperationDistance: 25,
        /** Success multiplier for tackles from beside or behind the carrier. */
        behindFactor: 0.6,
        /** Success change per unit of strength difference (PHY). */
        strengthWeight: 0.15,
        /** Off-balance time for a defender who misses, and for a carrier who is tackled. s */
        missRecovery: 0.5,
        tackledRecovery: 0.45,
        /** Speed of the ball poked loose by a tackle. m/s */
        pokeSpeed: [3, 6] as [number, number],
        /** Interceptions: harder for fast balls (−1 per `speedSoftness` m/s above `speedComfort`). */
        interceptSpeedComfort: 12,
        interceptSpeedSoftness: 30,
        /** Share of successful interceptions of fast balls that are only deflections. */
        deflectShare: 0.45,
        /** Outfield shot blocks: chance at the centre of the body, from DEF via the interception skill. */
        blockFactor: 0.7,
        /** Keeper: hand reach standing, time before a full dive is possible, and stretch penalty. */
        keeperBodyReach: 1.1,
        keeperDiveDelay: [0.1, 0.35] as [number, number],
        keeperStretchPenalty: 0.35,
        /** Keeper saves get harder above this shot speed. m/s */
        keeperSpeedComfort: 18,
        keeperSpeedSoftness: 60
    }
}

export type DecisionsConfig = typeof DECISIONS
