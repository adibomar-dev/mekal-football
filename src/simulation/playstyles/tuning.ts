// Situational playstyle effects inside the match engine. Values are additive to the engine's own probabilities
// (0–1 scale) or temporary attribute bumps (1–20 engine scale) that only apply during the specific action.
export const PLAYSTYLE_TUNING = {
    shot: {
        'clinical-finisher': { maxDistance: 18, quality: 0.05 },
        'fox-in-the-box': { maxDistance: 11, quality: 0.06, routes: ['rebound', 'second_ball'] },
        'long-shot-specialist': { minDistance: 24, quality: 0.07 },
        'acrobatic-finisher': { routes: ['cross'], quality: 0.06 },
        trivela: { routes: ['dribble_cut_inside'], quality: 0.05 }
    },
    passChoice: {
        'through-ball-specialist': { routes: ['through_ball'], bonus: 6 },
        'pinpoint-crosser': { routes: ['cross', 'cutback'], bonus: 6 },
        'long-ball-specialist': { routes: ['switch_of_play'], bonus: 5 },
        playmaker: { routes: ['through_ball', 'cutback'], bonus: 3 }
    },
    passQuality: {
        playmaker: { minPressure: 0.3, quality: 0.04 },
        maestro: { quality: 0.03 },
        'long-ball-specialist': { minDistance: 30, quality: 0.05 },
        'press-resistant': { minPressure: 0.4, quality: 0.04 }
    },
    interception: { interceptor: 0.06, 'ball-winner': 0.03 },
    tackleBump: { 'ball-winner': 3, enforcer: 2 },
    carryBump: { trickster: 3, 'close-control': 3, 'press-resistant': 2 },
    blockBump: { 'last-man': 3, 'the-wall': 3 },
    aerialBump: { 'aerial-threat': 3, 'the-wall': 3 },
    keeperSave: { 'quick-reflexes': { maxDistance: 16, quality: 0.12 }, 'safe-hands': { quality: 0.06 } },
    sweeperBump: { 'sweeper-keeper': 4 },
    penaltyTakerBump: { 'penalty-taker': 3 },
    penaltyStopperBump: { 'penalty-stopper': 4 },
    freeKickBump: { 'free-kick-specialist': 4 },
    deadBallBump: { 'dead-ball-specialist': 4 },
    speed: {
        'quick-burst': { intents: ['dribble', 'receive_pass', 'receive'], factor: 1.06 },
        speedster: { intents: ['make_forward_run', 'attack_box', 'recover', 'track_runner'], factor: 1.05 },
        'relentless-press': { intents: ['press'], factor: 1.06 }
    },
    staminaSaving: { engine: 0.25 }
} as const
