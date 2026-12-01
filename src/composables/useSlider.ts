import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

type Direction = 1 | -1
type PauseReason = 'hover' | 'focus' | 'drag' | 'hidden'

interface SliderOptions {
  interval?: number
  swipeThreshold?: number
}

export const useSlider = (count: number, { interval = 4500, swipeThreshold = 40 }: SliderOptions = {}) => {
  const index = ref(0)
  const direction = ref<Direction>(1)
  const cycle = ref(0)
  const reasons = ref(new Set<PauseReason>())
  const reducedMotion = ref(false)

  let timer: ReturnType<typeof setTimeout> | undefined
  let startedAt = 0
  let remaining = interval
  let pointerStart: { x: number; y: number } | null = null

  const paused = computed(() => reasons.value.size > 0 || reducedMotion.value || count < 2)

  const stopClock = () => {
    if (timer === undefined) return
    clearTimeout(timer)
    timer = undefined
    remaining = Math.max(0, remaining - (performance.now() - startedAt))
  }

  const startClock = () => {
    if (paused.value || timer !== undefined) return
    startedAt = performance.now()
    timer = setTimeout(() => {
      timer = undefined
      advance(1)
    }, remaining)
  }

  const resetClock = () => {
    clearTimeout(timer)
    timer = undefined
    remaining = interval
    cycle.value += 1
    startClock()
  }

  const advance = (dir: Direction, target = index.value + dir) => {
    const next = (target + count) % count
    if (next !== index.value) {
      direction.value = dir
      index.value = next
    }
    resetClock()
  }

  const go = (target: number) => advance(target > index.value ? 1 : -1, target)
  const next = () => advance(1)
  const prev = () => advance(-1)

  const pause = (reason: PauseReason) => {
    reasons.value.add(reason)
    stopClock()
  }

  const resume = (reason: PauseReason) => {
    reasons.value.delete(reason)
    startClock()
  }

  const onKeydown = (event: KeyboardEvent) => {
    const actions: Record<string, () => void> = { ArrowRight: next, ArrowLeft: prev, Home: () => go(0), End: () => go(count - 1) }
    const action = actions[event.key]
    if (!action) return
    event.preventDefault()
    action()
  }

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    pointerStart = { x: event.clientX, y: event.clientY }
    pause('drag')
  }

  const onPointerUp = (event: PointerEvent) => {
    if (!pointerStart) return
    const dx = event.clientX - pointerStart.x
    const dy = event.clientY - pointerStart.y
    pointerStart = null
    reasons.value.delete('drag')
    if (Math.abs(dx) >= swipeThreshold && Math.abs(dx) > Math.abs(dy)) return advance(dx < 0 ? 1 : -1)
    startClock()
  }

  const onPointerCancel = () => {
    pointerStart = null
    resume('drag')
  }

  const onVisibility = () => (document.hidden ? pause('hidden') : resume('hidden'))

  onMounted(() => {
    reducedMotion.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.addEventListener('visibilitychange', onVisibility)
    startClock()
  })

  onBeforeUnmount(() => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', onVisibility)
  })

  return { index, direction, cycle, paused, interval, go, next, prev, pause, resume, onKeydown, onPointerDown, onPointerUp, onPointerCancel }
}
