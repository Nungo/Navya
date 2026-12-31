import { GoogleGenAI } from '@google/genai'
import { buildAgent } from './agents.js'

// ---------- shared helpers ----------

const GEMINI_TIMEOUT_MS = 25_000
const MAX_MISSION_CONTEXT_CHARS = 6_000
const MAX_PLACE_FIELD_CHARS = 160

export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function getApiKey(env) {
  const key = env.GEMINI_API_KEY
  if (!key) throw new HttpError(500, 'GEMINI_API_KEY is not set on the server. Add it to .env (local) or your Vercel project env.')
  return key
}

function reportGeminiError(operation, model, err) {
  const message = err?.message || String(err)
  const timedOut =
    err?.name === 'AbortError' ||
    err?.code === 'ETIMEDOUT' ||
    err?.code === 'ECONNABORTED' ||
    /timed out|timeout/i.test(message)
  const status = timedOut ? 504 : err?.status || err?.response?.status || 500
  console.error(`[gemini:${operation}] model=${model} status=${status} message=${message}`)
  if (timedOut) return new HttpError(504, 'Gemini timed out after 25 seconds. Please try again.')
  return err
}

function optionalBoolean(value, field) {
  if (value === undefined) return false
  if (typeof value !== 'boolean') throw new HttpError(400, `${field} must be true or false`)
  return value
}

function missionContext(value) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw new HttpError(400, 'context must be text')
  return value.trim().slice(0, MAX_MISSION_CONTEXT_CHARS)
}

function placeField(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new HttpError(400, `${field} is required`)
  return value.trim().slice(0, MAX_PLACE_FIELD_CHARS)
}

function safeSource(chunk) {
  const source = chunk?.web || chunk?.maps || chunk?.retrievedContext
  if (!source?.uri) return null
  try {
    const url = new URL(source.uri)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return {
      title: String(source.title || url.hostname).slice(0, 200),
      url: url.toString(),
    }
  } catch {
    return null
  }
}

// Optional shared passcode so strangers cannot spend API credits.
export function checkAccess(env, headers) {
  const required = env.NAVYA_ACCESS_CODE
  if (!required) return
  const given = headers['x-navya-access'] || headers['X-Navya-Access']
  if (given !== required) throw new HttpError(401, 'Access code required')
}

// Best-effort per-IP rate limit. Serverless instances do not share this map.
const hits = new Map()
export function rateLimit(env, ip, bucket) {
  const perMin = Number(env.NAVYA_RATE_LIMIT_PER_MIN || 20)
  if (!perMin) return
  const key = `${bucket}:${ip}`
  const now = Date.now()
  const recent = (hits.get(key) || []).filter((time) => now - time < 60_000)
  if (recent.length >= perMin) throw new HttpError(429, 'Too many requests, slow down a bit')
  recent.push(now)
  hits.set(key, recent)
}

// ---------- /api/live-token ----------

export async function createLiveToken(env, body = {}) {
  let options = {}
  if (body.agent === 'guide') {
    if (body.mission !== 'grocery' && body.mission !== 'place') {
      throw new HttpError(400, 'mission must be "grocery" or "place"')
    }
    options = {
      mission: body.mission,
      context: missionContext(body.context),
      watch: optionalBoolean(body.watch, 'watch'),
      lowData: optionalBoolean(body.lowData, 'lowData'),
      resumeHandle: typeof body.resumeHandle === 'string' ? body.resumeHandle.slice(0, 2_000) : undefined,
    }
  }

  const agent = buildAgent(body.agent, env, options)
  if (!agent) throw new HttpError(400, `Unknown agent "${body.agent}"`)

  const apiVersion = env.GEMINI_LIVE_API_VERSION || 'v1alpha'
  const ai = new GoogleGenAI({
    apiKey: getApiKey(env),
    httpOptions: { apiVersion, timeout: GEMINI_TIMEOUT_MS },
  })

  const sessionMinutes = Number(env.NAVYA_SESSION_MINUTES || 30)
  const now = Date.now()
  let token
  try {
    token = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime: new Date(now + sessionMinutes * 60_000).toISOString(),
        newSessionExpireTime: new Date(now + 60_000).toISOString(),
        liveConnectConstraints: { model: agent.model, config: agent.config },
        lockAdditionalFields: [],
      },
    })
  } catch (err) {
    throw reportGeminiError('authTokens.create', agent.model, err)
  }

  return {
    token: token.name,
    model: agent.model,
    config: agent.config,
    apiVersion,
    resumable: agent.resumable,
    expiresInMinutes: sessionMinutes,
  }
}

// ---------- /api/vision (Quick Look) ----------

const PROMPTS = {
  scene: `You are helping a blind or low-vision person in South Africa. Describe this photo for spoken playback, using plain text with no markdown.
Start with the type of place. Then mention immediate hazards, main objects and people with clock-face directions, readable text, and useful colours or lighting. If the view is unclear, say so and tell the user how to move the phone or turn their head slowly to scan. Keep it under 120 words unless the scene is complex.`,

  text: `Read all visible text aloud for a blind or low-vision person. Use plain text with no markdown. Read in natural order and keep items with their prices. Read Rand prices and South African date formats exactly. If anything is cut off or blurry, say which part and how to move the phone. If there is no readable text, say so.`,

  followup: `Answer the user's question about their photo directly and briefly in plain text. If the answer is not visible, say that you cannot tell and suggest a useful camera movement.`,
}

