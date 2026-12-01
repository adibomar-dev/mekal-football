export const navOffset = () => document.querySelector<HTMLElement>('[data-site-header]')?.getBoundingClientRect().height ?? 0

export const revealLine = (ratio = 0.85) => {
    const nav = navOffset()
    return Math.round(nav + (window.innerHeight - nav) * ratio)
}

export const revealStart = (edge: 'top' | 'bottom' = 'top', ratio = 0.85) => () => `${edge} ${revealLine(ratio)}px`
