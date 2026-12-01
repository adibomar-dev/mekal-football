import { attemptBlock, attemptIntercept } from '../actions/intercept.js'
import { attemptControl } from '../actions/receive.js'
import { attemptClaim, attemptSave, keeperReach } from '../actions/save.js'
import { executeShot, shotAim } from '../actions/shoot.js'
import { attemptTackle, wantsToTackle } from '../actions/tackle.js'
import type { MatchCoreConfig } from '../config/index.js'
import type { MatchState, PlayerState, Side } from '../types.js'
import { closestOnSegment, distance } from '../utils/geometry.js'
import { between } from '../utils/random.js'
import { deflectBall, giveControl, type BallSegment } from './ball.js'
import { emit } from './events.js'
import { attackDir, goalCentre, inPenaltyArea, other, shotXg } from './evaluation.js'

// Who has the ball. Control is only ever gained by a player the ball physically passes within reach of,
// after a first-touch, interception or save roll. A pass belongs to nobody while it travels.

const canPlay = (state: MatchState, player: PlayerState) => player.onPitch && state.t >= player.readyAt && state.t >= player.stunnedUntil

const usesHands = (state: MatchState, player: PlayerState, config: MatchCoreConfig) =>
    player.goalkeeper && inPenaltyArea(state, player.side, player.pos, config)

// Records who controls the ball now and keeps team possession in step. Returns the side that last had control.
const gained = (state: MatchState, player: PlayerState, config: MatchCoreConfig, route: string | null, fromId: string | null) => {
    const previous = state.possession.lastSide
    if (state.possession.side !== player.side) state.possession = { side: player.side, since: state.t, lastControl: state.t, lastSide: player.side }
    state.possession.lastControl = state.t
    state.possession.lastSide = player.side
    state.lastReception = { playerId: player.id, fromId, route: route ?? 'open_play', t: state.t }
    player.nextDecisionAt = state.t + (state.ball.held ? between(state.random, ...config.rules.keeperHold) : config.decisions.receiveSettle)
    return previous
}

const reachFor = (state: MatchState, player: PlayerState, z: number, config: MatchCoreConfig) => {
    const ball = config.ball
    if (usesHands(state, player, config)) {
        if (state.ball.action?.kind === 'shot' && state.ball.action.side !== player.side) return z <= config.rules.pitch.crossbar + 0.4 ? keeperReach(state, player, config) : 0
        return z <= config.rules.pitch.crossbar + 0.5 ? Math.max(ball.controlRadius, player.caps.claimReach) : 0
    }
    if (z <= ball.chestHeight) return ball.controlRadius
    if (z <= ball.headHeight + player.caps.jumpReach) return ball.controlRadius * 0.9
    return 0
}

// A header by an attacker in the box becomes a header at goal; otherwise the ball is nodded on or cleared.
const header = (state: MatchState, player: PlayerState, contact: { x: number; y: number }, attacking: boolean, config: MatchCoreConfig) => {
    state.ball.pos = { ...contact }
    const goal = goalCentre(state, player.side, config)
    if (attacking && inPenaltyArea(state, other(player.side), player.pos, config) && distance(player.pos, goal) < 14) {
        const xg = shotXg(state, player, player.pos, config) * config.decisions.xg.headerFactor
        state.lastReception = { playerId: player.id, fromId: state.ball.action?.byId ?? null, route: 'cross', t: state.t }
        executeShot(state, player, shotAim(state, player, config), xg, config, true)
        return
    }
    // Defensive header: away from the own goal and towards the wings.
    const away = attackDir(state, player.side) > 0 ? 0 : Math.PI
    deflectBall(state, player, away + (player.pos.y < config.rules.pitch.width / 2 ? -0.5 : 0.5), 11 + state.random() * 5, config, 3 + state.random() * 2)
}

