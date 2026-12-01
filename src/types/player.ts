import type { PlaystyleId } from '../constants/playstyles.ts'
import type { StateId } from '../constants/malaysian-states.ts'

export const POSITIONS = ['GK', 'CB', 'LB', 'RB', 'LWB', 'RWB', 'CDM', 'CM', 'CAM', 'LM', 'RM', 'LW', 'RW', 'CF', 'ST'] as const
export const ATTRIBUTES = ['pac', 'sho', 'pas', 'dri', 'def', 'phy'] as const
export const RARITIES = ['bronze', 'silver', 'gold', 'special', 'og'] as const

export type Position = (typeof POSITIONS)[number]

export const POSITION_NAMES: Record<Position, string> = {
  GK: 'Goalkeeper',
  CB: 'Centre-back',
  LB: 'Left-back',
  RB: 'Right-back',
  LWB: 'Left wing-back',
  RWB: 'Right wing-back',
  CDM: 'Defensive midfielder',
  CM: 'Central midfielder',
  CAM: 'Attacking midfielder',
  LM: 'Left midfielder',
  RM: 'Right midfielder',
  LW: 'Left winger',
  RW: 'Right winger',
  CF: 'Centre-forward',
  ST: 'Striker'
}
export type Attribute = (typeof ATTRIBUTES)[number]
export type Rarity = (typeof RARITIES)[number]
export type PreferredFoot = 'left' | 'right' | 'both'
export type PlayerStatus = 'approved' | 'pending'
export type PositionGroup = 'GK' | 'DEF' | 'MID' | 'FWD'

export type Attributes = Record<Attribute, number>

export interface PlayerRow extends Attributes {
  id: string
  slug: string
  name: string
  nickname: string | null
  shirt_number: number | null
  position: Position
  nationality: string
  avatar_path: string | null
  overall_rating: number
  rarity: Rarity
  preferred_foot: PreferredFoot
  playstyle: string | null
  traits: string[]
  state_of_origin: string | null
  full_name: string | null
  secondary_positions: string[]
  height_cm: number | null
  joined_year: number | null
  favourite_club: string | null
  favourite_player: string | null
  quote: string | null
  apps: number
  goals: number
  assists: number
  motm: number
  status: PlayerStatus
  created_at: string
}

export interface PlayerProfile {
  fullName: string | null
  secondaryPositions: Position[]
  heightCm: number | null
  joinedYear: number | null
  favouriteClub: string | null
  favouritePlayer: string | null
  quote: string | null
}

export interface Player {
  id: string
  slug: string
  name: string
  nickname: string | null
  shirtNumber: number | null
  position: Position
  positionGroup: PositionGroup
  nationality: string
  avatarUrl: string | null
  attributes: Attributes
  overall: number
  rarity: Rarity
  preferredFoot: PreferredFoot
  playstyle: string | null
  traits: PlaystyleId[]
  stateOfOrigin: StateId | null
  profile: PlayerProfile
  milestones: { apps: number; goals: number; assists: number; motm: number }
  status: PlayerStatus
}