export async function analyzeImage(env, body = {}) {
  const { task, image, question } = body
  const history = Array.isArray(body.history) ? body.history.slice(-6) : []
  if (!PROMPTS[task]) throw new HttpError(400, `Unknown task "${task}"`)
  if (typeof image !== 'string' || image.length < 100) throw new HttpError(400, 'Missing image')
  if (image.length > 3_000_000) throw new HttpError(413, 'Image too large')
  if (task === 'followup' && !question) throw new HttpError(400, 'Missing question')

  let prompt = PROMPTS[task]
  if (history.length) {
    prompt +=
      '\n\nEarlier in this conversation:\n' +
      history
        .map((message) => `${message.role === 'user' ? 'User' : 'Navya'}: ${String(message.content).slice(0, 600)}`)
        .join('\n')
  }
  if (question) prompt += `\n\nUser's question: ${String(question).slice(0, 500)}`

  const model = env.GEMINI_VISION_MODEL || 'gemini-3.5-flash'
  const ai = new GoogleGenAI({
    apiKey: getApiKey(env),
    httpOptions: { timeout: GEMINI_TIMEOUT_MS },
  })
  let result
  try {
    result = await ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [{ text: prompt }, { inlineData: { mimeType: 'image/jpeg', data: image } }],
        },
      ],
      config: { temperature: task === 'text' ? 0.1 : 0.3 },
    })
  } catch (err) {
    throw reportGeminiError('generateContent', model, err)
  }

  const text = result.text?.trim()
  if (!text) throw new HttpError(502, 'The model returned an empty answer, try again')
  return { text }
}

// ---------- /api/place-brief ----------

export async function createPlaceBrief(env, body = {}) {
  const venue = placeField(body.venue, 'venue')
  const destination = placeField(body.destination, 'destination')
  const model = env.GEMINI_VISION_MODEL || 'gemini-3.5-flash'
  const ai = new GoogleGenAI({
    apiKey: getApiKey(env),
    httpOptions: { timeout: GEMINI_TIMEOUT_MS },
  })
  const prompt = `Use Google Search to prepare a short spoken orientation brief for a blind or low-vision person travelling independently in South Africa.

Venue: ${venue}
Destination: ${destination}

In plain text with no markdown, cover only information supported by current search results:
- the likely level or floor
- nearby anchor stores, platforms, gates, or other useful landmarks
- the nearest named entrance or parking area, when available
- the information desk or security point, when available
- accessible entrances, lifts, or step-free routes, when available
Use landmarks rather than precise walking distances. Do not invent missing details. Keep the brief under 140 words. End with this exact sentence: "I may be uncertain, and this information may be outdated, so confirm the signs or ask staff when you arrive."`

  let result
  try {
    result = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        temperature: 0.2,
        tools: [{ googleSearch: {} }],
      },
    })
  } catch (err) {
    throw reportGeminiError('placeBrief.generateContent', model, err)
  }

  let text = result.text?.trim()
  if (!text) throw new HttpError(502, 'The model returned an empty place brief, try again')
  if (!/uncertain/i.test(text) || !/outdated/i.test(text)) {
    text += ' I may be uncertain, and this information may be outdated, so confirm the signs or ask staff when you arrive.'
  }

  const chunks = result.candidates?.[0]?.groundingMetadata?.groundingChunks || []
  const sources = []
  const seen = new Set()
  for (const chunk of chunks) {
    const source = safeSource(chunk)
    if (!source || seen.has(source.url)) continue
    seen.add(source.url)
    sources.push(source)
    if (sources.length === 8) break
  }

  return { text, sources, venue, destination }
}

// ---------- /api/health ----------

export function health(env) {
  return {
    ok: true,
    hasApiKey: !!env.GEMINI_API_KEY,
    accessCodeRequired: !!env.NAVYA_ACCESS_CODE,
    liveModel: env.GEMINI_LIVE_MODEL || 'gemini-3.8-live',
    visionModel: env.GEMINI_VISION_MODEL || 'gemini-3.5-flash',
  }
}

// ---------- routing shared by Vercel functions and the Vite dev server ----------

export async function route(name, { env, method, headers, body, ip }) {
  try {
    if (name === 'health') return { status: 200, json: health(env) }
    if (method !== 'POST') throw new HttpError(405, 'Use POST')
    checkAccess(env, headers)
    rateLimit(env, ip || 'unknown', name)
    if (name === 'live-token') return { status: 200, json: await createLiveToken(env, body) }
    if (name === 'vision') return { status: 200, json: await analyzeImage(env, body) }
    if (name === 'place-brief') return { status: 200, json: await createPlaceBrief(env, body) }
    throw new HttpError(404, 'Not found')
  } catch (err) {
    const status = err.status || 500
    if (status >= 500) console.error(`[api/${name}]`, err)
    return { status, json: { error: err.message || 'Server error' } }
  }
}
