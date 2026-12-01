// Ball physics and kick execution. Units: metres, seconds, radians.

export const BALL = {
    gravity: 9.81,
    /** Horizontal speed lost per second in the air, as a fraction. */
    airDrag: 0.06,
    /** Constant rolling deceleration on grass. m/s² */
    rollDeceleration: 2.4,
    /** Vertical speed kept after a bounce (0–1). */
    bounceRestitution: 0.42,
    /** Horizontal speed kept after a bounce (0–1). */
    bounceRetention: 0.55,
    /** Below this vertical speed a bounce ends and the ball rolls. m/s */
    bounceStop: 1.1,
    /** A free ball slower than this is "loose" rather than "in flight". m/s */
    looseSpeed: 2.2,

    /** Distance from a player's centre at which the ball can be played with the feet. m */
    controlRadius: 0.95,
    /** Ball heights the feet can play (m). Up to chestHeight it can still be controlled, with a penalty. */
    footHeight: 0.6,
    chestHeight: 1.6,
    /** Highest ball an average player can head standing; PHY adds jump reach. m */
    headHeight: 2.15,
    /** Carried ball sits this far in front of the carrier, from walking to sprinting. m */
    carryOffset: [0.45, 1.05] as [number, number],
    /** A controlled ball moves to its carry spot at most this fast (on top of the carrier's speed). m/s */
    gatherSpeed: 14,

    pass: {
        /** Ball speed a pass should arrive at the receiver's feet. m/s */
        arrivalSpeed: 6.5,
        /** Through balls arrive slower so they hold up in space. m/s */
        throughArrivalSpeed: 3,
        maxGroundSpeed: 25,
        minGroundSpeed: 7,
        /** Lofted passes: flight time = distance / loftSpeed, kept within loftFlight. */
        loftSpeed: 21,
        loftFlight: [0.9, 2.3] as [number, number],
        /** Crosses arrive at this height so they can be headed. m */
        crossArrivalHeight: 1.7,
        /** Angular error grows with distance: × (1 + distance / errorDistanceScale). m */
        errorDistanceScale: 35,
        /** Angular error multiplier at full pressure (nearest opponent touching). */
        pressureError: 0.9,
        /** Lofted balls are less accurate than ground passes. */
        loftErrorFactor: 1.35,
        /** Distance error relative to angular error. */
        lengthErrorFactor: 0.7,
        /** Throw-ins: speed cap and loft. m/s */
        throwSpeed: 15
    },

    shot: {
        /** Shots aim this far inside a post. m */
        postInset: 0.55,
        /** Shot height aimed between these values at the goal line. m */
        aimHeight: [0.25, 1.9] as [number, number],
        /** Angular error multiplier at full pressure. */
        pressureError: 0.8,
        /** Highest upward speed a shot leaves the foot with (stops point-blank shots from rocketing upwards). m/s */
        maxRise: 5,
        /** Height error at the goal line = angular error × distance × heightError. Higher = more shots over the bar. */
        heightError: 0.8,
        /** Headers: speed and angular error multiplier versus a kicked shot. */
        headerSpeed: 14,
        headerErrorFactor: 1.6
    },

    /** Kicker cannot touch the ball again for this long after a pass or shot. s */
    kickRecovery: 0.35,
    /** Deflections keep this fraction of speed and turn by up to this many radians. */
    deflection: { retention: 0.45, spread: 1.0 }
}

export type BallConfig = typeof BALL
