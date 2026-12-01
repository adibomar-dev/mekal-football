import { CURRENT_BUILD_VERSION, getBuildConfig, NAME_LIMITS, type PlayerBuildConfig } from '../config/playerBuild.js'
import { PLAYSTYLES, type Playstyle, type PlaystyleId } from '../constants/playstyles.js'
import { MALAYSIAN_STATES, type StateId } from '../constants/malaysian-states.js'
import { ATTRIBUTES, POSITIONS, type Attribute, type Attributes, type Position, type PreferredFoot, type Rarity } from '../types/player.js'
import { computeOverall, suggestedRarity } from './playerRating.js'

export type PlayerType = 'outfield' | 'goalkeeper'

export interface PlayerBuild {
    position: Position
    attributes: Attributes
    playstyles: readonly string[]
}

export interface BuildSpend {
    attributes: number
    playstyles: number
    total: number
    remaining: number
}

export type PlaystyleBlock = 'owned' | 'type' | 'requirement' | 'limit' | 'points' | null

export interface MissingRequirement {
    attribute: Attribute
    required: number
    current: number
}

export interface RegistrationInput {
    fullName: string
    displayName: string
    stateOfOrigin: string
    position: string
    secondaryPositions: string[]
    preferredFoot: string
    shirtNumber: number | null
    attributes: Record<string, unknown>
    playstyles: string[]
}

export interface ValidRegistration {
    fullName: string
    displayName: string
    stateOfOrigin: StateId
    position: Position
    secondaryPositions: Position[]
    preferredFoot: PreferredFoot
    shirtNumber: number | null
    attributes: Attributes
    playstyles: PlaystyleId[]
    playerType: PlayerType
    overall: number
    rarity: Rarity
    buildVersion: number
    pointsBudget: number
    attributePoints: number
    playstylePoints: number
    pointsRemaining: number
}

export type RegistrationResult = { ok: true; value: ValidRegistration } | { ok: false; errors: string[] }

const playstylesById = new Map<string, Playstyle>(PLAYSTYLES.map((playstyle) => [playstyle.id, playstyle]))
const stateIds = new Set<string>(MALAYSIAN_STATES.map((state) => state.id))
const FEET: PreferredFoot[] = ['left', 'right', 'both']

export const playerTypeFor = (position: Position): PlayerType => (position === 'GK' ? 'goalkeeper' : 'outfield')

export const startingAttributes = (config: PlayerBuildConfig = getBuildConfig()): Attributes =>
    Object.fromEntries(ATTRIBUTES.map((key) => [key, config.minimumAttribute])) as Attributes

export const stepCost = (value: number, config: PlayerBuildConfig = getBuildConfig()) => {
    if (value < config.minimumAttribute || value >= config.maximumAttribute) return Number.POSITIVE_INFINITY
    return config.attributePricing.find((band) => value >= band.from && value < band.to)?.cost ?? Number.POSITIVE_INFINITY
}

export const isValidAttribute = (value: unknown, config: PlayerBuildConfig = getBuildConfig()): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= config.minimumAttribute && value <= config.maximumAttribute

export const attributeCost = (value: number, config: PlayerBuildConfig = getBuildConfig()) => {
    if (!isValidAttribute(value, config)) throw new RangeError(`Attribute must be a whole number from ${config.minimumAttribute} to ${config.maximumAttribute}.`)
    let total = 0
    for (let current = config.minimumAttribute; current < value; current++) total += stepCost(current, config)
    return total
}

export const changeCost = (from: number, to: number, config: PlayerBuildConfig = getBuildConfig()) => attributeCost(to, config) - attributeCost(from, config)

export const attributeSpend = (attributes: Attributes, config: PlayerBuildConfig = getBuildConfig()) => ATTRIBUTES.reduce((sum, key) => sum + attributeCost(attributes[key], config), 0)

export const getPlaystyle = (id: string) => playstylesById.get(id) ?? null

export const playstyleCost = (id: string, config: PlayerBuildConfig = getBuildConfig()) => {
    const playstyle = playstylesById.get(id)
    if (!playstyle) throw new RangeError(`Unknown playstyle: ${id}`)
    return config.playstylePricing[playstyle.tier]
}

