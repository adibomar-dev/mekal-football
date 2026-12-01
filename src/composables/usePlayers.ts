import { computed, ref, shallowRef } from 'vue'
import { AVATAR_BUCKET, isSupabaseConfigured, supabase } from '../lib/supabase.ts'
import { demoPlayers } from '../data/demoPlayers.ts'
import { heroSlides } from '../data/heroSlides.ts'
import { sanitizePlaystyleIds, sanitizeStateId } from '../utils/playerMetadata.ts'
import { computeOverall, normalizeAttributes, positionGroup } from '../utils/playerRating.ts'
import { POSITIONS, RARITIES, type Attribute, type Player, type PlayerRow, type PositionGroup, type Position, type Rarity } from '../types/player.ts'

export type PlayerSort = 'overall' | Attribute | 'name'
export type GroupFilter = PositionGroup | 'ALL'

const PLAYER_COLUMNS = 'id, slug, name, nickname, shirt_number, position, nationality, avatar_path, pac, sho, pas, dri, def, phy, overall_rating, rarity, preferred_foot, playstyle, traits, state_of_origin, full_name, secondary_positions, height_cm, joined_year, favourite_club, favourite_player, quote, apps, goals, assists, motm, status, created_at'

const players = shallowRef<Player[]>([])
const loading = ref(false)
const error = ref<string | null>(null)
const loaded = ref(false)

const toCount = (value: unknown) => Math.max(0, Math.round(Number(value) || 0))
const asPosition = (value: unknown): Position => (POSITIONS.includes(value as Position) ? (value as Position) : 'CM')
const text = (value: string | null | undefined) => value?.trim() || null
const wholeNumber = (value: unknown) => (Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : null)
const secondaryPositions = (value: unknown, primary: Position) => (Array.isArray(value) ? [...new Set(value)].filter((item): item is Position => POSITIONS.includes(item as Position) && item !== primary) : [])
const asRarity = (value: unknown): Rarity => (RARITIES.includes(value as Rarity) ? (value as Rarity) : 'bronze')

const PRIVATE_PHOTO_PREFIX = 'uploads/'

const avatarUrl = (path: string | null, slug: string) => {
  if (!path) return null
  if (path.startsWith(PRIVATE_PHOTO_PREFIX)) return `/api/player-photo?slug=${encodeURIComponent(slug)}`
  if (/^(https?:)?\/|^data:/.test(path)) return path
  return supabase?.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl ?? null
}

export const normalizePlayer = (row: PlayerRow): Player => {
  const position = asPosition(row.position)
  const attributes = normalizeAttributes(row)
  return {
    id: row.id,
    slug: row.slug,
    name: row.name.trim(),
    nickname: row.nickname?.trim() || null,
    shirtNumber: row.shirt_number ?? null,
    position,
    positionGroup: positionGroup(position),
    nationality: (row.nationality || 'MY').toUpperCase(),
    avatarUrl: avatarUrl(row.avatar_path, row.slug),
    attributes,
    overall: computeOverall(position, attributes),
    rarity: asRarity(row.rarity),
    preferredFoot: row.preferred_foot ?? 'right',
    playstyle: row.playstyle?.trim() || null,
    traits: sanitizePlaystyleIds(row.traits),
    stateOfOrigin: sanitizeStateId(row.state_of_origin),
    profile: {
      fullName: text(row.full_name),
      secondaryPositions: secondaryPositions(row.secondary_positions, position),
      heightCm: wholeNumber(row.height_cm),
      joinedYear: wholeNumber(row.joined_year),
      favouriteClub: text(row.favourite_club),
      favouritePlayer: text(row.favourite_player),
      quote: text(row.quote)
    },
    milestones: { apps: toCount(row.apps), goals: toCount(row.goals), assists: toCount(row.assists), motm: toCount(row.motm) },
    status: row.status === 'pending' ? 'pending' : 'approved'
  }
}

