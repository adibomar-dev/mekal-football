import { computed, inject, onBeforeUnmount, provide, ref, type InjectionKey } from 'vue'
import type { SquadBuilder, Target } from '@/composables/useSquadBuilder'
import type { Assessment } from '@/utils/positionFit'

export type DropKey = `slot:${string}` | `bench:${number}` | 'pool'

interface DragState {
    playerId: string
    source: Target | null
    x: number
    y: number
    over: DropKey | null
}

const MOUSE_THRESHOLD = 6
const TOUCH_HOLD_MS = 240
const TOUCH_SLOP = 8
const EDGE_PX = 72
const EDGE_SPEED = 14

export const dropKeyFor = (where: Target): DropKey => (where.kind === 'slot' ? `slot:${where.id}` : `bench:${where.index}`)

const parseKey = (key: DropKey): Target | 'pool' => {
    if (key === 'pool') return 'pool'
    const [kind, value] = key.split(':') as ['slot' | 'bench', string]
    return kind === 'slot' ? { kind, id: value } : { kind, index: Number(value) }
}

const createSquadDrag = (builder: SquadBuilder) => {
    const state = ref<DragState | null>(null)
    let pending: { playerId: string; startX: number; startY: number; pointerType: string; timer?: ReturnType<typeof setTimeout> } | null = null

    let scrollFrame = 0

    const autoScroll = () => {
        scrollFrame = 0
        const current = state.value
        if (!current) return
        const top = EDGE_PX - current.y
        const bottom = current.y - (window.innerHeight - EDGE_PX)
        const step = top > 0 ? -Math.ceil((top / EDGE_PX) * EDGE_SPEED) : bottom > 0 ? Math.ceil((bottom / EDGE_PX) * EDGE_SPEED) : 0
        if (!step) return
        const before = window.scrollY
        window.scrollBy(0, step)
        if (window.scrollY === before) return
        state.value = { ...current, over: keyAt(current.x, current.y) }
        scrollFrame = requestAnimationFrame(autoScroll)
    }

    const draggingPlayer = computed(() => (state.value ? builder.roster.value.get(state.value.playerId) ?? null : null))

    const projectionFor = (key: DropKey): Assessment | null => {
        if (!state.value || !key.startsWith('slot:')) return null
        const target = parseKey(key)
        return target === 'pool' ? null : builder.assessmentAt(target, state.value.playerId)
    }

    const keyAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop]')?.dataset.drop as DropKey | undefined) ?? null

    const preventScroll = (event: TouchEvent) => state.value && event.preventDefault()

    const swallowClick = (event: MouseEvent) => {
        event.stopPropagation()
        event.preventDefault()
    }

    const activate = (x: number, y: number) => {
        if (!pending) return
        builder.select(null)
        state.value = { playerId: pending.playerId, source: builder.locationOf(pending.playerId), x, y, over: keyAt(x, y) }
        document.documentElement.classList.add('is-dragging-player')
        navigator.vibrate?.(8)
    }

    const cleanup = () => {
        cancelAnimationFrame(scrollFrame)
        scrollFrame = 0
        if (pending?.timer) clearTimeout(pending.timer)
        pending = null
        state.value = null
        document.documentElement.classList.remove('is-dragging-player')
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', cleanup)
        window.removeEventListener('keydown', onKeydown)
    }

    const drop = (current: DragState) => {
        if (!current.over) return
        const target = parseKey(current.over)
        if (target === 'pool') {
            if (current.source) builder.remove(current.source)
            return
        }
        builder.placeAt(target, current.playerId)
    }

    function onMove(event: PointerEvent) {
        if (state.value) {
            state.value = { ...state.value, x: event.clientX, y: event.clientY, over: keyAt(event.clientX, event.clientY) }
            if (!scrollFrame) scrollFrame = requestAnimationFrame(autoScroll)
            return
        }
        if (!pending) return
        const distance = Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY)
        if (pending.pointerType === 'touch') {
            if (distance > TOUCH_SLOP) cleanup()
            return
        }
        if (distance > MOUSE_THRESHOLD) activate(event.clientX, event.clientY)
    }

    function onUp() {
        const current = state.value
        cleanup()
        if (!current) return
        window.addEventListener('click', swallowClick, { capture: true, once: true })
        setTimeout(() => window.removeEventListener('click', swallowClick, { capture: true }), 0)
        drop(current)
    }

    function onKeydown(event: KeyboardEvent) {
        if (event.key === 'Escape') cleanup()
    }

    const onPointerDown = (event: PointerEvent) => {
        if (event.button !== 0 || state.value) return
        const source = (event.target as Element | null)?.closest<HTMLElement>('[data-drag-player]')
        const playerId = source?.dataset.dragPlayer
        if (!playerId) return
        pending = { playerId, startX: event.clientX, startY: event.clientY, pointerType: event.pointerType }
        if (event.pointerType === 'touch') pending.timer = setTimeout(() => activate(pending?.startX ?? event.clientX, pending?.startY ?? event.clientY), TOUCH_HOLD_MS)
        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', onUp)
        window.addEventListener('pointercancel', cleanup)
        window.addEventListener('keydown', onKeydown)
    }

    document.addEventListener('touchmove', preventScroll, { passive: false })

    onBeforeUnmount(() => {
        cleanup()
        document.removeEventListener('touchmove', preventScroll)
    })

    return { state, draggingPlayer, projectionFor, onPointerDown }
}

export type SquadDrag = ReturnType<typeof createSquadDrag>

const KEY: InjectionKey<SquadDrag> = Symbol('squad-drag')

export const provideSquadDrag = (builder: SquadBuilder) => {
    const drag = createSquadDrag(builder)
    provide(KEY, drag)
    return drag
}

export const useSquadDrag = () => inject(KEY, null)
