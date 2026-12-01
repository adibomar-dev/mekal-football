// Player locomotion and stamina. Per-player top speed, acceleration and turn rate come from attributes
// (config/attributes.ts); the values here shape how those capabilities are used.

export const MOVEMENT = {
    /** Urgency at or above this means the player sprints (uses full top speed). Urgency is 0–1. */
    sprintUrgency: 0.75,
    /** Speed cap at urgency just below sprint, as a fraction of top speed. Lower urgency scales down to walkFraction. */
    jogFraction: 0.62,
    walkFraction: 0.28,
    /** Acceleration fades as speed approaches top speed: a = accel × (1 − falloff × speed/top). 0–1. */
    accelerationFalloff: 0.6,
    /** Braking is this many times stronger than acceleration. Higher = sharper stops. */
    decelerationFactor: 1.7,
    /** Within this distance of the target a player counts as arrived and stops. m */
    arriveRadius: 0.35,
    /**
     * Turn rate falls with speed: rate / (1 + speed / turnSpeedScale). m/s.
     * Lower values make fast runners take wider turns.
     */
    turnSpeedScale: 3.5,
    /** Below this speed a player can turn on the spot freely. m/s */
    pivotSpeed: 1.2,
    /** Speed kept per radian of direction change sharper than the turn allows (0–1). Models braking into a turn. */
    turnBrake: 0.55,
    /** Turn rate multiplier while carrying the ball. */
    carryTurnFactor: 0.8,
    /** Carriers slow down for close control when an opponent is within `radius` m: up to `slowdown` of their speed. */
    carryPressure: { radius: 3.5, slowdown: 0.35 },
    /** Standing players rotate to face the ball at this rate. rad/s */
    facingRate: 7,
    /** Players closer than this push apart (same-team pairs push harder). m */
    separationRadius: 1.4,
    /** Maximum push velocity from separation. m/s */
    separationStrength: 2.2,
    /** Movement targets are kept at least this far inside the lines, so players do not run into boundaries. m */
    boundaryMargin: 0.8,
    stamina: {
        /** Drain per second at rest (0–1 stamina units). */
        baseDrain: 0.00002,
        /** Extra drain per second at full sprint; scales with (speed / top speed)³. */
        effortDrain: 0.00062,
        /** Recovery per second while walking slower than the walk fraction. */
        recovery: 0.00022,
        /** Top speed lost at zero stamina, as a fraction. */
        fatigueSpeedLoss: 0.22,
        /** Acceleration lost at zero stamina, as a fraction. */
        fatigueAccelerationLoss: 0.3,
        /** Stamina recovered at half-time (0–1). */
        halfTimeRecovery: 0.12,
        /** Stamina never drops below this. */
        floor: 0.25
    }
}

export type MovementConfig = typeof MOVEMENT
