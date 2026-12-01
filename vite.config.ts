import { fileURLToPath, URL } from 'node:url'
import type { IncomingMessage } from 'node:http'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'

const readBody = (request: IncomingMessage) =>
  new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => resolve(Buffer.concat(chunks)))
    request.on('error', reject)
  })

const apiDevServer = (): Plugin => ({
  name: 'mekal-api-dev',
  apply: 'serve',
  configureServer(server) {
    const env = loadEnv(server.config.mode, process.cwd(), '')
    const serverEnv = { SUPABASE_URL: env.SUPABASE_URL || env.VITE_SUPABASE_URL, SUPABASE_SECRET_KEY: env.SUPABASE_SECRET_KEY }
    Object.entries(serverEnv).forEach(([key, value]) => {
      if (value) process.env[key] = value
    })

    server.middlewares.use(async (req, res, next) => {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
      const route = url.pathname.match(/^\/api\/([a-z-]+)$/)?.[1]
      if (!route) return next()
      try {
        const module = await server.ssrLoadModule(`/api/${route}.ts`)
        const handler = module[req.method ?? 'GET'] as ((request: Request) => Promise<Response>) | undefined
        if (!handler) {
          res.statusCode = 405
          return res.end()
        }
        const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req)
        const headers = new Headers(Object.entries(req.headers).flatMap(([key, value]) => (value === undefined ? [] : [[key, Array.isArray(value) ? value.join(', ') : value]])))
        const response = await handler(new Request(url, { method: req.method, headers, body }))
        res.statusCode = response.status
        response.headers.forEach((value, key) => res.setHeader(key, value))
        res.end(Buffer.from(await response.arrayBuffer()))
      } catch (error) {
        server.ssrFixStacktrace(error as Error)
        next(error)
      }
    })
  }
})

export default defineConfig({
  plugins: [vue(), apiDevServer()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) }
  }
})
