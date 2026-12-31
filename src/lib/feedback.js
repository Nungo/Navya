// Haptics + screen flash, shared by every mode.

const PATTERNS = {
  urgent: [200, 100, 200, 100, 200],
  caution: [120, 60, 120],
  attention: [120, 60, 120],
  info: [50],
}

let flashListener = null
export const onFlash = (fn) => {
  flashListener = fn
}

export function alertUser(level = 'info') {
  try {
    if ('vibrate' in navigator) navigator.vibrate(PATTERNS[level] || PATTERNS.info)
  } catch {
    /* not supported */
  }
  flashListener?.(level)
}

// Browser text-to-speech for snapshot mode and short status announcements.
export function speak(text, { rate = 1, interrupt = true } = {}) {
  if (!('speechSynthesis' in window) || !text) return
  if (interrupt) speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.rate = rate
  speechSynthesis.speak(u)
}

export const stopSpeaking = () => {
  if ('speechSynthesis' in window) speechSynthesis.cancel()
}
