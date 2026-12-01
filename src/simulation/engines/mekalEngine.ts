import { RealTimeEngine, type MatchSlice, type MatchSnapshot, type MatchState, type Player, type PlayerAttributes, type RealTimeEngineOptions, type RealTimeMatchEvent, type SimulatedPlayer, type Team, type TeamSide, type Vector2 } from '@bleckert/football-simulator'
import { SIM_CALIBRATION } from '../config.js'
import { PLAYSTYLE_TUNING as T } from '../playstyles/tuning.js'
import type { PlaystyleActivation } from '../types.js'

type Sim = SimulatedPlayer
type AttributeKey = keyof PlayerAttributes

interface BallAction {
    type: 'pass' | 'shot'
    from: Sim
    teamSide: TeamSide
    quality: number
    route?: string
    restartType?: string
    targetPlayer?: Sim
}

interface EngineInternals {
    state: MatchState
    events: RealTimeMatchEvent[]
    snapshots: MatchSnapshot[]
    start(): MatchSnapshot
    tick(): MatchSlice
    shotQuality(player: Sim, distance: number, route: string): number
    passQuality(player: Sim, distance: number, pressure: number): number
    passRouteSelectionBonus(route: string, passer: Sim, receiver: Sim): number
    interceptionChance(defender: Sim, action: BallAction): number
    startPass(passer: Sim, receiver: Sim): RealTimeMatchEvent
    detectTackleOrFoul(carrier: Sim): RealTimeMatchEvent[]
    detectShotBlock(action: BallAction): RealTimeMatchEvent | null
    detectShotOutcome(action: BallAction): RealTimeMatchEvent[]
    detectGoalkeeperSweep(action: BallAction): RealTimeMatchEvent | null
    detectAerialDuel(action: BallAction): RealTimeMatchEvent | null
    executePenalty(): RealTimeMatchEvent[]
    executeCorner(): RealTimeMatchEvent
    executeFreeKick(): RealTimeMatchEvent
    playerSpeed(player: Sim): number
    updateStamina(player: Sim): void
    generateBenchPlayers(team: Team): Player[]
    createBenchPlayers(team: Team, side: TeamSide, tactics: unknown): Sim[]
    createPlayers(team: Team, side: TeamSide, tactics: unknown, players: Player[], kind: string): Sim[]
    stylePassFrequencyBonus(style: string): number
    substitutionCandidate(side: TeamSide): { player: Sim; reason: string } | null
    selectSubstituteFor(player: Sim): Sim | null
    performSubstitution(player: Sim, reason: string, stoppage: boolean): RealTimeMatchEvent | null
    selectRestartTaker(restart: { phase: string; teamSide: TeamSide; position: Vector2 }): Sim
    applyTacticalChange(side: TeamSide, changes: Record<string, unknown>, reason?: string): RealTimeMatchEvent
    applyRoleChange(playerId: string, role: unknown, reason?: string): RealTimeMatchEvent | null
    nearestOpponent(side: TeamSide, point: Vector2): Sim | null
    playersForSide(side: TeamSide): Sim[]
    playersAgainst(side: TeamSide): Sim[]
    goalkeeperFor(side: TeamSide): Sim | null
    oppositeSide(side: TeamSide): TeamSide
    distance(a: Vector2, b: Vector2): number
    random(): number
    attackDirection(side: TeamSide): number
    createEvent(type: string, player?: Sim, secondary?: Sim, outcome?: string, extra?: Record<string, unknown>): RealTimeMatchEvent
}

const EngineBase = RealTimeEngine as unknown as new (home: Team, away: Team, options?: Partial<RealTimeEngineOptions>) => EngineInternals

const has = (styles: string[], ids: readonly string[] | string) => (typeof ids === 'string' ? styles.includes(ids) : ids.some((id) => styles.includes(id)))
const entries = <V>(record: Record<string, V>) => Object.entries(record) as [string, V][]
const MAX_SHOT_BONUS = 0.1
const PITCH_LENGTH = 105

export type SetPieceKind = 'penalty' | 'free_kick' | 'corner'

