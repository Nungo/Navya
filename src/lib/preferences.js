const LOW_DATA_KEY = 'navya_low_data'

export function loadLowData() {
  try {
    return localStorage.getItem(LOW_DATA_KEY) === 'true'
  } catch {
    return false
  }
}

export function saveLowData(enabled) {
  try {
    localStorage.setItem(LOW_DATA_KEY, enabled ? 'true' : 'false')
  } catch {
    /* storage unavailable */
  }
}
