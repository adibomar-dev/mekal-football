export const PLAYSTYLE_CATEGORIES = ['finishing', 'movement', 'passing', 'defending', 'physical', 'set-pieces', 'goalkeeping'] as const

export type PlaystyleCategory = (typeof PLAYSTYLE_CATEGORIES)[number]

export const PLAYSTYLE_CATEGORY_LABELS: Record<PlaystyleCategory, string> = {
    finishing: 'Finishing',
    movement: 'Dribbling & Movement',
    passing: 'Passing & Creativity',
    defending: 'Defending',
    physical: 'Physical & Work Rate',
    'set-pieces': 'Set Pieces',
    goalkeeping: 'Goalkeeping'
}

export type PlaystyleTier = 'situational' | 'standard' | 'highImpact'
export type PlaystylePlayerType = 'outfield' | 'goalkeeper' | 'all'
export type PlaystyleAttribute = 'pac' | 'sho' | 'pas' | 'dri' | 'def' | 'phy'

export const PLAYSTYLE_SELECTION = {
    recommendedMin: 3,
    recommendedMax: 5,
    max: null as number | null
}

const DEFINITIONS = [
    { id: 'clinical-finisher', name: 'Clinical Finisher', category: 'finishing', description: 'Finishes chances with composure and accuracy.', tier: 'highImpact', requires: { sho: 85 }, playerType: 'outfield' },
    { id: 'fox-in-the-box', name: 'Fox in the Box', category: 'finishing', description: 'Always in the right place inside the area to pounce on loose balls.', tier: 'standard', requires: { sho: 75 }, playerType: 'outfield' },
    { id: 'long-shot-specialist', name: 'Long Shot Specialist', category: 'finishing', description: 'A genuine threat from outside the box.', tier: 'standard', requires: { sho: 80 }, playerType: 'outfield' },
    { id: 'aerial-threat', name: 'Aerial Threat', category: 'finishing', description: 'Dangerous in the air from crosses and set pieces.', tier: 'standard', requires: { phy: 80 }, playerType: 'outfield' },
    { id: 'acrobatic-finisher', name: 'Acrobatic Finisher', category: 'finishing', description: 'Scores the improbable: volleys, scissor kicks and overheads.', tier: 'situational', requires: { sho: 75, dri: 70 }, playerType: 'outfield' },
    { id: 'trivela', name: 'Trivela', category: 'finishing', description: 'Bends shots and passes with the outside of the boot.', tier: 'situational', requires: { dri: 75, pas: 70 }, playerType: 'outfield' },
    { id: 'quick-burst', name: 'Quick Burst', category: 'movement', description: 'Explosive first few steps that leave markers behind.', tier: 'standard', requires: { pac: 80 }, playerType: 'outfield' },
    { id: 'speedster', name: 'Speedster', category: 'movement', description: 'Top-end pace over long distances.', tier: 'standard', requires: { pac: 85 }, playerType: 'outfield' },
    { id: 'trickster', name: 'Trickster', category: 'movement', description: 'Skills and feints that beat defenders one on one.', tier: 'standard', requires: { dri: 80 }, playerType: 'outfield' },
    { id: 'close-control', name: 'Close Control', category: 'movement', description: 'Keeps the ball glued to the feet in tight spaces.', tier: 'standard', requires: { dri: 80 }, playerType: 'outfield' },
    { id: 'press-resistant', name: 'Press Resistant', category: 'movement', description: 'Stays composed and keeps the ball under pressure.', tier: 'standard', requires: { dri: 75, phy: 70 }, playerType: 'outfield' },
    { id: 'playmaker', name: 'Playmaker', category: 'passing', description: 'Dictates the tempo and creates chances for others.', tier: 'highImpact', requires: { pas: 85 }, playerType: 'outfield' },
    { id: 'through-ball-specialist', name: 'Through Ball Specialist', category: 'passing', description: 'Splits defences with perfectly weighted through balls.', tier: 'standard', requires: { pas: 80 }, playerType: 'outfield' },
    { id: 'long-ball-specialist', name: 'Long Ball Specialist', category: 'passing', description: 'Switches play and finds runners with accurate long passes.', tier: 'situational', requires: { pas: 75 }, playerType: 'outfield' },
    { id: 'pinpoint-crosser', name: 'Pinpoint Crosser', category: 'passing', description: 'Delivers dangerous, accurate crosses from wide areas.', tier: 'situational', requires: { pas: 75 }, playerType: 'outfield' },
    { id: 'maestro', name: 'Maestro', category: 'passing', description: 'Elegant, creative passer who makes the team play.', tier: 'highImpact', requires: { pas: 85, dri: 80 }, playerType: 'outfield' },
    { id: 'ball-winner', name: 'Ball Winner', category: 'defending', description: 'Wins possession back with well-timed tackles.', tier: 'standard', requires: { def: 80 }, playerType: 'outfield' },
    { id: 'the-wall', name: 'The Wall', category: 'defending', description: 'Strong, physical and very hard to get past.', tier: 'standard', requires: { def: 80, phy: 75 }, playerType: 'outfield' },
    { id: 'interceptor', name: 'Interceptor', category: 'defending', description: 'Reads the game and cuts out passes before they arrive.', tier: 'standard', requires: { def: 75 }, playerType: 'outfield' },
    { id: 'last-man', name: 'Last Man', category: 'defending', description: 'Dependable last line of defence who covers for others.', tier: 'standard', requires: { def: 80 }, playerType: 'outfield' },
    { id: 'enforcer', name: 'Enforcer', category: 'defending', description: 'Wins physical duels and sets the tone for the team.', tier: 'situational', requires: { phy: 80 }, playerType: 'outfield' },
    { id: 'engine', name: 'Engine', category: 'physical', description: 'Covers every blade of grass for the full match.', tier: 'highImpact', requires: { phy: 75 }, playerType: 'outfield' },
    { id: 'relentless-press', name: 'Relentless Press', category: 'physical', description: 'Hunts the ball and pressures opponents without pause.', tier: 'standard', requires: { phy: 75, pac: 70 }, playerType: 'outfield' },
    { id: 'penalty-taker', name: 'Penalty Taker', category: 'set-pieces', description: 'Trusted from twelve yards under pressure.', tier: 'situational', requires: { sho: 70 }, playerType: 'outfield' },
    { id: 'free-kick-specialist', name: 'Free-kick Specialist', category: 'set-pieces', description: 'A real goal threat from direct free kicks.', tier: 'situational', requires: { sho: 75 }, playerType: 'outfield' },
    { id: 'dead-ball-specialist', name: 'Dead Ball Specialist', category: 'set-pieces', description: 'Excellent delivery from corners and wide free kicks.', tier: 'situational', requires: { pas: 75 }, playerType: 'outfield' },
    { id: 'safe-hands', name: 'Safe Hands', category: 'goalkeeping', description: 'Holds on to shots and crosses instead of parrying.', tier: 'standard', requires: { sho: 80 }, playerType: 'goalkeeper' },
    { id: 'quick-reflexes', name: 'Quick Reflexes', category: 'goalkeeping', description: 'Makes sharp reaction saves at close range.', tier: 'highImpact', requires: { dri: 85 }, playerType: 'goalkeeper' },
    { id: 'sweeper-keeper', name: 'Sweeper Keeper', category: 'goalkeeping', description: 'Comfortable off the line and with the ball at their feet.', tier: 'standard', requires: { def: 75, pas: 75 }, playerType: 'goalkeeper' },
    { id: 'penalty-stopper', name: 'Penalty Stopper', category: 'goalkeeping', description: 'Reads takers well and saves penalties.', tier: 'situational', requires: { dri: 75 }, playerType: 'goalkeeper' }
] as const satisfies readonly { id: string; name: string; category: PlaystyleCategory; description: string; tier: PlaystyleTier; requires: Partial<Record<PlaystyleAttribute, number>>; playerType: PlaystylePlayerType }[]

export type PlaystyleId = (typeof DEFINITIONS)[number]['id']

export interface Playstyle {
    id: PlaystyleId
    name: string
    description: string
    category: PlaystyleCategory
    tier: PlaystyleTier
    requires: Partial<Record<PlaystyleAttribute, number>>
    playerType: PlaystylePlayerType
    icon: string
}

export const PLAYSTYLES: readonly Playstyle[] = DEFINITIONS.map((definition) => ({ ...definition, icon: `${definition.id}.webp` }))
