import { PLAYSTYLES, type Playstyle, type PlaystyleCategory, type PlaystyleId } from '@/constants/playstyles'
import { MALAYSIAN_STATES, type MalaysianState, type StateId, type StateType } from '@/constants/malaysian-states'

const playstyleAssets = import.meta.glob<string>('../assets/playstyles/*.{png,webp,svg}', { eager: true, query: '?url', import: 'default' })
const flagAssets = import.meta.glob<string>('../assets/flags/*.{svg,png,webp}', { eager: true, query: '?url', import: 'default' })

const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1)
const baseName = (file: string) => file.replace(/\.[^.]+$/, '')

const indexAssets = (assets: Record<string, string>) => {
    const byFile = new Map<string, string>()
    const byBase = new Map<string, string>()
    Object.entries(assets).forEach(([path, url]) => {
        const file = fileName(path)
        byFile.set(file, url)
        if (!byBase.has(baseName(file))) byBase.set(baseName(file), url)
    })
    return (file: string) => byFile.get(file) ?? byBase.get(baseName(file)) ?? null
}

const resolvePlaystyleAsset = indexAssets(playstyleAssets)
const resolveFlagAsset = indexAssets(flagAssets)

const playstylesById = new Map<string, Playstyle>(PLAYSTYLES.map((playstyle) => [playstyle.id, playstyle]))
const statesById = new Map<string, MalaysianState>(MALAYSIAN_STATES.map((state) => [state.id, state]))

export const isValidPlaystyleId = (id: unknown): id is PlaystyleId => typeof id === 'string' && playstylesById.has(id)

export const isValidStateId = (id: unknown): id is StateId => typeof id === 'string' && statesById.has(id)

export const getPlaystyleById = (id: string | null | undefined) => (id ? playstylesById.get(id) ?? null : null)

export const getStateById = (id: string | null | undefined) => (id ? statesById.get(id) ?? null : null)

export const getPlaystylesByCategory = (category: PlaystyleCategory) => PLAYSTYLES.filter((playstyle) => playstyle.category === category)

export const getStatesByType = (type: StateType) => MALAYSIAN_STATES.filter((state) => state.type === type)

export const getPlaystyleIcon = (id: string | null | undefined) => {
    const playstyle = getPlaystyleById(id)
    return playstyle ? resolvePlaystyleAsset(playstyle.icon) : null
}

export const getStateFlag = (id: string | null | undefined) => {
    const state = getStateById(id)
    return state ? resolveFlagAsset(state.flag) : null
}

export const sanitizePlaystyleIds = (ids: unknown): PlaystyleId[] => (Array.isArray(ids) ? [...new Set(ids.filter(isValidPlaystyleId))] : [])

export const sanitizeStateId = (id: unknown): StateId | null => (isValidStateId(id) ? id : null)

export const getPlayerPlaystyles = (traits: readonly string[] | null | undefined) => sanitizePlaystyleIds(traits).map((id) => playstylesById.get(id)!)

export const preparePlayerMetadataUpdate = ({ traits, stateOfOrigin }: { traits: readonly string[] | null | undefined; stateOfOrigin: string | null | undefined }) => {
    const invalidTraits = (traits ?? []).filter((id) => !isValidPlaystyleId(id))
    if (invalidTraits.length) throw new Error(`Unknown playstyle: ${invalidTraits.join(', ')}`)
    if (stateOfOrigin && !isValidStateId(stateOfOrigin)) throw new Error(`Unknown state: ${stateOfOrigin}`)
    return { traits: sanitizePlaystyleIds(traits), state_of_origin: sanitizeStateId(stateOfOrigin) }
}
