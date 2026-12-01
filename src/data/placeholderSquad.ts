// TEMPORARY: test players so the Mekal XI and match simulator can be tried with a full squad.
// Every name ends in " - Test". Remove this file and its import in SquadView.vue once simulation testing is complete.
import { PLAYSTYLES, type PlaystyleId } from '@/constants/playstyles'
import type { Attributes, Player, Position, PreferredFoot } from '@/types/player'
import { computeOverall, positionGroup, suggestedRarity } from '@/utils/playerRating'

type Row = [label: string, position: Position, attributes: Attributes, foot: PreferredFoot, secondary: Position[], traits: PlaystyleId[]]

const a = (pac: number, sho: number, pas: number, dri: number, def: number, phy: number): Attributes => ({ pac, sho, pas, dri, def, phy })

const SQUAD: Row[] = [
    ['Keeper A', 'GK', a(76, 82, 70, 86, 62, 74), 'right', [], ['safe-hands', 'quick-reflexes']],
    ['Keeper B', 'GK', a(70, 72, 78, 74, 76, 68), 'left', [], ['sweeper-keeper']],
    ['Keeper C', 'GK', a(64, 64, 58, 76, 50, 64), 'right', [], ['penalty-stopper']],
    ['Centre Back A', 'CB', a(66, 42, 62, 52, 84, 82), 'right', ['CDM'], ['the-wall', 'last-man']],
    ['Centre Back B', 'CB', a(62, 40, 60, 50, 80, 76), 'left', ['LB'], ['interceptor', 'ball-winner']],
    ['Centre Back C', 'CB', a(70, 44, 66, 56, 76, 80), 'right', [], ['enforcer', 'aerial-threat']],
    ['Centre Back D', 'CB', a(58, 38, 54, 46, 70, 70), 'right', [], []],
    ['Left Back A', 'LB', a(80, 48, 76, 68, 72, 66), 'left', ['LWB', 'LM'], ['quick-burst', 'pinpoint-crosser']],
    ['Left Back B', 'LB', a(72, 44, 62, 60, 66, 64), 'left', ['LWB'], []],
    ['Right Back A', 'RB', a(82, 46, 70, 70, 72, 68), 'right', ['RWB', 'RM'], ['quick-burst', 'relentless-press']],
    ['Right Back B', 'RB', a(70, 44, 60, 58, 68, 66), 'right', ['RWB'], []],
    ['Wing Back L', 'LWB', a(78, 52, 70, 70, 64, 76), 'left', ['LB', 'LM'], ['engine']],
    ['Wing Back R', 'RWB', a(78, 52, 70, 70, 64, 76), 'right', ['RB', 'RM'], ['engine']],
    ['Holding Mid A', 'CDM', a(64, 56, 76, 66, 82, 80), 'right', ['CM', 'CB'], ['ball-winner', 'interceptor', 'long-ball-specialist']],
    ['Holding Mid B', 'CDM', a(72, 52, 68, 60, 74, 76), 'right', ['CM'], ['relentless-press']],
    ['Midfielder A', 'CM', a(70, 70, 86, 82, 62, 70), 'right', ['CAM', 'CDM'], ['playmaker', 'maestro', 'through-ball-specialist']],
    ['Midfielder B', 'CM', a(72, 72, 74, 76, 66, 78), 'both', ['CDM'], ['engine', 'press-resistant']],
    ['Midfielder C', 'CM', a(64, 64, 76, 66, 58, 64), 'left', ['LM'], ['dead-ball-specialist']],
    ['Playmaker A', 'CAM', a(74, 80, 84, 86, 42, 60), 'left', ['CM', 'CF'], ['trickster', 'long-shot-specialist', 'free-kick-specialist']],
    ['Left Mid A', 'LM', a(86, 68, 76, 80, 46, 60), 'left', ['LW', 'LB'], ['speedster', 'pinpoint-crosser']],
    ['Right Mid A', 'RM', a(84, 66, 74, 78, 46, 60), 'right', ['RW', 'RB'], ['quick-burst', 'trivela']],
    ['Left Winger A', 'LW', a(90, 76, 70, 86, 38, 58), 'right', ['LM', 'ST'], ['speedster', 'trickster', 'close-control']],
    ['Right Winger A', 'RW', a(88, 74, 72, 84, 38, 58), 'left', ['RM', 'CAM'], ['quick-burst', 'close-control', 'trivela']],
    ['Forward A', 'CF', a(76, 80, 78, 82, 40, 72), 'right', ['ST', 'CAM'], ['press-resistant', 'acrobatic-finisher']],
    ['Striker A', 'ST', a(84, 88, 62, 78, 38, 76), 'right', ['CF'], ['clinical-finisher', 'fox-in-the-box', 'penalty-taker']],
    ['Striker B', 'ST', a(70, 78, 56, 66, 40, 84), 'left', [], ['aerial-threat', 'enforcer']],
    ['Striker C', 'ST', a(76, 70, 54, 66, 36, 68), 'right', ['LW'], []]
]

const eligible = (id: PlaystyleId, position: Position, attributes: Attributes): boolean => {
    const playstyle = PLAYSTYLES.find((item) => item.id === id)
    if (!playstyle) return false
    if (playstyle.playerType === 'goalkeeper' && position !== 'GK') return false
    if (playstyle.playerType === 'outfield' && position === 'GK') return false
    return Object.entries(playstyle.requires).every(([key, min]) => attributes[key as keyof Attributes] >= (min ?? 0))
}

export const PLACEHOLDER_SQUAD: Player[] = SQUAD.map(([label, position, attributes, foot, secondary, traits], index) => {
    const overall = computeOverall(position, attributes)
    const slug = `placeholder-${label.toLowerCase().replace(/\s+/g, '-')}`
    return {
        id: slug,
        slug,
        name: `${label} - Test`,
        nickname: null,
        shirtNumber: 70 + index,
        position,
        positionGroup: positionGroup(position),
        nationality: 'MY',
        avatarUrl: null,
        attributes,
        overall,
        rarity: suggestedRarity(overall),
        preferredFoot: foot,
        playstyle: null,
        traits: traits.filter((id) => eligible(id, position, attributes)),
        stateOfOrigin: null,
        profile: { fullName: null, secondaryPositions: secondary, heightCm: null, joinedYear: null, favouriteClub: null, favouritePlayer: null, quote: null },
        milestones: { apps: 0, goals: 0, assists: 0, motm: 0 },
        status: 'approved'
    }
})
