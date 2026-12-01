import { onBeforeUnmount, onMounted, type Ref } from 'vue'

export const useScrollParallax = (root: Ref<HTMLElement | null>) => {
    let frame = 0
    let listening = false
    let targets: { el: HTMLElement; frame: HTMLElement; strength: number }[] = []
    let visibility: IntersectionObserver | undefined

    const update = () => {
        frame = 0
        const viewport = window.innerHeight
        const rects = targets.map((target) => target.frame.getBoundingClientRect())
        rects.forEach((rect, index) => {
            const target = targets[index]
            if (!target || rect.bottom < 0 || rect.top > viewport) return
            const progress = (rect.top + rect.height / 2 - viewport / 2) / viewport
            target.el.style.translate = `0 ${(progress * -target.strength).toFixed(1)}px`
        })
    }

    const schedule = () => {
        if (!frame) frame = requestAnimationFrame(update)
    }

    const listen = (active: boolean) => {
        if (active === listening) return
        listening = active
        if (active) {
            window.addEventListener('scroll', schedule, { passive: true })
            window.addEventListener('resize', schedule)
            schedule()
        } else {
            window.removeEventListener('scroll', schedule)
            window.removeEventListener('resize', schedule)
        }
    }

    onMounted(() => {
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        const wide = window.matchMedia('(min-width: 900px)').matches
        if (reduced || !wide || !root.value) return
        targets = [...root.value.querySelectorAll<HTMLElement>('[data-parallax]')].map((el) => ({ el, frame: el.parentElement ?? el, strength: Number(el.dataset.parallax ?? 0) }))
        visibility = new IntersectionObserver((entries) => listen(Boolean(entries[entries.length - 1]?.isIntersecting)), { rootMargin: '20% 0px' })
        visibility.observe(root.value)
    })

    onBeforeUnmount(() => {
        visibility?.disconnect()
        listen(false)
        cancelAnimationFrame(frame)
    })
}
