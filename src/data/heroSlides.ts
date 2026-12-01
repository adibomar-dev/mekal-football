import player1 from '@/assets/players/player-1.webp'
import player1Sm from '@/assets/players/player-1-sm.webp'
import player2 from '@/assets/players/player-2.webp'
import player2Sm from '@/assets/players/player-2-sm.webp'
import player3 from '@/assets/players/player-3.webp'
import player3Sm from '@/assets/players/player-3-sm.webp'
import player4 from '@/assets/players/player-4.webp'
import player4Sm from '@/assets/players/player-4-sm.webp'
import type { Position } from '@/types/player'

export interface HeroSlide {
  id: string
  image: { src: string; srcSmall: string; width: number; height: number }
  name: string
  shirtNumber: number
  position: Position
  playerSlug: string
}

export const heroCopy = {
  quote: 'A group of friends who play football for nothing but fun.',
  attribution: 'Mekal FC · est. 2021',
  showcase: { eyebrow: 'Club highlight', title: 'Kita vs Kita', cta: 'Follow @mekalfootball' }
}

export const heroSlides: HeroSlide[] = [
  { id: 'hafiz-najib', image: { src: player1, srcSmall: player1Sm, width: 802, height: 1400 }, name: 'Hafiz Najib', shirtNumber: 20, position: 'RW', playerSlug: 'hafiz-najib' },
  { id: 'hanir-hamzah', image: { src: player2, srcSmall: player2Sm, width: 678, height: 1400 }, name: 'Hanir Hamzah', shirtNumber: 7, position: 'CM', playerSlug: 'hanir-hamzah' },
  { id: 'matt-fauzy', image: { src: player3, srcSmall: player3Sm, width: 1006, height: 1400 }, name: 'Matt Fauzy', shirtNumber: 7, position: 'RB', playerSlug: 'matt-fauzy' },
  { id: 'riduwan', image: { src: player4, srcSmall: player4Sm, width: 546, height: 1400 }, name: 'Riduwan', shirtNumber: 10, position: 'LW', playerSlug: 'riduwan' }
]
