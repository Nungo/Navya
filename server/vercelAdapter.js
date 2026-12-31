import { route } from './handlers.js'

// Wraps a route for Vercel's Node.js serverless runtime (api/*.js).
export function vercelHandler(name) {
  return async function handler(req, res) {
    const body = typeof req.body === 'string' ? safeJson(req.body) : req.body || {}
    const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress
    const { status, json } = await route(name, {
      env: process.env,
      method: req.method,
      headers: req.headers,
      body,
      ip,
    })
    res.setHeader('Cache-Control', 'no-store')
    res.status(status).json(json)
  }
}

function safeJson(s) {
  try {
    return JSON.parse(s)
  } catch {
    return {}
  }
}