export const playstyleSpend = (ids: readonly string[], config: PlayerBuildConfig = getBuildConfig()) => ids.reduce((sum, id) => sum + playstyleCost(id, config), 0)

export const buildSpend = (build: Pick<PlayerBuild, 'attributes' | 'playstyles'>, config: PlayerBuildConfig = getBuildConfig()): BuildSpend => {
    const attributes = attributeSpend(build.attributes, config)
    const playstyles = playstyleSpend(build.playstyles, config)
    return { attributes, playstyles, total: attributes + playstyles, remaining: config.initialPoints - attributes - playstyles }
}

export const isEligible = (playstyle: Playstyle, type: PlayerType) => playstyle.playerType === 'all' || playstyle.playerType === type

export const eligiblePlaystyles = (type: PlayerType) => PLAYSTYLES.filter((playstyle) => isEligible(playstyle, type))

export const missingRequirements = (playstyle: Playstyle, attributes: Attributes): MissingRequirement[] =>
    (Object.entries(playstyle.requires) as [Attribute, number][]).filter(([key, required]) => attributes[key] < required).map(([attribute, required]) => ({ attribute, required, current: attributes[attribute] }))

export const playstyleBlock = (id: string, build: PlayerBuild, config: PlayerBuildConfig = getBuildConfig()): PlaystyleBlock => {
    const playstyle = playstylesById.get(id)
    if (!playstyle || !isEligible(playstyle, playerTypeFor(build.position))) return 'type'
    if (build.playstyles.includes(id)) return 'owned'
    if (missingRequirements(playstyle, build.attributes).length) return 'requirement'
    if (build.playstyles.length >= config.maximumPlaystyles) return 'limit'
    if (buildSpend(build, config).remaining < config.playstylePricing[playstyle.tier]) return 'points'
    return null
}

export const playstylesBrokenBy = (playstyles: readonly string[], attributes: Attributes) =>
    playstyles.filter((id) => {
        const playstyle = playstylesById.get(id)
        return playstyle ? missingRequirements(playstyle, attributes).length > 0 : false
    })

export const maxAffordableValue = (build: PlayerBuild, attribute: Attribute, config: PlayerBuildConfig = getBuildConfig()) => {
    const remaining = buildSpend(build, config).remaining
    let value = build.attributes[attribute]
    let budget = remaining
    while (value < config.maximumAttribute && stepCost(value, config) <= budget) {
        budget -= stepCost(value, config)
        value += 1
    }
    return value
}

