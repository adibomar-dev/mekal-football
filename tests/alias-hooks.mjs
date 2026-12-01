import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const SOURCE = new URL('../src/', import.meta.url)

export const resolve = (specifier, context, next) => {
    if (specifier.startsWith('@/')) {
        const url = new URL(specifier.slice(2), SOURCE)
        if (!/\.[a-z]+$/.test(url.pathname)) url.pathname += '.ts'
        return next(url.href, context)
    }
    if (specifier.startsWith('.') && specifier.endsWith('.js') && context.parentURL) {
        const url = new URL(specifier, context.parentURL)
        if (!existsSync(fileURLToPath(url))) {
            url.pathname = url.pathname.replace(/\.js$/, '.ts')
            return next(url.href, context)
        }
    }
    return next(specifier, context)
}
