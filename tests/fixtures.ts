import type { Attributes, Player, Position } from '@/types/player'
import { positionGroup } from '@/utils/playerRating'

const attributes = (value: number): Attributes => ({ pac: value, sho: value, pas: value, dri: value, def: value, phy: value })

export const makePlayer = (id: string, position: Position, overall: number, secondary: Position[] = [], traits: string[] = []): Player => ({
    id,
    slug: id,
    name: id,
    nickname: null,
    shirtNumber: null,
    position,
    positionGroup: positionGroup(position),
    nationality: 'MY',
    avatarUrl: null,
    attributes: attributes(overall),
    overall,
    rarity: 'gold',
    preferredFoot: 'right',
    playstyle: null,
    traits: traits as Player['traits'],
    stateOfOrigin: null,
    profile: { fullName: null, secondaryPositions: secondary, heightCm: null, joinedYear: null, favouriteClub: null, favouritePlayer: null, quote: null },
    milestones: { apps: 0, goals: 0, assists: 0, motm: 0 },
    status: 'approved'
})

export const memoryStorage = () => {
    const store = new Map<string, string>()
    return {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => void store.set(key, value),
        removeItem: (key: string) => void store.delete(key),
        clear: () => store.clear()
    }
}
