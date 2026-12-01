import { findFormation } from '../../data/formations.js'
import type { Attribute, Attributes, Position } from '../../types/player.js'
import { profileAttributes } from '../adapters/squadAdapter.js'
import { engineFormation } from '../config.js'
import { presetTactics, type TeamTactics } from '../tactics.js'
import type { SimPlayerInput, SimSideInput } from '../types.js'

export type OpponentId = 'amateur' | 'malaysian-league' | 'asian-all-stars' | 'european-elite' | 'world'
type Foot = 'left' | 'right' | 'both'

// [name, shirt number, registered position, overall, preferred foot, playstyles]
type Row = [string, number, Position, number, 'L' | 'R' | 'B', string[]?]

export interface OpponentPlayer {
    id: string
    name: string
    number: number
    position: Position
    overall: number
    foot: Foot
    attributes: Attributes
    playstyles: string[]
    starter: boolean
}

export interface Opponent {
    id: OpponentId
    name: string
    short: string
    tagline: string
    identity: string
    difficulty: 'Easy' | 'Moderate' | 'Hard' | 'Very hard' | 'Elite'
    colour: string
    kitKey: string
    source: 'fictional' | 'verified'
    formationId: string
    tactics: TeamTactics
    tilt: Partial<Attributes>
    players: OpponentPlayer[]
    overall: number
}

interface Definition extends Omit<Opponent, 'players' | 'overall'> {
    starters: Row[]
    bench: Row[]
}

const ATTRIBUTES: Attribute[] = ['pac', 'sho', 'pas', 'dri', 'def', 'phy']

const hash = (text: string) => [...text].reduce((value, char) => (Math.imul(value, 31) + char.charCodeAt(0)) >>> 0, 7)

// Deterministic per-player variation so team-mates with the same rating still play differently.
const personalTilt = (name: string, team: Partial<Attributes>): Partial<Attributes> => {
    const seed = hash(name)
    return Object.fromEntries(ATTRIBUTES.map((key, index) => [key, (team[key] ?? 0) + (((seed >> (index * 3)) & 7) - 3.5)])) as Partial<Attributes>
}

const FOOT: Record<Row[4], Foot> = { L: 'left', R: 'right', B: 'both' }