const demoAvatar = (slug: string) => heroSlides.find((slide) => slide.playerSlug === slug)?.image.srcSmall ?? null

const demoRows = (): PlayerRow[] =>
  demoPlayers.map((row, index) => ({ ...row, id: `demo-${index}`, nationality: 'MY', avatar_path: demoAvatar(row.slug), traits: [], state_of_origin: null, full_name: null, secondary_positions: [], height_cm: null, joined_year: null, favourite_club: null, favourite_player: null, quote: null, overall_rating: 0, status: 'approved', created_at: new Date(0).toISOString() }))

const byOverall = (a: Player, b: Player) => b.overall - a.overall || a.name.localeCompare(b.name)

const byAttribute = (key: Attribute) => (a: Player, b: Player) => Number(a.position === 'GK') - Number(b.position === 'GK') || b.attributes[key] - a.attributes[key] || byOverall(a, b)

const sorters: Record<PlayerSort, (a: Player, b: Player) => number> = {
  overall: byOverall,
  pac: byAttribute('pac'),
  sho: byAttribute('sho'),
  pas: byAttribute('pas'),
  dri: byAttribute('dri'),
  def: byAttribute('def'),
  phy: byAttribute('phy'),
  name: (a, b) => a.name.localeCompare(b.name)
}

export const sortPlayers = (list: Player[], sort: PlayerSort = 'overall') => [...list].sort(sorters[sort])

export const filterPlayers = (list: Player[], { query = '', group = 'ALL' as GroupFilter } = {}) => {
  const needle = query.trim().toLowerCase()
  return list.filter((player) => {
    if (group !== 'ALL' && player.positionGroup !== group) return false
    if (!needle) return true
    return [player.name, player.nickname, player.position, player.playstyle].some((field) => field?.toLowerCase().includes(needle))
  })
}

export const usePlayers = () => {
  const fetchPlayers = async ({ force = false } = {}) => {
    if (loaded.value && !force) return players.value
    loading.value = true
    error.value = null
    try {
      if (!supabase) {
        players.value = sortPlayers(demoRows().map(normalizePlayer))
      } else {
        const { data, error: queryError } = await supabase.from('players').select(PLAYER_COLUMNS).eq('is_published', true).order('overall_rating', { ascending: false })
        if (queryError) throw queryError
        players.value = sortPlayers((data as PlayerRow[]).map(normalizePlayer))
      }
      loaded.value = true
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : 'Could not load the squad.'
    } finally {
      loading.value = false
    }
    return players.value
  }

  const fetchPlayer = async (slug: string) => {
    const cached = players.value.find((player) => player.slug === slug)
    if (cached) return cached
    if (!supabase) return (await fetchPlayers()).find((player) => player.slug === slug) ?? null
    const { data, error: queryError } = await supabase.from('players').select(PLAYER_COLUMNS).eq('slug', slug).eq('is_published', true).maybeSingle()
    if (queryError) {
      error.value = queryError.message
      return null
    }
    return data ? normalizePlayer(data as PlayerRow) : null
  }

  const featured = (count: number) => [...players.value].sort((a, b) => Number(Boolean(b.avatarUrl)) - Number(Boolean(a.avatarUrl))).slice(0, count)

  const squadTotals = computed(() =>
    players.value.reduce((totals, player) => ({ apps: totals.apps + player.milestones.apps, goals: totals.goals + player.milestones.goals, assists: totals.assists + player.milestones.assists }), { apps: 0, goals: 0, assists: 0 })
  )

  const groupCounts = computed(() => players.value.reduce<Record<GroupFilter, number>>((counts, player) => ({ ...counts, [player.positionGroup]: counts[player.positionGroup] + 1 }), { ALL: players.value.length, GK: 0, DEF: 0, MID: 0, FWD: 0 }))

  return { players, loading, error, isDemo: !isSupabaseConfigured, fetchPlayers, fetchPlayer, featured, squadTotals, groupCounts }
}
