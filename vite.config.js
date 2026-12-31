import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { route } from './server/handlers.js'

// Serves /api/* locally during `npm run dev` using the same handlers that
// run on Vercel. Server secrets come from .env and never reach the browser
// (only VITE_* vars are exposed to client code).
function navyaApi(env) {
  return {
    name: 'navya-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const match = req.url && req.url.match(/^\/api\/([\w-]+)/)
        if (!match) return next()

        let raw = ''
        for await (const chunk of req) raw += chunk
        let body = {}
        try {
          body = raw ? JSON.parse(raw) : {}
        } catch {
          body = {}
        }

        const { status, json } = await route(match[1], {
          env,
          method: req.method,
          headers: req.headers,
          body,
          ip: req.socket.remoteAddress,
        })
        res.statusCode = status
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(json))
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = { ...process.env, ...loadEnv(mode, process.cwd(), '') }
  return {
    // DEV_HTTPS=true gives you a self-signed https URL so the camera and mic
    // work when you open the dev server on your phone over Wi-Fi.
    plugins: [react(), navyaApi(env), env.DEV_HTTPS === 'true' && basicSsl()].filter(Boolean),
    server: { host: true },
  }
})