// Checks every player the ball passed within reach of during this step, in the order the ball reached them.
// Returns true when a contact changed the ball (the boundary check is then skipped for this step).
export const resolveContacts = (state: MatchState, segment: BallSegment, config: MatchCoreConfig) => {
    const ball = state.ball
    if (ball.status !== 'flight' && ball.status !== 'loose') return false
    const candidates = state.players
        .filter((player) => canPlay(state, player))
        .map((player) => {
            const near = closestOnSegment(player.pos, segment.from, segment.to)
            const z = segment.z0 + (segment.z1 - segment.z0) * near.s
            return { player, near, z, reach: reachFor(state, player, z, config) }
        })
        .filter((candidate) => candidate.reach > 0 && candidate.near.distance <= candidate.reach)
        .sort((a, b) => a.near.s - b.near.s || a.near.distance - b.near.distance)

    for (const { player, near, z, reach } of candidates) {
        // One attempt per pass of the ball: the player can try again only after the retry delay.
        player.readyAt = state.t + config.decisions.contests.retryDelay
        const action = ball.action
        const sameTeam = action ? action.side === player.side : ball.lastTouch?.side === player.side
        const hands = usesHands(state, player, config)
        const offset = near.distance / reach

        if (action?.kind === 'shot') {
            if (sameTeam) continue
            if (hands) {
                const result = attemptSave(state, player, near.point, near.distance, config)
                if (result === 'beaten') continue
                emit(state, { type: 'save', side: player.side, playerId: player.id, secondaryId: action.byId, outcome: result === 'held' ? 'caught' : 'goalkeeper_spill', chance: action.xg })
                if (result === 'held') gained(state, player, config, null, null)
                return true
            }
            if (attemptBlock(state, player, near.point, offset, config)) {
                emit(state, { type: 'blocked', side: player.side, playerId: player.id, secondaryId: action.byId, chance: action.xg })
                return true
            }
            continue
        }

        if (hands && !sameTeam) {
            if (z > config.ball.chestHeight) {
                const result = attemptClaim(state, player, near.point, config)
                emit(state, { type: 'keeper_claim', side: player.side, playerId: player.id, outcome: result })
                if (result === 'held') gained(state, player, config, null, null)
                return true
            }
            ball.pos = { ...near.point }
            giveControl(state, player, true)
            if (action?.kind === 'pass') emit(state, { type: 'interception', side: player.side, playerId: player.id, secondaryId: action.byId, outcome: 'keeper' })
            gained(state, player, config, null, null)
            return true
        }

        if (z > config.ball.chestHeight) {
            header(state, player, near.point, sameTeam && action?.kind === 'pass', config)
            return true
        }

        if (action?.kind === 'pass' && sameTeam) {
            if (attemptControl(state, player, near.point, config)) {
                emit(state, { type: 'pass_completed', side: player.side, playerId: player.id, secondaryId: action.byId, route: action.route })
                gained(state, player, config, action.route === 'corner' ? 'set_piece' : action.route, action.byId)
            }
            return true
        }

        if (action?.kind === 'pass' && !sameTeam) {
            const result = attemptIntercept(state, player, near.point, offset, config)
            if (result === 'missed') continue
            if (result === 'won') {
                emit(state, { type: 'interception', side: player.side, playerId: player.id, secondaryId: action.byId })
                gained(state, player, config, null, null)
            }
            return true
        }

        // Loose or deflected ball.
        const lastTouch = ball.lastTouch
        if (attemptControl(state, player, near.point, config)) {
            const previous = gained(state, player, config, lastTouch && lastTouch.side !== player.side ? 'rebound' : 'open_play', null)
            if (previous !== player.side) emit(state, { type: 'possession_change', side: player.side, playerId: player.id, secondaryId: lastTouch && lastTouch.side !== player.side ? lastTouch.id : null, outcome: 'loose_ball' })
            if (lastTouch && lastTouch.side !== player.side) state.lastReception = { playerId: player.id, fromId: null, route: 'rebound', t: state.t }
        }
        return true
    }
    return false
}

// Defenders close enough to a carrier (and willing: pressing, covering or chasing) try to tackle.
export const resolveTackles = (state: MatchState, config: MatchCoreConfig) => {
    const ball = state.ball
    if (ball.status !== 'controlled' || ball.held) return
    const carrier = state.players.find((player) => player.id === ball.ownerId)
    if (!carrier) return
    const range = config.decisions.contests.tackleRange
    const toGoal = distance(carrier.pos, goalCentre(state, carrier.side, config))
    const challenger = state.players
        .filter((player) => player.onPitch && player.side !== carrier.side && canPlay(state, player) && ['press', 'cover', 'chase'].includes(player.intent.kind))
        .filter((player) => distance(player.pos, ball.pos) <= range && wantsToTackle(player, carrier, toGoal, config))
        .sort((a, b) => distance(a.pos, ball.pos) - distance(b.pos, ball.pos))[0]
    if (!challenger) return
    if (attemptTackle(state, challenger, carrier, config)) state.possession.lastControl = state.t
}

// Possession bookkeeping per step: contested after a while with nobody in control, and time-in-possession.
export const updatePossession = (state: MatchState, config: MatchCoreConfig, dt: number) => {
    const ball = state.ball
    if (ball.status === 'controlled') state.possession.lastControl = state.t
    else if (ball.action?.kind !== 'pass' && state.possession.side && state.t - state.possession.lastControl > config.positioning.contestedAfter) {
        state.possession = { ...state.possession, side: null, since: state.t }
    }
    const side = state.possession.side
    if (side && state.lifecycle === 'open_play') state.possessionTime[side] += dt
}

// Team phases follow possession; transitions last positioning.transitionTime after a change.
export const updatePhases = (state: MatchState, config: MatchCoreConfig) => {
    ;(['home', 'away'] as Side[]).forEach((side) => {
        const team = state.teams[side]
        if (state.lifecycle !== 'open_play') team.phase = 'dead_ball'
        else if (!state.possession.side) team.phase = 'contested'
        else {
            const fresh = state.t - state.possession.since < config.positioning.transitionTime
            if (state.possession.side === side) team.phase = fresh ? 'attacking_transition' : 'attacking'
            else team.phase = fresh ? 'defensive_transition' : 'defending'
        }
    })
}
