import { useEffect, useState } from 'react'
import {
  AlertTriangle, Baby, Bell, Car, Coffee, Dog, Droplets, HandMetal, MessageCircle, Phone, Smile, Volume2,
  Radio, MicOff, Download, Trash2, Loader2, Volume,
} from 'lucide-react'
import soundClassifier from '../lib/soundClassifier'
import { alertUser } from '../lib/feedback'

const ICONS = { AlertTriangle, Baby, Bell, Car, Coffee, Dog, Droplets, HandMetal, MessageCircle, Phone, Smile, Volume2 }

const URGENCY_STYLE = {
  urgent: 'border-[var(--danger)] bg-[var(--surface)]',
  attention: 'border-[var(--live)] bg-[var(--surface)]',
  info: 'border-[var(--line)] bg-[var(--surface)]',
}

export default function SoundAlerts() {
  const [state, setState] = useState('idle') // idle | loading | listening | error
  const [events, setEvents] = useState([])
  const [level, setLevel] = useState(0)
  const [showSpeech, setShowSpeech] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => () => soundClassifier.stop(), [])

  const start = async () => {
    setError('')
    setState('loading')
    try {
      await soundClassifier.start((ev) => {
        if (ev.urgency === 'info' && !showSpeech) return
        setEvents((prev) => [{ ...ev, id: Date.now(), time: new Date().toLocaleTimeString() }, ...prev].slice(0, 100))
        alertUser(ev.urgency)
      }, setLevel)
      setState('listening')
    } catch (e) {
      console.error(e)
      setError(e.message || 'Could not start sound detection')
      setState('error')
    }
  }

  const stop = () => {
    soundClassifier.stop()
    setLevel(0)
    setState('idle')
  }

  const exportLog = () => {
    const text = events
      .map((e) => `[${e.time}] ${e.label} (${e.urgency}) - heard as "${e.raw}" - ${e.confidence}% confident`)
      .join('\n')
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `navya-sounds-${new Date().toISOString().slice(0, 16)}.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div>
      <div className="mb-4 glass rounded-2xl border border-white/10 p-5 min-h-[45vh] max-h-[60vh] overflow-y-auto">
        <div className="flex items-center gap-2 mb-3">
          {state === 'listening' && <span className="w-3 h-3 rounded-full bg-[var(--live)] animate-pulse" />}
          <h2 className="text-xl font-bold">Sound alerts</h2>
        </div>

        {state === 'listening' && (
          <div className="mb-4 h-2 rounded-full bg-white/10 overflow-hidden" aria-hidden="true">
            <div className="h-full bg-[var(--live)] transition-all" style={{ width: `${level}%` }} />
          </div>
        )}

        {events.length === 0 && (
          <div className="text-center py-10 text-[var(--muted)]">
            <Volume className={`w-12 h-12 mx-auto mb-3 opacity-50 ${state === 'listening' ? 'animate-pulse' : ''}`} />
            <p>
              {state === 'listening'
                ? 'Listening for alarms, doorbells, knocks, babies, dogs, horns…'
                : 'Start listening and your phone will flash and vibrate for important sounds.'}
            </p>
          </div>
        )}

        <div className="space-y-3" aria-live="assertive">
          {events.map((e) => {
            const Icon = ICONS[e.icon] || Volume2
            return (
              <div key={e.id} className={`p-4 rounded-lg border-2 ${URGENCY_STYLE[e.urgency]} animate-fadeIn`}>
                <div className="flex items-start gap-3">
                  <Icon className="w-8 h-8 shrink-0" />
                  <div>
                    <p className="font-bold text-lg">{e.label}</p>
                    <p className="text-xs text-[var(--muted)]">
                      {e.time} · {e.confidence}% sure · heard as “{e.raw}”
                    </p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {error && (
        <div className="mb-3 p-3 rounded-xl border border-[var(--danger)] bg-[var(--surface)] text-sm" role="alert">
          {error}
        </div>
      )}

      <label className="flex items-center gap-3 mb-3 text-sm text-[var(--muted)]">
        <input type="checkbox" checked={showSpeech} onChange={(e) => setShowSpeech(e.target.checked)} className="w-5 h-5" disabled={state === 'listening'} />
        Also show when people are talking or laughing
      </label>

      <div className="space-y-3">
        {state !== 'listening' ? (
          <button
            onClick={start}
            disabled={state === 'loading'}
            className="w-full glass-button py-5 rounded-xl font-semibold text-lg border border-white/20 hover:border-white/40 flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {state === 'loading' ? <Loader2 className="w-5 h-5 animate-spin" /> : <Radio className="w-5 h-5" />}
            {state === 'loading' ? 'Loading sound model…' : 'Start listening'}
          </button>
        ) : (
          <button
            onClick={stop}
            className="w-full glass-button py-5 rounded-xl font-semibold text-lg border border-[var(--danger)] flex items-center justify-center gap-2"
          >
            <MicOff className="w-5 h-5" /> Stop listening
          </button>
        )}
        {events.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            <button onClick={exportLog} className="glass py-3 rounded-xl text-sm font-semibold border border-white/20 flex items-center justify-center gap-2">
              <Download className="w-4 h-4" /> Export
            </button>
            <button onClick={() => setEvents([])} className="glass py-3 rounded-xl text-sm font-semibold border border-white/10 flex items-center justify-center gap-2">
              <Trash2 className="w-4 h-4" /> Clear
            </button>
          </div>
        )}
      </div>

      <p className="mt-4 text-xs text-[var(--muted)]">
        Runs fully on your phone with Google's YAMNet model, so it's free and audio never leaves the device. Don't rely on it as your only smoke alarm warning.
      </p>
    </div>
  )
}
