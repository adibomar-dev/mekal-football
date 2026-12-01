// How Mekal attributes (40–99 scale, after the position-fit multiplier) become physical and technical capabilities.
// Each attribute is normalised to a 0–1 skill: (rating − ratingFloor) / (ratingCeiling − ratingFloor).
// The skill is then compressed towards the pivot rating by its capability group's spread (see `scaling`).
// Every range is [value at skill 0, value at skill 1]; decreasing ranges mean "lower is better".
// Every capability listed here is read by the simulation — see README "Attribute mappings".

type Range = [number, number]

export type CapabilityGroup = 'physical' | 'technique' | 'decision' | 'goalkeeper'

export const ATTRIBUTES = {
    ratingFloor: 40,
    ratingCeiling: 99,

    /**
     * Rating differences act in many contests per match, so even moderate per-contest edges compound into lopsided
     * results. Each capability's skill is pulled towards the pivot rating: skill' = pivot + (skill − pivot) × spread.
     * spread 1 = the full range below; 0.5 = half the difference between two players. A player at the pivot is unchanged.
     * Physical capabilities keep more spread so pace differences stay clearly visible.
     */
    scaling: {
        pivotRating: 62,
        spread: { physical: 0.75, technique: 0.5, decision: 0.5, goalkeeper: 0.5 } as Record<CapabilityGroup, number>
    },

    outfield: {
        /** PAC → maximum running speed. m/s */
        topSpeed: [6.6, 9.1] as Range,
        /** PAC → acceleration from standing. m/s² */
        acceleration: [3.3, 5.8] as Range,
        /** DRI → turn rate at low speed. rad/s */
        turnRate: [3.8, 7.2] as Range,
        /** DRI → top speed while carrying the ball, as a fraction of top speed. */
        carrySpeed: [0.78, 0.93] as Range,
        /** DRI → probability of a clean first touch on an ideal ball. */
        firstTouch: [0.76, 0.97] as Range,
        /** DRI → reduction of tackle success and dribble loss risk. 0–1 */
        pressResistance: [0, 0.32] as Range,
        /** PAS → pass direction error (standard deviation). rad */
        passError: [0.085, 0.022] as Range,
        /** PAS → how strongly through balls and progressive passes are valued (creative evaluation). */
        vision: [0.8, 1.15] as Range,
        /** PAS → longest pass the player considers. m */
        passRange: [28, 50] as Range,
        /** SHO → shot direction error. rad */
        shotError: [0.2, 0.085] as Range,
        /** SHO → shot speed. m/s */
        shotSpeed: [20, 30] as Range,
        /** SHO → confidence: multiplier on the chance value the player perceives. */
        shotConfidence: [0.8, 1.15] as Range,
        /** DEF → base tackle success against an average carrier. */
        tackle: [0.3, 0.62] as Range,
        /** DEF → probability of cutting out a reachable pass. */
        intercept: [0.3, 0.78] as Range,
        /** DEF → reaction delay when reading play (anticipation). s */
        reaction: [0.42, 0.18] as Range,
        /** DEF → how tightly a marker stands off an attacker. m */
        markingDistance: [3.4, 1.4] as Range,
        /** PHY → strength in tackles and shielding. 0–1 */
        strength: [0, 1] as Range,
        /** PHY → stamina drain multiplier. */
        staminaDrain: [1.35, 0.72] as Range,
        /** PHY → extra jumping reach for headers. m */
        jumpReach: [0, 0.45] as Range
    },

    // Goalkeepers store DIV, HAN, KIC, REF, SPD, POS in the pac, sho, pas, dri, def, phy slots.
    goalkeeper: {
        /** SPD → top speed and acceleration. */
        topSpeed: [5.8, 7.4] as Range,
        acceleration: [3.0, 4.8] as Range,
        /** DIV → extra reach when diving. m */
        diveReach: [1.3, 2.6] as Range,
        /** DIV → lateral dive speed. m/s */
        diveSpeed: [4.2, 6.4] as Range,
        /** HAN → probability a save is held rather than parried. */
        handling: [0.3, 0.85] as Range,
        /** REF → base probability of stopping a reachable shot. */
        reflex: [0.65, 0.95] as Range,
        /** KIC → distribution error. rad */
        passError: [0.09, 0.03] as Range,
        /** KIC → distribution range. m */
        passRange: [30, 55] as Range,
        /** POS → reach when claiming crosses. m */
        claimReach: [1.4, 2.8] as Range,
        /** POS → how well the keeper narrows the angle (0 = stays on the line, 1 = ideal depth). */
        positioning: [0.35, 1] as Range,
        /** Fixed values for capabilities that goalkeepers do not train. */
        fixed: { turnRate: 5, carrySpeed: 0.82, firstTouch: 0.86, pressResistance: 0.1, staminaDrain: 0.55, reaction: 0.25 }
    }
}

export type AttributesConfig = typeof ATTRIBUTES