export class MekalEngine extends EngineBase {
    activations: PlaystyleActivation[] = []
    usage = new Map<string, { playerId: string; playstyle: string; opportunities: number; activations: number }>()
    manualSides = new Set<TeamSide>()
    takers: Record<TeamSide, Partial<Record<SetPieceKind, string>>> = { home: {}, away: {} }
    private pendingSubstitute: Sim | null = null
    private styles: (player: Player) => string[]
    private ids: (player: Player) => string

    constructor(home: Team, away: Team, options: Partial<RealTimeEngineOptions>, styles: (player: Player) => string[], ids: (player: Player) => string) {
        super(home, away, options)
        this.styles = styles
        this.ids = ids
    }

    private stylesOf(sim: Sim | null | undefined) {
        return sim ? this.styles(sim.player) : []
    }

    private usageOf(sim: Sim, playstyle: string) {
        const playerId = this.ids(sim.player)
        const key = `${playerId}|${playstyle}`
        let entry = this.usage.get(key)
        if (!entry) {
            entry = { playerId, playstyle, opportunities: 0, activations: 0 }
            this.usage.set(key, entry)
        }
        return entry
    }

    // A situation where the playstyle could matter, whether or not its condition was met.
    private opportunity(sim: Sim | null | undefined, ids: readonly string[] | Record<string, unknown>) {
        if (!sim) return
        const owned = this.stylesOf(sim)
        const list = Array.isArray(ids) ? ids : Object.keys(ids)
        list.forEach((id) => {
            if (owned.includes(id)) this.usageOf(sim, id).opportunities += 1
        })
    }

    private activate(sim: Sim, playstyle: string, hook: string) {
        this.activations.push({ time: this.state.time, playerId: this.ids(sim.player), playstyle, hook })
        this.usageOf(sim, playstyle).activations += 1
    }

    private withBumps<R>(bumps: [Sim, AttributeKey[], number][], run: () => R) {
        const restore: [PlayerAttributes, AttributeKey, number][] = []
        bumps.forEach(([sim, keys, amount]) => keys.forEach((key) => {
            restore.push([sim.attributes, key, sim.attributes[key]])
            sim.attributes[key] = Math.min(20, sim.attributes[key] + amount)
        }))
        try {
            return run()
        } finally {
            restore.reverse().forEach(([attributes, key, value]) => { attributes[key] = value })
        }
    }

    private bumpFor(sim: Sim, table: Record<string, number>) {
        const styles = this.stylesOf(sim)
        const matches = entries(table).filter(([id]) => styles.includes(id))
        return { amount: Math.max(0, ...matches.map(([, bump]) => bump)), playstyles: matches.map(([id]) => id) }
    }

    generateBenchPlayers() {
        return []
    }

    createBenchPlayers(team: Team, side: TeamSide, tactics: unknown) {
        return this.createPlayers(team, side, tactics, team.players.slice(11, 11 + SIM_CALIBRATION.benchSize), 'bench')
    }

    // Fewer, more deliberate passes: the library decides to pass on most 0.25 s ticks.
    stylePassFrequencyBonus(style: string) {
        return super.stylePassFrequencyBonus(style) + SIM_CALIBRATION.passRateShift
    }

    // Sides managed by the user only make automatic changes for forced injuries.
    substitutionCandidate(side: TeamSide) {
        const candidate = super.substitutionCandidate(side)
        if (this.manualSides.has(side) && candidate?.reason !== 'forced_injury') return null
        return candidate
    }

    selectSubstituteFor(player: Sim) {
        const chosen = this.pendingSubstitute
        if (chosen && chosen.side === player.side && this.state.bench[player.side].includes(chosen)) return chosen
        return super.selectSubstituteFor(player)
    }

    substitute(outId: string, inId: string, reason = 'tactical') {
        const out = this.state.players.find((sim) => sim.id === outId && sim.onPitch)
        const incoming = out ? this.state.bench[out.side].find((sim) => sim.id === inId) : undefined
        if (!out || !incoming) return null
        this.pendingSubstitute = incoming
        try {
            return this.performSubstitution(out, reason, false)
        } finally {
            this.pendingSubstitute = null
        }
    }

    selectRestartTaker(restart: { phase: string; teamSide: TeamSide; position: Vector2 }) {
        const kind = restart.phase as SetPieceKind
        const chosen = this.takers[restart.teamSide][kind]
        const sim = chosen ? this.state.players.find((player) => player.id === chosen && player.onPitch && !player.redCard) : undefined
        return sim ?? super.selectRestartTaker(restart)
    }