// Fictional sides with fictional players. They are not real clubs, national teams or verified ratings.
const DEFINITIONS: Definition[] = [
    {
        id: 'amateur',
        name: 'Amateur XI',
        short: 'AMA',
        tagline: 'Sunday league regulars',
        identity: 'Big hearts, loose shape. Plenty of long balls and not much discipline.',
        difficulty: 'Easy',
        colour: '#e5e7eb',
        kitKey: 'amateur',
        source: 'fictional',
        formationId: '4-4-2',
        tactics: { preset: 'custom', mentality: 'balanced', pressing: 'low', tempo: 'fast', width: 'balanced', line: 'deep' },
        tilt: { pas: -4, def: -3, phy: 3 },
        starters: [
            ['Pak Din', 1, 'GK', 55, 'R'], ['Jeff Lim', 3, 'LB', 53, 'L'], ['Kamal Ariff', 5, 'CB', 57, 'R'], ['Abu Bakar', 4, 'CB', 58, 'R', ['enforcer']], ['Ravi Kumar', 2, 'RB', 54, 'R'],
            ['Wan Zul', 11, 'LM', 55, 'L'], ['Rizal Hamid', 8, 'CM', 56, 'R'], ['Ah Seng', 6, 'CM', 57, 'R'], ['Bob Tan', 7, 'RM', 56, 'R'],
            ['Shah Rizan', 9, 'ST', 59, 'R', ['aerial-threat']], ['Pak Lah', 10, 'ST', 57, 'B']
        ],
        bench: [['Johari Sani', 12, 'GK', 51, 'R'], ['Faizal Omar', 14, 'CB', 52, 'R'], ['Kok Wai', 15, 'CM', 53, 'R'], ['Mani Raj', 16, 'RM', 52, 'R'], ['Zack Hassan', 17, 'ST', 54, 'L'], ['Hisham Noor', 18, 'LB', 50, 'L'], ['Danny Ong', 19, 'CAM', 53, 'R']]
    },
    {
        id: 'malaysian-league',
        name: 'Malaysian League XI',
        short: 'MLX',
        tagline: 'Inspired by the local top flight',
        identity: 'Physical and organised. Wins duels, competes for every second ball.',
        difficulty: 'Moderate',
        colour: '#facc15',
        kitKey: 'malaysian',
        source: 'fictional',
        formationId: '4-2-3-1',
        tactics: { preset: 'balanced', mentality: 'balanced', pressing: 'standard', tempo: 'normal', width: 'balanced', line: 'standard' },
        tilt: { phy: 5, pac: 2, dri: -2, pas: -1 },
        starters: [
            ['Firdaus Rahim', 1, 'GK', 66, 'R', ['safe-hands']], ['Haziq Aiman', 3, 'LB', 65, 'L'], ['Syafiq Zulkifli', 4, 'CB', 68, 'R', ['the-wall']], ['Gurdev Singh', 5, 'CB', 67, 'R'], ['Danial Azhar', 2, 'RB', 65, 'R'],
            ['Hakimi Ismail', 6, 'CDM', 68, 'R', ['ball-winner']], ['Izzat Kamarul', 8, 'CDM', 66, 'R'],
            ['Kumaresan Nair', 11, 'LM', 67, 'L', ['speedster']], ['Faiz Halim', 10, 'CAM', 69, 'R', ['playmaker']], ['Amirul Hakim', 7, 'RM', 67, 'R', ['quick-burst']],
            ['Shahrul Nizam', 9, 'ST', 70, 'R', ['fox-in-the-box']]
        ],
        bench: [['Aidil Sufian', 22, 'GK', 62, 'R'], ['Lee Jun Hao', 15, 'CB', 63, 'R'], ['Nazmi Faiz', 16, 'CM', 64, 'R'], ['Arvin Raj', 17, 'LW', 64, 'L'], ['Hafiz Rosli', 19, 'ST', 65, 'R'], ['Ikhwan Azmi', 13, 'RB', 62, 'R'], ['Wong Kah Lok', 14, 'CAM', 63, 'B']]
    },
    {
        id: 'asian-all-stars',
        name: 'Asian All-Stars',
        short: 'ASA',
        tagline: 'A continental select side',
        identity: 'Quick transitions and short combinations. Dangerous on the break.',
        difficulty: 'Hard',
        colour: '#dc2626',
        kitKey: 'asian',
        source: 'fictional',
        formationId: '4-3-3',
        tactics: { preset: 'custom', mentality: 'attacking', pressing: 'standard', tempo: 'fast', width: 'wide', line: 'standard' },
        tilt: { pac: 4, dri: 3, pas: 2, phy: -5 },
        starters: [
            ['Takeru Ando', 1, 'GK', 74, 'R', ['quick-reflexes']], ['Minh Tran', 3, 'LB', 73, 'L', ['speedster']], ['Reza Karimi', 4, 'CB', 75, 'R', ['interceptor']], ['Seo Jin-woo', 5, 'CB', 74, 'R'], ['Arjun Mehta', 2, 'RB', 72, 'R'],
            ['Kenji Morita', 8, 'CM', 76, 'R', ['relentless-press', 'engine']], ['Farhan Qureshi', 6, 'CM', 75, 'R', ['press-resistant']], ['Haruto Sato', 10, 'CM', 78, 'L', ['playmaker', 'through-ball-specialist']],
            ['Lim Wei Jie', 11, 'LW', 76, 'L', ['trickster']], ['Yusuf Al-Amin', 9, 'ST', 78, 'R', ['clinical-finisher']], ['Park Do-hyun', 7, 'RW', 77, 'R', ['quick-burst']]
        ],
        bench: [['Ali Rezaei', 12, 'GK', 71, 'R'], ['Daichi Kimura', 14, 'CB', 72, 'R'], ['Nguyen Bao', 15, 'CDM', 72, 'R', ['ball-winner']], ['Sanjay Patel', 16, 'CAM', 73, 'R'], ['Chen Yu', 17, 'RW', 73, 'L'], ['Omar Haddad', 18, 'ST', 74, 'R'], ['Rafi Hossain', 19, 'LB', 71, 'L']]
    },
    {
        id: 'european-elite',
        name: 'European Elite XI',
        short: 'EUR',
        tagline: 'A disciplined continental select',
        identity: 'Coordinated high press and a compact block. Rarely gives the ball away.',
        difficulty: 'Very hard',
        colour: '#38bdf8',
        kitKey: 'european',
        source: 'fictional',
        formationId: '4-3-3-holding',
        tactics: { preset: 'custom', mentality: 'balanced', pressing: 'high', tempo: 'normal', width: 'balanced', line: 'high' },
        tilt: { def: 3, pas: 3, pac: -2 },
        starters: [
            ['Tomas Varga', 1, 'GK', 82, 'R', ['sweeper-keeper']], ['Erik Lindqvist', 3, 'LB', 81, 'L'], ['Luca Moretti', 4, 'CB', 84, 'R', ['the-wall']], ['Samuel Okafor', 5, 'CB', 83, 'R', ['last-man']], ['Julien Delacroix', 2, 'RB', 81, 'R'],
            ['Felix Brandt', 6, 'CDM', 84, 'R', ['ball-winner', 'press-resistant']], ['Rui Ferreira', 8, 'CM', 85, 'R', ['maestro']], ['Ivan Kovač', 10, 'CM', 83, 'L', ['through-ball-specialist']],
            ['Conor Halloran', 11, 'LW', 83, 'L', ['trickster']], ['Mathis Dumont', 9, 'ST', 85, 'R', ['clinical-finisher', 'penalty-taker']], ['Marco Esposito', 7, 'RW', 84, 'R', ['speedster']]
        ],
        bench: [['Jan Novotny', 12, 'GK', 79, 'R'], ['Pieter de Wit', 14, 'CB', 80, 'R'], ['Henrik Strand', 15, 'CM', 80, 'R', ['engine']], ['Álvaro Ruiz', 16, 'CAM', 81, 'L', ['free-kick-specialist']], ['Oskar Nowak', 17, 'LW', 80, 'L'], ['Dario Conti', 18, 'ST', 81, 'R'], ['Lukas Weber', 19, 'RB', 79, 'R']]
    },
    {
        id: 'world',
        name: 'World XI',
        short: 'WLD',
        tagline: 'A fictional global all-star side',
        identity: 'Elite in every position. Intelligent movement and individual brilliance.',
        difficulty: 'Elite',
        colour: '#a855f7',
        kitKey: 'world',
        source: 'fictional',
        formationId: '4-2-3-1',
        tactics: presetTactics('balanced'),
        tilt: { sho: 2, dri: 3 },
        starters: [
            ['Diego Valcárcel', 1, 'GK', 88, 'R', ['quick-reflexes', 'penalty-stopper']], ['Kofi Mensah', 3, 'LB', 87, 'L', ['speedster']], ['Anders Halvorsen', 4, 'CB', 90, 'R', ['the-wall', 'interceptor']], ['Mateo Castillo', 5, 'CB', 89, 'R', ['last-man']], ['Lucas Moreau', 2, 'RB', 87, 'R'],
            ['Tunde Adeyemi', 6, 'CDM', 89, 'R', ['ball-winner', 'engine']], ['Paolo Benedetti', 8, 'CDM', 88, 'R', ['maestro', 'long-ball-specialist']],
            ['Hiro Ishikawa', 11, 'LM', 89, 'L', ['trickster', 'quick-burst']], ['Viktor Novak', 10, 'CAM', 91, 'R', ['playmaker', 'free-kick-specialist']], ['Rafael Duarte', 7, 'RM', 90, 'R', ['speedster', 'trickster']],
            ['Emeka Okonkwo', 9, 'ST', 92, 'R', ['clinical-finisher', 'aerial-threat', 'penalty-taker']]
        ],
        bench: [['Ivo Petrović', 12, 'GK', 85, 'R'], ['Sami Haddadi', 14, 'CB', 86, 'R'], ['Jonas Berg', 15, 'CM', 86, 'R', ['press-resistant']], ['Marcelo Paiva', 16, 'CAM', 87, 'L', ['trivela']], ['Kwame Asante', 17, 'LW', 87, 'L'], ['Arda Yilmaz', 18, 'ST', 87, 'R', ['long-shot-specialist']], ['Noah Fischer', 19, 'RB', 85, 'R']]
    }
]

