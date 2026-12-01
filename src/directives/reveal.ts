import type { Directive } from 'vue'

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

const watched = new WeakMap<Element, HTMLElement>()

const observer =
    typeof window !== 'undefined' && 'IntersectionObserver' in window
        ? new IntersectionObserver(
              (entries, self) =>
                  entries.forEach((entry) => {
                      if (!entry.isIntersecting) return
                      watched.get(entry.target)?.classList.add('is-revealed')
                      self.unobserve(entry.target)
                      watched.delete(entry.target)
                  }),
              { rootMargin: '0px 0px -10% 0px', threshold: 0.12 }
          )
        : null

const SELF_HIDING = ['line', 'clip']

const triggerFor = (el: HTMLElement) => (SELF_HIDING.includes(el.dataset.reveal ?? '') && el.parentElement ? el.parentElement : el)

export const vReveal: Directive<HTMLElement, number | undefined> = {
    mounted: (el, binding) => {
        el.style.setProperty('--reveal-delay', `${binding.value ?? 0}ms`)
        el.classList.add('reveal')
        if (!observer || prefersReducedMotion()) return void el.classList.add('is-revealed')
        const trigger = triggerFor(el)
        watched.set(trigger, el)
        observer.observe(trigger)
    },
    unmounted: (el) => {
        const trigger = triggerFor(el)
        observer?.unobserve(trigger)
        watched.delete(trigger)
    }
}
