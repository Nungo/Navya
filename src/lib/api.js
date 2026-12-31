// Talks to Navya's own server (/api/*). The Gemini key stays on the server.

const ACCESS_KEY = 'navya_access_code'
const FETCH_TIMEOUT_MS = 30_000

export const getAccessCode = () => {
  try {
    return localStorage.getItem(ACCESS_KEY) || ''
  } catch {
    return ''
  }
}

export const setAccessCode = (code) => {
  try {
    if (code) localStorage.setItem(ACCESS_KEY, code)
    else localStorage.removeItem(ACCESS_KEY)
  } catch {
    /* storage unavailable */
  }
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

async function request(path, options = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const res = await fetch(path, { ...options, signal: controller.signal })
    const data = await res.json().catch(() => ({}))
    return { res, data }
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new ApiError(504, 'The request timed out after 30 seconds. Please try again.')
    }
    throw new ApiError(0, 'Network error, check your connection')
  } finally {
    clearTimeout(timer)
  }
}

async function post(path, body) {
  const { res, data } = await request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-navya-access': getAccessCode() },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new ApiError(res.status, data.error || `Request failed (${res.status})`)
  return data
}

export const getHealth = () =>
  request('/api/health')
    .then(({ res, data }) => (res.ok ? data : null))
    .catch(() => null)

export const getLiveToken = (agent, opts = {}) => post('/api/live-token', { agent, ...opts })

export const analyzeImage = (task, image, { question, history } = {}) =>
  post('/api/vision', { task, image, question, history }).then((data) => data.text)

export const getPlaceBrief = (venue, destination) =>
  post('/api/place-brief', { venue, destination })
