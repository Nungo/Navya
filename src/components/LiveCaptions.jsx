import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff, Download, Trash2, FileText, Loader2, Type } from 'lucide-react'
import { LiveAgent } from '../lib/liveAgent'
import { MicStream } from '../lib/audio'

const SIZES = ['text-lg', 'text-2xl', 'text-4xl']

// Live captions. Uses Gemini Transcribe Live (any browser, multilingual,
// auto language detection). Falls back to the browser's speech recognition
// if the server can't hand out a token.
export default function LiveCaptions({ onNeedAccess }) {
  const agentRef = useRef(null)
  const micRef = useRef(null)
  const browserRec = useRef(null)
  const wantOn = useRef(false)
  const endRef = useRef(null)

  const [status, setStatus] = useState('idle')
  const [engine, setEngine] = useState(null)
  const [captions, setCaptions] = useState([])
  const [interim, setInterim] = useState('')
  const [error, setError] = useState('')
  const [size, setSize] = useState(1)

  const active = status !== 'idle' && status !== 'error'

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [captions, interim])

  const commit = (text) => {
    const t = text.trim()
    if (!t) return
    setCaptions((prev) => [...prev, { id: Date.now() + Math.random(), text: t, time: new Date().toLocaleTimeString() }])
    setInterim('')
  }

  const startGemini = async () => {
    agentRef.current = new LiveAgent('captions', {
      onStatus: (s, detail) => {
        // Transcribe sessions run ~10 minutes; LiveAgent reconnects with a fresh token.
        if (s === 'error') {
          micRef.current?.stop()
          wantOn.current = false
        }
        setStatus(s)
        if (detail) setError(detail)
      },
      onUserInterim: (t) => setInterim(t),
      onUserText: (t) => commit(t),
      onError: (m) => setError(m),
    })
    await agentRef.current.connect()
    micRef.current = new MicStream()
    await micRef.current.start((b64) => agentRef.current?.sendAudio(b64))
    setEngine('Gemini Transcribe Live')
  }

  const startBrowser = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) throw new Error('Live captions need the Navya server, or Chrome/Edge for the offline fallback.')
    const rec = new SR()
    rec.continuous = true
    rec.interimResults = true
    rec.lang = navigator.language || 'en-US'
    rec.onresult = (e) => {
      const r = e.results[e.results.length - 1]
      if (r.isFinal) commit(r[0].transcript)
      else setInterim(r[0].transcript)
    }
    rec.onerror = (e) => {
      if (e.error === 'not-allowed') {
        wantOn.current = false
        setError('Microphone access denied.')
      }
    }
    // Chrome stops after silence; restart while the user still wants captions.
    // (Uses a ref so this isn't a stale closure, which was the old bug.)
    rec.onend = () => {
      if (wantOn.current) {
        try {
          rec.start()
        } catch {
          /* already started */
        }
      } else setStatus('idle')
    }
    rec.start()
    browserRec.current = rec
    setStatus('live')
    setEngine('Browser speech recognition (fallback)')
  }

  const start = async () => {
    setError('')
    wantOn.current = true
    setStatus('connecting')
    try {
      await startGemini()
    } catch (err) {
      console.warn('Gemini captions unavailable, falling back', err)
      if (err?.status === 401) onNeedAccess?.()
      micRef.current?.stop()
      agentRef.current?.close()
      try {
        startBrowser()
        if (err?.message) setError(`Using browser captions: ${err.message}`)
      } catch (e2) {
        setError(e2.message)
        setStatus('error')
        wantOn.current = false
      }
    }
  }

  const stop = () => {
    wantOn.current = false
    micRef.current?.stop()
    agentRef.current?.close()
    browserRec.current?.stop()
    micRef.current = agentRef.current = browserRec.current = null
    if (interim) commit(interim)
    setStatus('idle')
  }

  useEffect(() => () => stop(), []) // eslint-disable-line react-hooks/exhaustive-deps

  const exportTranscript = () => {
    const text = captions.map((c) => `[${c.time}] ${c.text}`).join('\n')
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `navya-transcript-${new Date().toISOString().slice(0, 16)}.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div>
      <div className="mb-4 glass rounded-2xl border border-white/10 p-5 min-h-[45vh] max-h-[60vh] overflow-y-auto" aria-live="polite">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            {status === 'live' && <span className="w-3 h-3 rounded-full bg-[var(--live)] animate-pulse" />}
            {(status === 'connecting' || status === 'reconnecting') && <Loader2 className="w-4 h-4 animate-spin" />}
            <h2 className="text-xl font-bold">Live Captions</h2>
          </div>
          <button
            onClick={() => setSize((s) => (s + 1) % SIZES.length)}
            className="glass px-3 py-1.5 rounded-lg border border-white/20 flex items-center gap-1 text-sm"
            aria-label="Change caption size"
          >
            <Type className="w-4 h-4" /> Size
          </button>
        </div>

        {captions.length === 0 && !interim && !active && (
          <div className="text-center py-12 text-[var(--muted)]">
            <FileText className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p>Start captions and put your phone near whoever is talking.</p>
          </div>
        )}

        <div className="space-y-3">
          {captions.map((c) => (
            <div key={c.id} className="glass-active p-3 rounded-lg border border-white/10">
              <div className="text-xs text-[var(--muted)] mb-1">{c.time}</div>
              <p className={`${SIZES[size]} leading-snug`}>{c.text}</p>
            </div>
          ))}
          {interim && (
            <div className="p-3 rounded-lg border border-white/30">
              <div className="text-xs text-[var(--muted)] mb-1">Now</div>
              <p className={`${SIZES[size]} leading-snug text-[var(--muted)]`}>{interim}</p>
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      {engine && active && <p className="text-xs text-[var(--muted)] mb-3">Using {engine}</p>}
      {error && (
        <div className="mb-3 p-3 rounded-xl border border-[var(--live)] bg-[var(--surface)] text-sm" role="alert">
          {error}
        </div>
      )}

      <div className="space-y-3">
        {!active ? (
          <button
            onClick={start}
            className="w-full glass-button py-5 rounded-xl font-semibold text-lg border border-white/20 hover:border-white/40 flex items-center justify-center gap-2"
          >
            <Mic className="w-5 h-5" /> Start captions
          </button>
        ) : (
          <button
            onClick={stop}
            className="w-full glass-button py-5 rounded-xl font-semibold text-lg border border-[var(--danger)] flex items-center justify-center gap-2"
          >
            <MicOff className="w-5 h-5" /> Stop captions
          </button>
        )}
        {captions.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            <button onClick={exportTranscript} className="glass py-3 rounded-xl text-sm font-semibold border border-white/20 flex items-center justify-center gap-2">
              <Download className="w-4 h-4" /> Export
            </button>
            <button onClick={() => setCaptions([])} className="glass py-3 rounded-xl text-sm font-semibold border border-white/10 flex items-center justify-center gap-2">
              <Trash2 className="w-4 h-4" /> Clear
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
