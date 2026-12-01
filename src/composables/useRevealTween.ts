import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'
import { navOffset } from '@/utils/scrollViewport'

const easeOut = (t: number) => 1 - (1 - t) ** 3

export const useRevealTween = (target: Ref<HTMLElement | null>, { duration = 1100 } = {}) => {
    const progress = ref(0)
    let frame = 0
    let observer: IntersectionObserver | undefined

    const play = () => {
        const start = performance.now()
        const step = (now: number) => {
            const t = Math.min(1, (now - start) / duration)
            progress.value = easeOut(t)
            if (t < 1) frame = requestAnimationFrame(step)
        }
        frame = requestAnimationFrame(step)
    }

    onMounted(() => {
        const el = target.value
        if (!el || !('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return void (progress.value = 1)
        observer = new IntersectionObserver(
            ([entry]) => {
                if (!entry?.isIntersecting) return
                observer?.disconnect()
                play()
            },
            { rootMargin: `-${Math.round(navOffset())}px 0px -12% 0px`, threshold: 0.15 }
        )
        observer.observe(el)
    })

    onBeforeUnmount(() => {
        observer?.disconnect()
        cancelAnimationFrame(frame)
    })

    return progress
}
