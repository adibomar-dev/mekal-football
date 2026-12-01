import type { MatchEvent } from '../simulation/live/types.js'
import { BIG_SAVE } from './highlights.js'

export interface CommentaryContext {
    name: (id: string | null) => string
    team: (side: MatchEvent['side']) => string
}

const pick = (event: MatchEvent, options: string[]) => options[event.id % options.length]!

const ROUTE: Record<string, string> = {
    through_ball: 'through ball',
    cross: 'cross',
    cutback: 'cutback',
    switch_of_play: 'switch of play',
    line_breaking_pass: 'line-breaking pass',
    long_kick: 'long ball'
}

const FINISH: Record<string, string[]> = {
    through_ball: ['races clear and slots it home', 'is in behind and finishes calmly'],
    cutback: ['meets the cutback and sweeps it in', 'arrives on the pull-back and scores'],
    cross: ['gets on the end of the cross', 'attacks the delivery and buries it'],
    rebound: ['pounces on the rebound', 'is first to the loose ball'],
    second_ball: ['reacts first to the second ball and scores', 'picks up the loose ball and fires in'],
    long_shot: ['scores from distance', 'lets fly from outside the box and it goes in'],
    set_piece: ['scores from the set piece', 'finishes off the set-piece routine'],
    direct_free_kick: ['curls the free kick in', 'scores direct from the free kick'],
    penalty: ['converts the penalty', 'sends the keeper the wrong way']
}

// Turns canonical events into short lines. Returns null for events that are not worth a line on their own.
export const describe = (event: MatchEvent, { name, team }: CommentaryContext, detailed: boolean): string | null => {
    const player = name(event.playerId)
    const other = name(event.secondaryId)
    switch (event.type) {
        case 'kickoff':
            return event.t < 5 ? `Kick-off! ${team('home')} get us under way.` : null
        case 'half_time':
            return `Half-time. ${team('home')} ${event.score.home}–${event.score.away} ${team('away')}.`
        case 'full_time':
            return `Full-time. ${team('home')} ${event.score.home}–${event.score.away} ${team('away')}.`
        case 'goal': {
            const how = pick(event, FINISH[event.route ?? ''] ?? ['scores', 'finds the net'])
            return `GOAL! ${player} ${how}.${event.secondaryId ? ` Assist: ${other}.` : ''} ${event.score.home}–${event.score.away}.`
        }
        case 'shot':
            return detailed ? pick(event, [`${player} shoots…`, `${player} goes for goal…`, `${player} pulls the trigger…`]) : null
        case 'save':
            return event.outcome === 'goalkeeper_spill' ? `${player} parries ${other}'s effort. Loose ball!` : pick(event, [`Saved! ${player} denies ${other}.`, `${player} gets down to keep out ${other}.`, `Big stop from ${player}.`])
        case 'miss':
            return event.outcome?.endsWith('deflected_behind') ? `${player}'s shot is deflected behind. Corner.` : pick(event, [`${player} drags it wide.`, `Over the bar from ${player}.`, `${player} can't keep it on target.`])
        case 'blocked':
            return `${player} blocks ${other}'s shot.`
        case 'penalty':
            if (event.outcome === 'goal') return `Penalty to ${team(event.side)}. ${player} steps up…`
            if (event.outcome === 'miss') return `${player} misses the penalty!`
            return `Saved! ${other} keeps out ${player}'s penalty.`
        case 'pass':
            if (!detailed) return null
            return event.route && ROUTE[event.route] ? `${player} with a ${ROUTE[event.route]}.` : null
        case 'interception':
            return detailed ? pick(event, [`${player} reads it and intercepts.`, `${player} cuts out the pass.`]) : null
        case 'tackle':
            // A tackle only carries a trait when the trait decided it (Ball Winner): one line, with the trait's flavour.
            if (event.playstyles.includes('ball-winner')) return detailed ? pick(event, [`${player} times the challenge perfectly and wins a crucial tackle on ${other}.`, `${player} steps in and wins the ball off ${other}.`]) : null
            return detailed ? pick(event, [`${player} wins it back from ${other}.`, `Strong tackle by ${player}.`]) : null
        case 'trait':
            // Genuine trait effects. Tackles are described on the tackle itself, so only effects without their own line appear here.
            if (event.trait?.id === 'quick-burst' && event.trait.result === 'success') return detailed ? pick(event, [`${player} bursts clear of ${other}.`, `A sharp first step from ${player} leaves ${other} behind.`]) : null
            return null
        case 'foul':
            return detailed ? `Foul by ${player} on ${other}.` : null
        case 'yellow_card':
            return event.outcome === 'second_yellow' ? `Second yellow for ${player}!` : `Yellow card for ${player}.`
        case 'red_card':
            return `${player} is sent off! ${team(event.side)} are down to ten.`
        case 'corner':
            return detailed ? `Corner to ${team(event.side)}. ${player} to take.` : null
        case 'free_kick':
            return event.outcome === 'direct' ? `${player} lines up the free kick…` : null
        case 'keeper_claim':
            return detailed ? `${player} comes out to claim.` : null
        case 'substitution':
            return `Change for ${team(event.side)}: ${player} on, ${other} off.`
        case 'injury':
            return `${player} is down injured.`
        case 'tactical_change':
            return event.side === 'home' ? 'Tactical change from the Mekal bench.' : `${team(event.side)} adjust their approach.`
        case 'formation_change':
            return `${team(event.side)} switch to ${event.outcome}.`
        default:
            return null
    }
}

// Events that always belong in the timeline once revealed.
export const isTimelineEvent = (event: MatchEvent) => ['goal', 'red_card', 'yellow_card', 'substitution', 'half_time', 'full_time', 'penalty', 'injury', 'formation_change'].includes(event.type) || (event.type === 'save' && (event.chance ?? 0) >= BIG_SAVE)