    shotQuality(player: Sim, distance: number, route: string) {
        const base = super.shotQuality(player, distance, route) + SIM_CALIBRATION.shotQuality
        const styles = this.stylesOf(player)
        this.opportunity(player, T.shot)
        let bonus = 0
        entries(T.shot as Record<string, { quality: number; maxDistance?: number; minDistance?: number; routes?: readonly string[] }>).forEach(([id, rule]) => {
            if (!styles.includes(id)) return
            if (rule.maxDistance !== undefined && distance > rule.maxDistance) return
            if (rule.minDistance !== undefined && distance < rule.minDistance) return
            if (rule.routes && !rule.routes.includes(route) && rule.maxDistance === undefined) return
            bonus += rule.quality
            this.activate(player, id, 'shot')
        })
        return Math.min(0.92, base + Math.min(MAX_SHOT_BONUS, bonus))
    }

    passRouteSelectionBonus(route: string, passer: Sim, receiver: Sim) {
        const styles = this.stylesOf(passer)
        const bonus = entries(T.passChoice as Record<string, { routes: readonly string[]; bonus: number }>)
            .filter(([id, rule]) => styles.includes(id) && rule.routes.includes(route))
            .reduce((sum, [, rule]) => sum + rule.bonus, 0)
        return super.passRouteSelectionBonus(route, passer, receiver) + bonus
    }

    startPass(passer: Sim, receiver: Sim) {
        this.opportunity(passer, T.passChoice)
        const event = super.startPass(passer, receiver)
        const styles = this.stylesOf(passer)
        const route = (event.outcome ?? '').replace(/_inaccurate$/, '')
        entries(T.passChoice as Record<string, { routes: readonly string[] }>).forEach(([id, rule]) => {
            if (styles.includes(id) && rule.routes.includes(route)) this.activate(passer, id, 'pass')
        })
        return event
    }

    passQuality(player: Sim, distance: number, pressure: number) {
        const base = super.passQuality(player, distance, pressure) + SIM_CALIBRATION.passQuality
        const styles = this.stylesOf(player)
        let bonus = 0
        entries(T.passQuality as Record<string, { quality: number; minPressure?: number; minDistance?: number }>).forEach(([id, rule]) => {
            if (!styles.includes(id)) return
            if (rule.minPressure !== undefined && pressure < rule.minPressure) return
            if (rule.minDistance !== undefined && distance < rule.minDistance) return
            bonus += rule.quality
        })
        return Math.min(0.96, base + Math.min(0.08, bonus))
    }

    createEvent(type: string, player?: Sim, secondary?: Sim, outcome?: string, extra?: Record<string, unknown>) {
        const event = super.createEvent(type, player, secondary, outcome, extra)
        if (type === 'receive' && player) player.actionCooldown = Math.max(player.actionCooldown, SIM_CALIBRATION.receiveHoldSeconds)
        if (type === 'interception' && player) {
            const styles = this.stylesOf(player)
            Object.keys(T.interception).filter((id) => styles.includes(id)).forEach((id) => this.activate(player, id, 'interception'))
        }
        return event
    }

    interceptionChance(defender: Sim, action: BallAction) {
        this.opportunity(defender, T.interception)
        const styles = this.stylesOf(defender)
        const bonus = Math.max(0, ...entries(T.interception as Record<string, number>).filter(([id]) => styles.includes(id)).map(([, value]) => value))
        return Math.min(0.78, super.interceptionChance(defender, action) * SIM_CALIBRATION.interceptionScale + bonus)
    }

