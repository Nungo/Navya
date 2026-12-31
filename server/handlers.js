import { GoogleGenAI } from '@google/genai'
import { buildAgent } from './agents.js'

// ---------- shared helpers ----------

const GEMINI_TIMEOUT_MS = 25_000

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

// Optional shared passcode so strangers can't spend your API credits.
export function checkAccess(env, headers) {
  const required = env.NAVYA_ACCESS_CODE
  if (!required) return
  const given = headers['x-navya-access'] || headers['X-Navya-Access']
  if (given !== required) throw new HttpError(401, 'Access code required')
}

// Best-effort per-IP rate limit. On serverless this resets per instance,
// so treat it as a speed bump, not a wall.
const hits = new Map()
export function rateLimit(env, ip, bucket) {
  const perMin = Number(env.NAVYA_RATE_LIMIT_PER_MIN || 20)
  if (!perMin) return
  const key = `${bucket}:${ip}`
  const now = Date.now()
  const recent = (hits.get(key) || []).filter((t) => now - t < 60_000)
  if (recent.length >= perMin) throw new HttpError(429, 'Too many requests, slow down a bit')
  recent.push(now)
  hits.set(key, recent)
}

// ---------- /api/live-token ----------

export async function createLiveToken(env, body = {}) {
  const agent = buildAgent(body.agent, env, {
    watch: !!body.watch,
    resumeHandle: typeof body.resumeHandle === 'string' ? body.resumeHandle : undefined,
  })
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
        // Lock exactly the fields we set (prompt, tools, voice, model...).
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

// ---------- /api/vision (snapshot mode) ----------

const PROMPTS = {
  scene: `You are helping a blind or low-vision person. Describe this photo for them, spoken aloud, so keep it plain text with no markdown, symbols or headings.
Cover, in this order and briefly:
1. What kind of place this is.
2. Any hazards (steps, obstacles, traffic, wet floors) and where they are.
3. The main objects and people, using clock-face directions and rough distances.
4. Any readable text, quoted exactly.
5. Lighting and notable colours, only if useful.
Keep it under 120 words unless the scene is complex.`,

  text: `You are reading text aloud for a blind or low-vision person. Plain text only, no markdown.
- Read ALL visible text exactly, in natural reading order. Mention the title or heading first.
- For menus, receipts or labels, keep items grouped sensibly (item then price).
- If part is cut off or blurry, say which part and how to move the camera to fix it.
- If there's no readable text, say "I can't find any readable text" and suggest moving closer or adding light.`,

  navigation: `You are helping a blind or low-vision person decide whether the path ahead looks clear. Plain text only, no markdown.
Start with exactly one of: "Looks clear.", "Caution.", or "Stop."
Then in two or three short sentences: what's directly ahead, any obstacles or hazards with clock-face direction and rough distance, and what to do.
If the image is too dark or blurry to judge, start with "Caution." and say so.
Remind them to confirm with their cane, guide dog or a sighted person before crossing roads.`,

  followup: `You are helping a blind or low-vision person understand a photo they took. Answer their question directly and briefly, in plain text with no markdown. If you can't tell from the image, say so.`,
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
        .map((m) => `${m.role === 'user' ? 'User' : 'Navya'}: ${String(m.content).slice(0, 600)}`)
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

// ---------- /api/health ----------

export function health(env) {
  return {
    ok: true,
    hasApiKey: !!env.GEMINI_API_KEY,
    accessCodeRequired: !!env.NAVYA_ACCESS_CODE,
    liveModel: env.GEMINI_LIVE_MODEL || 'gemini-3.8-live',
    transcribeModel: env.GEMINI_TRANSCRIBE_MODEL || 'gemini-3.5-transcribe-live',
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
    throw new HttpError(404, 'Not found')
  } catch (err) {
    const status = err.status || 500
    if (status >= 500) console.error(`[api/${name}]`, err)
    return { status, json: { error: err.message || 'Server error' } }
  }
}
