import { nextTick, ref } from 'vue'
import type { RouteLocationNormalized, Router } from 'vue-router'

const MAX_WAIT = 6000

const visible = ref(false)
let pending: Promise<unknown>[] = []
let navigation = 0

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const samePage = (to: RouteLocationNormalized, from: RouteLocationNormalized) => from.matched.length > 0 && to.path === from.path

export const holdPage = (task: Promise<unknown>) => {
    pending.push(task.catch(() => undefined))
}

export const preloadImages = (sources: string[]) =>
    Promise.all(
        sources.map((src) => {
            const image = new Image()
            image.src = src
            return image.decode().catch(() => undefined)
        })
    )

export const installPageLoader = (router: Router, onFirstReady: () => void) => {
    let first = true

    router.beforeEach((to, from) => {
        if (samePage(to, from)) return
        navigation += 1
        pending = []
        if (!first && to.meta.loader) visible.value = true
    })

    router.afterEach(async (to, from) => {
        if (samePage(to, from)) return
        const current = navigation
        await nextTick()
        await Promise.race([Promise.all(pending), wait(MAX_WAIT)])
        if (current !== navigation) return
        visible.value = false
        if (first) {
            first = false
            onFirstReady()
        }
    })
}

export const usePageLoader = () => ({ visible })
