import type { CharacterMetadata } from './metadata.js'
import { ScriptBuilder, type BuilderSetup, type SquadSlot } from './scriptBuilder.js'
import type { HighlightScript, TeamInfo } from './types.js'

const KITS = 'Characters/Kits/Male/'

export const HOME: TeamInfo = { side: 'home', name: 'Mekal FC', short: 'MEK', kit: `${KITS}Mekal/Mekal_Home.png`, goalkeeperKit: `${KITS}Mekal/Mekal_GK_Green.png` }
export const AWAY: TeamInfo = { side: 'away', name: 'European Elite XI', short: 'EUR', kit: `${KITS}Plain/Plain_SkyBlue.png`, goalkeeperKit: `${KITS}Goalkeeper/GK_Orange.png` }

// Positions are in each team's own frame (attacking towards +x); the builder mirrors the away side.
const HOME_SQUAD: SquadSlot[] = [
    { number: 1, name: 'Guest GK', base: { x: 5, y: 34 }, goalkeeper: true },
    { number: 3, name: 'Guest LB', base: { x: 24, y: 12 } },
    { number: 4, name: 'Hanir Hamzah', base: { x: 20, y: 27 } },
    { number: 5, name: 'Matt Fauzy', base: { x: 20, y: 41 } },
    { number: 2, name: 'Guest RB', base: { x: 24, y: 56 } },
    { number: 6, name: 'Adib', base: { x: 36, y: 34 } },
    { number: 10, name: 'Riduwan', base: { x: 43, y: 22 } },
    { number: 8, name: 'Hafiz Najib', base: { x: 43, y: 46 } },
    { number: 11, name: 'Arif', base: { x: 58, y: 12 } },
    { number: 9, name: 'Najhan', base: { x: 63, y: 34 } },
    { number: 7, name: 'Iman', base: { x: 58, y: 56 } }
]

const AWAY_SQUAD: SquadSlot[] = [
    { number: 1, name: 'Varga', base: { x: 5, y: 34 }, goalkeeper: true },
    { number: 3, name: 'Lindqvist', base: { x: 24, y: 12 } },
    { number: 4, name: 'Moretti', base: { x: 20, y: 27 } },
    { number: 5, name: 'Okafor', base: { x: 20, y: 41 } },
    { number: 2, name: 'Delacroix', base: { x: 24, y: 56 } },
    { number: 6, name: 'Brandt', base: { x: 31, y: 34 } },
    { number: 10, name: 'Ferreira', base: { x: 42, y: 22 } },
    { number: 8, name: 'Kovač', base: { x: 42, y: 46 } },
    { number: 11, name: 'Halloran', base: { x: 57, y: 12 } },
    { number: 9, name: 'Dumont', base: { x: 61, y: 34 } },
    { number: 7, name: 'Esposito', base: { x: 57, y: 56 } }
]

const setup = (id: string, title: string, startClock: number, startScore: { home: number; away: number }): BuilderSetup => ({ id, title, home: HOME, away: AWAY, homeSquad: HOME_SQUAD, awaySquad: AWAY_SQUAD, startClock, startScore })

const buildUpGoal = (meta: CharacterMetadata) => {
    const s = new ScriptBuilder(meta, setup('build-up-goal', 'Build-up goal', 23 * 60 + 12, { home: 0, away: 0 }))
    s.start('home-5', { 'home-5': { x: 28, y: 42 } })
    s.say('Matt Fauzy brings it out from the back.')
    s.carry(1.4, { x: 33, y: 41 })
    s.pass('home-5', 'home-6', { x: 42, y: 34 }, { moves: { 'home-6': { x: 42, y: 34 } } })
    s.say('Adib takes it on the half-turn.')
    s.carry(1.3, { x: 49, y: 33 }, { 'home-7': { x: 64, y: 57 }, 'home-9': { x: 72, y: 36 } })
    s.pass('home-6', 'home-7', { x: 66, y: 56 })
    s.say('Out wide to Iman, space to run into.')
    s.carry(2.4, { x: 84, y: 58 }, { 'home-9': { x: 86, y: 40 }, 'home-11': { x: 84, y: 20 }, 'home-8': { x: 74, y: 48 } })
    s.carry(0.8, { x: 88, y: 57 }, { 'home-9': { x: 92, y: 37 } })
    s.pass('home-7', 'home-9', { x: 93, y: 37 }, { moves: { 'home-11': { x: 90, y: 24 } } })
    s.say('Iman cuts it back. Najhan…')
    s.shoot('home-9', { x: 105.2, y: 31.6 }, 'goal')
    s.say('GOAL! Najhan finishes into the far corner!')
    s.celebrate('home-9', { x: 96, y: 60 }, 4.5)
    return s.build()
}