    detectTackleOrFoul(carrier: Sim) {
        if (this.random() > SIM_CALIBRATION.tackleAttempt) return []
        const defender = this.nearestOpponent(carrier.side, carrier)
        const tackle = defender ? this.bumpFor(defender, T.tackleBump) : { amount: 0, playstyles: [] }
        const carry = this.bumpFor(carrier, T.carryBump)
        const bumps: [Sim, AttributeKey[], number][] = []
        if (defender && tackle.amount) bumps.push([defender, ['tackling'], tackle.amount])
        bumps.push([carrier, ['dribbling'], carry.amount + SIM_CALIBRATION.carrierDribbleBump])
        const events = this.withBumps(bumps, () => super.detectTackleOrFoul(carrier))
        if (!events.length) return events
        this.opportunity(defender, T.tackleBump)
        this.opportunity(carrier, T.carryBump)
        if (events.some((event) => event.type === 'tackle') && defender) tackle.playstyles.forEach((id) => this.activate(defender, id, 'tackle'))
        else if (events.length === 1 && events[0]?.type === 'challenge') carry.playstyles.forEach((id) => this.activate(carrier, id, 'carry'))
        return events
    }

    detectShotBlock(action: BallAction) {
        const defenders = this.playersAgainst(action.teamSide).filter((sim) => this.bumpFor(sim, T.blockBump).amount)
        defenders.filter((sim) => this.distance(sim, this.state.ball) < 6).forEach((sim) => this.opportunity(sim, T.blockBump))
        const event = this.withBumps(defenders.map((sim) => [sim, ['positioning', 'bravery'], this.bumpFor(sim, T.blockBump).amount]), () => super.detectShotBlock(action))
        const blocker = event && defenders.find((sim) => sim.id === event.playerId)
        if (blocker) this.bumpFor(blocker, T.blockBump).playstyles.forEach((id) => this.activate(blocker, id, 'block'))
        return event
    }

    // The engine checks the goal line after a full 0.25 s ball step (up to ~8.5 m), so angled shots drift wide past the
    // post before being judged. Interpolate back to the point where the ball actually crossed the line.
    private interpolateToGoalLine(side: TeamSide) {
        const ball = this.state.ball
        const direction = this.attackDirection(side)
        const overshoot = direction > 0 ? ball.x - PITCH_LENGTH : -ball.x
        if (overshoot <= 0 || !ball.velocity.x) return
        const back = overshoot / Math.abs(ball.velocity.x)
        ball.y -= ball.velocity.y * back
        ball.x = direction > 0 ? PITCH_LENGTH : 0
    }

    detectShotOutcome(action: BallAction) {
        this.interpolateToGoalLine(action.teamSide)
        const keeper = this.goalkeeperFor(this.oppositeSide(action.teamSide))
        const styles = this.stylesOf(keeper)
        this.opportunity(keeper, T.keeperSave)
        const close = keeper ? this.distance(action.from, keeper) : Infinity
        const applied = entries(T.keeperSave as Record<string, { quality: number; maxDistance?: number }>)
            .filter(([id, rule]) => styles.includes(id) && (rule.maxDistance === undefined || close <= rule.maxDistance))
        const reduction = Math.min(0.15, applied.reduce((sum, [, rule]) => sum + rule.quality, 0))
        const original = action.quality
        action.quality = Math.max(0.05, original - reduction)
        let events: RealTimeMatchEvent[]
        try {
            events = super.detectShotOutcome(action)
        } finally {
            action.quality = original
        }
        if (keeper && events.some((event) => event.type === 'save' && event.playerId === keeper.id)) applied.forEach(([id]) => this.activate(keeper, id, 'save'))
        return events
    }

    detectGoalkeeperSweep(action: BallAction) {
        const keeper = this.goalkeeperFor(this.oppositeSide(action.teamSide))
        const sweep = keeper ? this.bumpFor(keeper, T.sweeperBump) : { amount: 0, playstyles: [] }
        if (action.route === 'through_ball') this.opportunity(keeper, T.sweeperBump)
        const event = this.withBumps(keeper && sweep.amount ? [[keeper, ['rushingOut', 'oneOnOnes'], sweep.amount]] : [], () => super.detectGoalkeeperSweep(action))
        if (event && keeper) sweep.playstyles.forEach((id) => this.activate(keeper, id, 'sweep'))
        return event
    }

