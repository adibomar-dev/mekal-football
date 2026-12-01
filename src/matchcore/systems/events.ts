import type { CoreEvent, MatchState } from '../types.js'

const round = (value: number) => Math.round(value * 10) / 10

// Records a football event at the current time. Position defaults to the ball.
export const emit = (state: MatchState, event: Partial<CoreEvent> & Pick<CoreEvent, 'type'>) => {
    state.events.push({
        t: state.t,
        side: null,
        playerId: null,
        secondaryId: null,
        outcome: null,
        route: null,
        chance: null,
        traits: [],
        ...event,
        x: round(event.x ?? state.ball.pos.x),
        y: round(event.y ?? state.ball.pos.y)
    })
}