const keeperSave = (meta: CharacterMetadata) => {
    const s = new ScriptBuilder(meta, setup('keeper-save', 'Big save', 58 * 60 + 40, { home: 1, away: 0 }))
    s.start('home-10', { 'home-10': { x: 48, y: 24 } })
    s.say('Riduwan drives forward through midfield.')
    s.carry(1.8, { x: 58, y: 21 }, { 'home-11': { x: 70, y: 10 }, 'home-9': { x: 74, y: 32 } })
    s.pass('home-10', 'home-11', { x: 72, y: 11 })
    s.say('Arif gets in behind on the left.')
    s.carry(2.2, { x: 86, y: 15 }, { 'home-9': { x: 90, y: 30 }, 'home-7': { x: 84, y: 50 }, 'home-10': { x: 76, y: 26 } })
    s.pass('home-11', 'home-9', { x: 92, y: 31 }, { lofted: true, moves: { 'home-7': { x: 88, y: 44 } } })
    s.say('Lifted into Najhan…')
    s.carry(0.5, { x: 93, y: 32 })
    s.shoot('home-9', { x: 104.4, y: 36.4 }, 'save')
    s.say('What a save from Varga! He holds on.')
    s.focus('away-1', 2.6)
    s.hold(3, { 'home-9': { x: 96, y: 33 } })
    return s.build()
}

const interceptCounter = (meta: CharacterMetadata) => {
    const s = new ScriptBuilder(meta, setup('intercept-counter', 'Counter-attack', 71 * 60 + 5, { home: 1, away: 0 }))
    s.start('away-8', { 'away-8': { x: 58, y: 26 } })
    s.say('European Elite probing in midfield.')
    s.carry(1.6, { x: 55, y: 28 }, { 'away-9': { x: 36, y: 36 }, 'away-6': { x: 56, y: 37 }, 'home-6': { x: 37, y: 33 } })
    s.pass('away-8', 'away-6', { x: 55, y: 37 }, { moves: { 'home-6': { x: 38, y: 34 } } })
    s.carry(1, { x: 52, y: 36 }, { 'away-9': { x: 34, y: 35 }, 'home-6': { x: 39, y: 34 } })
    s.intercept('away-6', 'home-6', { x: 41, y: 35 })
    s.say('Adib reads it and steps in! Mekal can break.')
    s.carry(0.8, { x: 41, y: 33 }, { 'home-11': { x: 54, y: 14 }, 'home-9': { x: 56, y: 30 } })
    s.pass('home-6', 'home-11', { x: 62, y: 13 }, { lofted: true, moves: { 'home-9': { x: 66, y: 30 } } })
    s.say('Arif is away down the left!')
    s.carry(2.6, { x: 82, y: 17 }, { 'home-9': { x: 86, y: 31 }, 'home-7': { x: 80, y: 48 } })
    s.pass('home-11', 'home-9', { x: 88, y: 30 })
    s.shoot('home-9', { x: 105.5, y: 28.6 }, 'wide')
    s.say('Najhan shoots… just wide of the post!')
    s.hold(2.6, { 'home-9': { x: 92, y: 28 } })
    return s.build()
}

export const buildHighlights = (meta: CharacterMetadata): HighlightScript[] => [buildUpGoal(meta), keeperSave(meta), interceptCounter(meta)]