    detectAerialDuel(action: BallAction) {
        const contenders = [action.targetPlayer, action.targetPlayer && this.nearestOpponent(action.teamSide, action.targetPlayer)].filter((sim): sim is Sim => !!sim)
        const bumps = contenders.map((sim): [Sim, AttributeKey[], number] => [sim, ['heading', 'jumpingReach'], this.bumpFor(sim, T.aerialBump).amount]).filter(([, , amount]) => amount > 0)
        const event = this.withBumps(bumps, () => super.detectAerialDuel(action))
        if (event) contenders.forEach((sim) => this.opportunity(sim, T.aerialBump))
        const winner = event && bumps.find(([sim]) => sim.id === event.playerId)?.[0]
        if (winner) this.bumpFor(winner, T.aerialBump).playstyles.forEach((id) => this.activate(winner, id, 'aerial'))
        return event
    }

    executePenalty() {
        const restart = this.state.restart
        if (!restart) return super.executePenalty()
        const takers = this.playersForSide(restart.teamSide).filter((sim) => this.bumpFor(sim, T.penaltyTakerBump).amount)
        const keeper = this.goalkeeperFor(this.oppositeSide(restart.teamSide))
        const stopper = keeper ? this.bumpFor(keeper, T.penaltyStopperBump) : { amount: 0, playstyles: [] }
        const bumps: [Sim, AttributeKey[], number][] = takers.map((sim) => [sim, ['penaltyTaking', 'composure', 'finishing'], this.bumpFor(sim, T.penaltyTakerBump).amount])
        if (keeper && stopper.amount) bumps.push([keeper, ['reflexes', 'oneOnOnes', 'handling'], stopper.amount])
        const events = this.withBumps(bumps, () => super.executePenalty())
        this.playersForSide(restart.teamSide).forEach((sim) => this.opportunity(sim, T.penaltyTakerBump))
        this.opportunity(keeper, T.penaltyStopperBump)
        const kick = events.find((event) => event.type === 'penalty')
        const taker = kick && takers.find((sim) => sim.id === kick.playerId)
        if (taker) this.bumpFor(taker, T.penaltyTakerBump).playstyles.forEach((id) => this.activate(taker, id, 'penalty'))
        if (keeper && kick && kick.outcome !== 'goal') stopper.playstyles.forEach((id) => this.activate(keeper, id, 'penalty_save'))
        return events
    }

    private withSetPieceBumps(run: () => RealTimeMatchEvent) {
        const side = this.state.restart?.teamSide
        if (!side) return run()
        const specialists = this.playersForSide(side).map((sim) => ({ sim, deadBall: this.bumpFor(sim, T.deadBallBump), freeKick: this.bumpFor(sim, T.freeKickBump) }))
        const bumps: [Sim, AttributeKey[], number][] = []
        specialists.forEach(({ sim, deadBall, freeKick }) => {
            if (deadBall.amount) bumps.push([sim, ['corners', 'crossing', 'freeKickTaking'], deadBall.amount])
            if (freeKick.amount) bumps.push([sim, ['freeKickTaking', 'technique', 'longShots'], freeKick.amount])
        })
        const event = this.withBumps(bumps, run)
        specialists.forEach(({ sim }) => this.opportunity(sim, event.type === 'free_kick' ? [...Object.keys(T.deadBallBump), ...Object.keys(T.freeKickBump)] : Object.keys(T.deadBallBump)))
        const taker = specialists.find(({ sim }) => sim.id === event.playerId)
        if (taker) [...taker.deadBall.playstyles, ...(event.type === 'free_kick' ? taker.freeKick.playstyles : [])].forEach((id) => this.activate(taker.sim, id, 'set_piece'))
        return event
    }

    executeCorner() {
        return this.withSetPieceBumps(() => super.executeCorner())
    }

    executeFreeKick() {
        return this.withSetPieceBumps(() => super.executeFreeKick())
    }

    playerSpeed(player: Sim) {
        const styles = this.stylesOf(player)
        const intent = player.currentIntent.type
        const factor = entries(T.speed as Record<string, { intents: readonly string[]; factor: number }>)
            .filter(([id, rule]) => styles.includes(id) && rule.intents.includes(intent))
            .reduce((best, [, rule]) => Math.max(best, rule.factor), 1)
        return super.playerSpeed(player) * factor
    }

    updateStamina(player: Sim) {
        const before = player.stamina
        super.updateStamina(player)
        const saving = has(this.stylesOf(player), 'engine') ? T.staminaSaving.engine : 0
        if (saving) player.stamina = Math.min(100, player.stamina + (before - player.stamina) * saving)
    }
}
