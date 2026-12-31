// Talks to Navya's own server (/api/*). The Gemini key stays on the server.

const ACCESS_KEY = 'navya_access_code'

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

async function post(path, body) {
  let res
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-navya-access': getAccessCode() },
      body: JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'Network error, check your connection')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, data.error || `Request failed (${res.status})`)
  return data
}

export const getHealth = () =>
  fetch('/api/health')
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)

export const getLiveToken = (agent, opts = {}) => post('/api/live-token', { agent, ...opts })

export const analyzeImage = (task, image, { question, history } = {}) =>
  post('/api/vision', { task, image, question, history }).then((d) => d.text)