export const sanitizeText = (value: unknown, max: number) =>
    typeof value === 'string'
        ? value
              .normalize('NFKC')
              .replace(/[\u0000-\u001f\u007f-\u009f<>{}\\`]/g, '')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, max)
        : ''

const isPosition = (value: unknown): value is Position => typeof value === 'string' && (POSITIONS as readonly string[]).includes(value)

export const validateRegistration = (raw: unknown, version: number = CURRENT_BUILD_VERSION): RegistrationResult => {
    const errors: string[] = []
    const config = getBuildConfig(version)
    const input = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<RegistrationInput>

    const fullName = sanitizeText(input.fullName, NAME_LIMITS.fullName)
    const displayName = sanitizeText(input.displayName, NAME_LIMITS.displayName)
    if (fullName.length < NAME_LIMITS.minimum) errors.push(`Full name must be at least ${NAME_LIMITS.minimum} characters.`)
    if (displayName.length < NAME_LIMITS.minimum) errors.push(`Card name must be at least ${NAME_LIMITS.minimum} characters.`)

    const stateOfOrigin = typeof input.stateOfOrigin === 'string' && stateIds.has(input.stateOfOrigin) ? (input.stateOfOrigin as StateId) : null
    if (!stateOfOrigin) errors.push('Choose a valid state or federal territory.')

    const position = isPosition(input.position) ? input.position : null
    if (!position) errors.push('Choose a valid primary position.')
    const playerType = position ? playerTypeFor(position) : 'outfield'

    const rawSecondary = Array.isArray(input.secondaryPositions) ? input.secondaryPositions : []
    const secondaryPositions = rawSecondary.filter(isPosition)
    if (secondaryPositions.length !== rawSecondary.length) errors.push('Secondary positions contain an invalid position.')
    if (new Set(secondaryPositions).size !== secondaryPositions.length) errors.push('Secondary positions must not repeat.')
    if (secondaryPositions.length > config.maximumSecondaryPositions) errors.push(`Choose at most ${config.maximumSecondaryPositions} secondary positions.`)
    if (position && secondaryPositions.includes(position)) errors.push('A secondary position cannot match the primary position.')
    if (playerType === 'goalkeeper' && secondaryPositions.length) errors.push('Goalkeepers cannot have outfield secondary positions.')
    if (playerType === 'outfield' && secondaryPositions.includes('GK')) errors.push('Outfield players cannot add goalkeeper as a secondary position.')

    const preferredFoot = FEET.includes(input.preferredFoot as PreferredFoot) ? (input.preferredFoot as PreferredFoot) : null
    if (!preferredFoot) errors.push('Choose a preferred foot.')

    const shirtNumber = input.shirtNumber === null || input.shirtNumber === undefined ? null : input.shirtNumber
    if (shirtNumber !== null && !(Number.isInteger(shirtNumber) && shirtNumber >= 1 && shirtNumber <= 99)) errors.push('Jersey number must be between 1 and 99.')

    const rawAttributes = (typeof input.attributes === 'object' && input.attributes !== null ? input.attributes : {}) as Record<string, unknown>
    const extraKeys = Object.keys(rawAttributes).filter((key) => !(ATTRIBUTES as readonly string[]).includes(key))
    if (extraKeys.length) errors.push('Attributes contain unknown fields.')
    const invalidAttribute = ATTRIBUTES.find((key) => !isValidAttribute(rawAttributes[key], config))
    if (invalidAttribute) errors.push(`Attributes must be whole numbers from ${config.minimumAttribute} to ${config.maximumAttribute}.`)
    const attributes = invalidAttribute ? null : (Object.fromEntries(ATTRIBUTES.map((key) => [key, rawAttributes[key] as number])) as Attributes)

    const rawPlaystyles = Array.isArray(input.playstyles) ? input.playstyles : []
    const playstyles = rawPlaystyles.filter((id): id is PlaystyleId => typeof id === 'string' && playstylesById.has(id))
    if (playstyles.length !== rawPlaystyles.length) errors.push('Unknown playstyle selected.')
    if (new Set(playstyles).size !== playstyles.length) errors.push('Each playstyle can only be selected once.')
    if (playstyles.length > config.maximumPlaystyles) errors.push(`Choose at most ${config.maximumPlaystyles} playstyles.`)
    playstyles.forEach((id) => {
        const playstyle = playstylesById.get(id)!
        if (!isEligible(playstyle, playerType)) errors.push(`${playstyle.name} is not available to ${playerType === 'goalkeeper' ? 'goalkeepers' : 'outfield players'}.`)
        else if (attributes && missingRequirements(playstyle, attributes).length) errors.push(`${playstyle.name} requirements are not met.`)
    })

    const spend = attributes && !errors.length ? buildSpend({ attributes, playstyles }, config) : null
    if (spend && spend.remaining < 0) errors.push(`The build costs ${spend.total} PP, more than the ${config.initialPoints} PP available.`)

    if (errors.length || !position || !stateOfOrigin || !preferredFoot || !attributes || !spend) return { ok: false, errors: [...new Set(errors)] }

    const overall = computeOverall(position, attributes)
    return {
        ok: true,
        value: {
            fullName,
            displayName,
            stateOfOrigin,
            position,
            secondaryPositions,
            preferredFoot,
            shirtNumber,
            attributes,
            playstyles,
            playerType,
            overall,
            rarity: suggestedRarity(overall),
            buildVersion: config.version,
            pointsBudget: config.initialPoints,
            attributePoints: spend.attributes,
            playstylePoints: spend.playstyles,
            pointsRemaining: spend.remaining
        }
    }
}
