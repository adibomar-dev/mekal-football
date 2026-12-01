import type { PlayerRow } from '../types/player.ts'

type DemoRow = Omit<PlayerRow, 'id' | 'overall_rating' | 'status' | 'created_at' | 'nationality' | 'avatar_path' | 'traits' | 'state_of_origin' | 'full_name' | 'secondary_positions' | 'height_cm' | 'joined_year' | 'favourite_club' | 'favourite_player' | 'quote'>

export const demoPlayers: DemoRow[] = [
  { slug: 'iman', name: 'Iman', nickname: null, shirt_number: 7, position: 'LW', pac: 91, sho: 80, pas: 78, dri: 89, def: 36, phy: 67, rarity: 'special', preferred_foot: 'left', playstyle: 'Rapid', apps: 40, goals: 18, assists: 22, motm: 7 },
  { slug: 'najhan', name: 'Najhan', nickname: null, shirt_number: 11, position: 'ST', pac: 86, sho: 87, pas: 70, dri: 80, def: 32, phy: 82, rarity: 'gold', preferred_foot: 'right', playstyle: 'Power Shot', apps: 44, goals: 29, assists: 8, motm: 6 },
  { slug: 'hafiz-najib', name: 'Hafiz Najib', nickname: null, shirt_number: 20, position: 'RW', pac: 85, sho: 74, pas: 71, dri: 81, def: 36, phy: 66, rarity: 'gold', preferred_foot: 'right', playstyle: 'Quick Step', apps: 30, goals: 14, assists: 11, motm: 3 },
  { slug: 'hanir-hamzah', name: 'Hanir Hamzah', nickname: null, shirt_number: 7, position: 'CM', pac: 62, sho: 71, pas: 81, dri: 75, def: 66, phy: 74, rarity: 'silver', preferred_foot: 'right', playstyle: 'Incisive Pass', apps: 33, goals: 6, assists: 15, motm: 2 },
  { slug: 'matt-fauzy', name: 'Matt Fauzy', nickname: null, shirt_number: 7, position: 'RB', pac: 75, sho: 52, pas: 67, dri: 66, def: 76, phy: 79, rarity: 'silver', preferred_foot: 'right', playstyle: 'Acrobatic', apps: 27, goals: 2, assists: 6, motm: 2 },
  { slug: 'riduwan', name: 'Riduwan', nickname: null, shirt_number: 10, position: 'LW', pac: 87, sho: 73, pas: 70, dri: 85, def: 30, phy: 58, rarity: 'gold', preferred_foot: 'left', playstyle: 'Technical', apps: 25, goals: 12, assists: 9, motm: 3 },
  { slug: 'adib-bo', name: 'Adib', nickname: 'Bo', shirt_number: 77, position: 'CM', pac: 74, sho: 72, pas: 80, dri: 90, def: 64, phy: 71, rarity: 'gold', preferred_foot: 'right', playstyle: 'Technical', apps: 32, goals: 7, assists: 14, motm: 3 },
  { slug: 'arif', name: 'Arif', nickname: null, shirt_number: 10, position: 'ST', pac: 90, sho: 95, pas: 76, dri: 87, def: 38, phy: 86, rarity: 'og', preferred_foot: 'right', playstyle: 'Clinical Finisher', apps: 39, goals: 42, assists: 11, motm: 10 }
]
