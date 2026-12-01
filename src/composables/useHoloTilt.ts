import { onBeforeUnmount, onMounted, type Ref } from 'vue'

interface Spring {
    value: number
    velocity: number
    target: number
    stiffness: number
    damping: number
}

interface HoloOptions {
    tiltMax?: number
    lift?: number
}

const REST = { x: 0.36, y: 0.26 }
const STEP = 1 / 240
const SETTLE_EPSILON = 0.0006

const spring = (value: number, stiffness: number, damping: number): Spring => ({ value, velocity: 0, target: value, stiffness, damping })

const stepSpring = (s: Spring, dt: number) => {
    const acceleration = (s.target - s.value) * s.stiffness - s.velocity * s.damping
    s.velocity += acceleration * dt
    s.value += s.velocity * dt
}

const isSettled = (s: Spring) => Math.abs(s.target - s.value) < SETTLE_EPSILON && Math.abs(s.velocity) < SETTLE_EPSILON

export const useHoloTilt = (target: Ref<HTMLElement | null>, { tiltMax = 12, lift = 1.035 }: HoloOptions = {}) => {
    const springs = {
        rotateX: spring(0, 150, 16),
        rotateY: spring(0, 150, 16),
        lightX: spring(REST.x, 220, 30),
        lightY: spring(REST.y, 220, 30),
        lift: spring(1, 320, 30),
        intensity: spring(0, 180, 26)
    }

    let enabled = false
    let frame = 0
    let last = 0
    let hovering = false

    const write = () => {
        const el = target.value
        if (!el) return
        const { rotateX, rotateY, lightX, lightY, lift: scale, intensity } = springs
        const fromCenter = Math.min(1, Math.hypot(lightX.value - 0.5, lightY.value - 0.5) * 2)
        el.style.setProperty('--holo-rx', `${rotateX.value.toFixed(3)}deg`)
        el.style.setProperty('--holo-ry', `${rotateY.value.toFixed(3)}deg`)
        el.style.setProperty('--holo-x', `${(lightX.value * 100).toFixed(2)}%`)
        el.style.setProperty('--holo-y', `${(lightY.value * 100).toFixed(2)}%`)
        el.style.setProperty('--holo-px', (rotateY.value / tiltMax).toFixed(4))
        el.style.setProperty('--holo-py', (-rotateX.value / tiltMax).toFixed(4))
        el.style.setProperty('--holo-from-center', fromCenter.toFixed(4))
        el.style.setProperty('--holo-lift', scale.value.toFixed(4))
        el.style.setProperty('--holo-intensity', Math.max(0, intensity.value).toFixed(4))
    }

    const tick = (now: number) => {
        const elapsed = Math.min(1 / 30, Math.max(STEP, (now - last) / 1000))
        last = now
        for (let remaining = elapsed; remaining > 0; remaining -= STEP) {
            const dt = Math.min(STEP, remaining)
            Object.values(springs).forEach((s) => stepSpring(s, dt))
        }
        write()
        if (!hovering && Object.values(springs).every(isSettled)) {
            frame = 0
            target.value?.classList.remove('is-holo-active')
            return
        }
        frame = requestAnimationFrame(tick)
    }

    const wake = () => {
        if (frame) return
        last = performance.now()
        target.value?.classList.add('is-holo-active')
        frame = requestAnimationFrame(tick)
    }

    const track = (event: PointerEvent) => {
        if (!enabled || !target.value) return
        if (event.pointerType === 'touch' && event.type === 'pointermove' && !event.buttons) return
        const rect = target.value.getBoundingClientRect()
        const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
        const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
        hovering = true
        springs.rotateX.target = (0.5 - y) * 2 * tiltMax
        springs.rotateY.target = (x - 0.5) * 2 * tiltMax
        springs.lightX.target = x
        springs.lightY.target = y
        springs.lift.target = lift
        springs.intensity.target = 1
        wake()
    }

    const release = () => {
        if (!enabled) return
        hovering = false
        springs.rotateX.target = 0
        springs.rotateY.target = 0
        springs.lightX.target = REST.x
        springs.lightY.target = REST.y
        springs.lift.target = 1
        springs.intensity.target = 0
        wake()
    }

    onMounted(() => {
        enabled = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    })

    onBeforeUnmount(() => {
        cancelAnimationFrame(frame)
        frame = 0
    })

    return { onPointerEnter: track, onPointerMove: track, onPointerDown: track, onPointerLeave: release, onPointerCancel: release, onPointerUp: (event: PointerEvent) => event.pointerType === 'touch' && release() }
}
