const KEYS = {
  lowData: 'navya_low_data',
  speechRate: 'navya_speech_rate',
  theme: 'navya_theme',
  welcomeSeen: 'navya_welcome_seen',
  sessionBytes: 'navya_last_session_bytes',
}

function read(key, fallback = '') {
  try {
    return localStorage.getItem(key) ?? fallback
  } catch {
    return fallback
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, String(value))
  } catch {
    /* storage unavailable */
  }
}

export const loadLowData = () => read(KEYS.lowData) === 'true'
export const saveLowData = (enabled) => write(KEYS.lowData, enabled)

export function loadSpeechRate() {
  const value = Number(read(KEYS.speechRate, '0.95'))
  return Number.isFinite(value) ? Math.min(1.2, Math.max(0.8, value)) : 0.95
}
export const saveSpeechRate = (rate) => write(KEYS.speechRate, rate)

export function loadTheme() {
  const value = read(KEYS.theme, 'system')
  return value === 'dark' || value === 'light' || value === 'system' ? value : 'system'
}
export const saveTheme = (theme) =>
  write(KEYS.theme, theme === 'dark' || theme === 'light' ? theme : 'system')

export const hasSeenWelcome = () => read(KEYS.welcomeSeen) === 'true'
export const markWelcomeSeen = () => write(KEYS.welcomeSeen, true)
export const resetWelcome = () => write(KEYS.welcomeSeen, false)

export function loadLastSessionBytes() {
  const value = Number(read(KEYS.sessionBytes, '0'))
  return Number.isFinite(value) && value > 0 ? value : 0
}
export const saveLastSessionBytes = (bytes) => write(KEYS.sessionBytes, Math.max(0, Math.round(bytes)))
