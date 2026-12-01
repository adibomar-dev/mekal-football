import { fileURLToPath, URL } from 'node:url'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'

const readBody = (request: IncomingMessage) =>
  new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => resolve(Buffer.concat(chunks)))
    request.on('error', reject)
  })

// Dev-only mock batch invitation for working on the registration form without a database.
// Open http://localhost:5173/register/local-dev-batch-mekalista-form-ui. Nothing is saved.
const DEV_BATCH_TOKEN = 'local-dev-batch-mekalista-form-ui'

const sendJson = (res: ServerResponse, status: number, body: unknown) => {
  res.statusCode = status
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(body))
}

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
        if (route === 'invitation' && url.searchParams.get('token') === DEV_BATCH_TOKEN) {
          return sendJson(res, 200, { status: 'valid', expiresAt: null, kind: 'batch' })
        }
        const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req)
        const headers = new Headers(Object.entries(req.headers).flatMap(([key, value]) => (value === undefined ? [] : [[key, Array.isArray(value) ? value.join(', ') : value]])))
        const request = new Request(url, { method: req.method, headers, body })
        if (route === 'register' && req.method === 'POST' && headers.get('content-type')?.startsWith('multipart/form-data')) {
          const form = await request.clone().formData()
          if (form.get('token') === DEV_BATCH_TOKEN) {
            const { CURRENT_BUILD_VERSION } = await server.ssrLoadModule('/src/config/playerBuild.ts')
            const { validateRegistration } = await server.ssrLoadModule('/src/utils/playerBuild.ts')
            const result = validateRegistration(JSON.parse(String(form.get('payload') ?? 'null')), CURRENT_BUILD_VERSION)
            if ('errors' in result) return sendJson(res, 422, { error: 'Some details need fixing.', details: result.errors })
            return sendJson(res, 201, { ok: true, kind: 'batch', player: { overall: result.overall, rarity: result.rarity } })
          }
        }
        const module = await server.ssrLoadModule(`/api/${route}.ts`)
        const handler = module[req.method ?? 'GET'] as ((request: Request) => Promise<Response>) | undefined
        if (!handler) {
          res.statusCode = 405
          return res.end()
        }
        const response = await handler(request)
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