const toPlayer = (definition: Definition, row: Row, starter: boolean): OpponentPlayer => {
    const [name, number, position, overall, foot, playstyles = []] = row
    return {
        id: `${definition.id}-${number}`,
        name,
        number,
        position,
        overall,
        foot: FOOT[foot],
        attributes: profileAttributes(position, overall, personalTilt(name, definition.tilt)),
        playstyles,
        starter
    }
}

export const OPPONENTS: Opponent[] = DEFINITIONS.map(({ starters, bench, ...definition }) => {
    const players = [...starters.map((row) => toPlayer({ ...definition, starters, bench }, row, true)), ...bench.map((row) => toPlayer({ ...definition, starters, bench }, row, false))]
    const overall = Math.round(players.filter((player) => player.starter).reduce((sum, player) => sum + player.overall, 0) / 11)
    return { ...definition, players, overall }
})

export const findOpponent = (id: string) => OPPONENTS.find((opponent) => opponent.id === id) ?? OPPONENTS[0]!

const toInput = (player: OpponentPlayer, slotPosition: Position, slotX: number): SimPlayerInput => ({
    id: player.id,
    name: player.name,
    number: player.number,
    position: player.position,
    slotPosition,
    slotX,
    attributes: player.attributes,
    fitMultiplier: 1,
    playstyles: player.playstyles,
    heightCm: null,
    guest: false,
    secondaryPositions: [],
    preferredFoot: player.foot
})

export const opponentSide = (opponent: Opponent): SimSideInput => {
    const formation = findFormation(opponent.formationId)
    const starters = opponent.players.filter((player) => player.starter)
    return {
        name: opponent.name,
        formation: engineFormation(formation),
        style: 'balanced',
        starters: formation.slots.map((slot, index) => toInput(starters[index]!, slot.position, slot.x)),
        bench: opponent.players.filter((player) => !player.starter).map((player) => toInput(player, player.position, 50)),
        captainId: null
    }
}
