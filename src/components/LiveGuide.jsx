import { useEffect, useRef, useState } from 'react'
import {
  Radio, Square, Mic, MicOff, SwitchCamera, Eye, Scan, BookOpen, Navigation, Footprints, Loader2,
} from 'lucide-react'
import { LiveAgent } from '../lib/liveAgent'
import { MicStream, PcmPlayer } from '../lib/audio'
import { openCamera, closeCamera, captureJpeg } from '../lib/camera'
import { alertUser } from '../lib/feedback'

const QUICK = [
  { icon: Scan, label: "What's around me?", text: 'Describe what is in front of me right now.' },
  { icon: BookOpen, label: 'Read this', text: 'Read the text in view, exactly as written.' },
  { icon: Navigation, label: 'Path clear?', text: 'Is the path directly ahead of me clear? Any hazards?' },
]

const STATUS_LABEL = {
  idle: 'Not connected',
  connecting: 'Connecting…',
  reconnecting: 'Reconnecting…',
  live: 'Live',
  error: 'Disconnected',
}

export default function LiveGuide({ onNeedAccess }) {
  const videoRef = useRef(null)
  const agentRef = useRef(null)
  const micRef = useRef(null)
  const playerRef = useRef(null)
  const frameTimer = useRef(null)
  const turnRef = useRef({ user: null, agent: null })
  const logEndRef = useRef(null)

  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [facing, setFacing] = useState('environment')
  const [muted, setMuted] = useState(false)
  const [watch, setWatch] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [log, setLog] = useState([])
  const [seconds, setSeconds] = useState(0)

  const active = status === 'live' || status === 'connecting' || status === 'reconnecting'

  // Transcript: append streamed chunks to the current line for each speaker.
  const appendLine = (who, chunk) => {
    setLog((prev) => {
      const id = turnRef.current[who]
      if (id && prev.length && prev[prev.length - 1].id === id) {
        const copy = prev.slice()
        copy[copy.length - 1] = { ...copy[copy.length - 1], text: copy[copy.length - 1].text + chunk }
        return copy
      }
      const newId = `${who}-${Date.now()}-${Math.random()}`
      turnRef.current[who] = newId
      turnRef.current[who === 'user' ? 'agent' : 'user'] = null
      return [...prev.slice(-60), { id: newId, who, text: chunk.trimStart() }]
    })
  }

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [log])

  useEffect(() => {
    if (status !== 'live') return
    const t = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [status])

  const startFrames = () => {
    clearInterval(frameTimer.current)
    frameTimer.current = setInterval(() => {
      if (document.hidden) return
      const frame = captureJpeg(videoRef.current, 768, 0.7)
      if (frame) agentRef.current?.sendVideoFrame(frame)
    }, 1000) // Live API takes up to 1 frame per second
  }

  const start = async () => {
    setError('')
    setSeconds(0)
    try {
      // Audio playback must be unlocked inside the tap handler (iOS).
      playerRef.current = new PcmPlayer(24000)
      playerRef.current.onSpeakingChange = setSpeaking
      await playerRef.current.resume()

      await openCamera(videoRef.current, facing)

      agentRef.current = new LiveAgent('guide', {
        onStatus: (s, detail) => {
          if (s === 'error') teardown()
          setStatus(s)
          if (detail) setError(detail)
        },
        onError: (m) => setError(m),
        onAudio: (data, mime) => playerRef.current?.play(data, mime),
        onInterrupted: () => playerRef.current?.interrupt(),
        onUserText: (t) => appendLine('user', t),
        onAgentText: (t) => appendLine('agent', t),
        onText: (t) => appendLine('agent', t),
        onTurnComplete: () => {
          turnRef.current = { user: null, agent: null }
        },
        onToolCall: async (fc) => {
          if (fc.name === 'alert_user') {
            alertUser(fc.args?.level || 'caution')
            return 'alert shown'
          }
          return 'unknown tool'
        },
      })
      await agentRef.current.connect({ watch })

      micRef.current = new MicStream()
      await micRef.current.start((b64) => agentRef.current?.sendAudio(b64))
      micRef.current.setMuted(muted)

      startFrames()
      agentRef.current.sendText('Hi Navya, I just started. Briefly tell me what you can see.')
    } catch (err) {
      console.error(err)
      if (err?.status === 401) onNeedAccess?.()
      setError(err?.message || 'Could not start the live guide')
      teardown()
      setStatus('error')
    }
  }

  // Releases camera, mic, audio and the connection without touching status.
  const teardown = () => {
    clearInterval(frameTimer.current)
    const agent = agentRef.current
    agentRef.current = null
    micRef.current?.stop()
    agent?.close()
    playerRef.current?.close()
    closeCamera(videoRef.current)
    micRef.current = playerRef.current = null
    setSpeaking(false)
  }

  const stop = () => {
    teardown()
    setStatus('idle')
  }

  useEffect(() => () => stop(), []) // eslint-disable-line react-hooks/exhaustive-deps

  const flipCamera = async () => {
    const next = facing === 'user' ? 'environment' : 'user'
    setFacing(next)
    if (videoRef.current?.srcObject) {
      closeCamera(videoRef.current)
      await openCamera(videoRef.current, next).catch((e) => setError(e.message))
    }
  }

  const toggleMute = () => {
    const m = !muted
    setMuted(m)
    micRef.current?.setMuted(m)
  }

  const toggleWatch = async () => {
    const w = !watch
    setWatch(w)
    if (agentRef.current && status === 'live') {
      try {
        await agentRef.current.restart({ watch: w })
      } catch (err) {
        setError(err.message)
      }
    }
  }

  const ask = (text) => {
    playerRef.current?.interrupt()
    appendLine('user', text)
    turnRef.current.user = null
    agentRef.current?.sendText(text)
  }

  const mm = String(Math.floor(seconds / 60)).padStart(2, '0')
  const ss = String(seconds % 60).padStart(2, '0')

  return (
    <div>
      <div className="mb-4 relative bg-black rounded-2xl overflow-hidden aspect-[3/4] sm:aspect-video max-h-[60vh] border border-white/10">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="w-full h-full object-cover"
          style={{ transform: facing === 'user' ? 'scaleX(-1)' : 'none' }}
        />
        {!active && (
          <div className="absolute inset-0 flex items-center justify-center glass">
            <div className="text-center px-6">
              <Eye className="w-12 h-12 mx-auto mb-3 opacity-60" />
              <p className="text-gray-300">Live Guide talks with you in real time while it watches through your camera.</p>
            </div>
          </div>
        )}

        <div className="absolute top-3 left-3 glass-badge px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-2 border border-white/20" role="status" aria-live="polite">
          {status === 'live' ? (
            <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
          ) : active ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : null}
          <span>{STATUS_LABEL[status]}</span>
          {status === 'live' && <span className="text-gray-400 font-normal">{mm}:{ss}</span>}
        </div>

        {speaking && (
          <div className="absolute bottom-3 left-3 glass-badge px-3 py-1.5 rounded-full text-xs font-bold border border-white/30">
            Navya is speaking
          </div>
        )}

        <button
          onClick={flipCamera}
          className="absolute top-3 right-3 glass p-3 rounded-full border border-white/30 hover:border-white/50"
          aria-label={`Switch to ${facing === 'user' ? 'back' : 'front'} camera`}
        >
          <SwitchCamera className="w-5 h-5" />
        </button>
      </div>

      {!active ? (
        <button
          onClick={start}
          className="w-full glass-button py-5 rounded-xl font-semibold text-lg mb-4 border border-white/30 hover:border-white/50 flex items-center justify-center gap-2"
        >
          <Radio className="w-6 h-6" />
          <span>Start Live Guide</span>
        </button>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <button
              onClick={toggleMute}
              aria-pressed={muted}
              className={`py-4 rounded-xl font-semibold flex items-center justify-center gap-2 border ${muted ? 'border-yellow-500/60 glass-active' : 'border-white/20 glass-button'}`}
            >
              {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              <span>{muted ? 'Mic muted' : 'Mic on'}</span>
            </button>
            <button
              onClick={toggleWatch}
              aria-pressed={watch}
              disabled={status !== 'live'}
              className={`py-4 rounded-xl font-semibold flex items-center justify-center gap-2 border disabled:opacity-50 ${watch ? 'border-green-500/60 glass-active' : 'border-white/20 glass-button'}`}
            >
              <Footprints className="w-5 h-5" />
              <span>{watch ? 'Watch mode on' : 'Watch mode'}</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3 mb-3">
            {QUICK.map(({ icon: Icon, label, text }) => (
              <button
                key={label}
                onClick={() => ask(text)}
                disabled={status !== 'live'}
                className="py-3 rounded-xl text-xs sm:text-sm font-semibold glass border border-white/15 hover:border-white/30 flex flex-col items-center gap-1 disabled:opacity-50"
              >
                <Icon className="w-5 h-5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <button
            onClick={stop}
            className="w-full glass-button py-4 rounded-xl font-semibold mb-4 border border-red-500/50 hover:border-red-500/70 flex items-center justify-center gap-2"
          >
            <Square className="w-5 h-5" />
            <span>End session</span>
          </button>
        </>
      )}

      {error && (
        <div className="mb-4 p-3 rounded-xl border border-red-500/40 bg-red-500/10 text-sm" role="alert">
          {error}
        </div>
      )}

      {watch && status === 'live' && (
        <p className="mb-3 text-xs text-gray-400">
          Watch mode: Navya stays quiet and speaks up when something changes. It reacts to every frame, so it uses more credits.
        </p>
      )}

      {log.length > 0 && (
        <div className="glass p-4 rounded-xl border border-white/10 max-h-72 overflow-y-auto" aria-label="Conversation transcript">
          <div className="space-y-2">
            {log.map((l) => (
              <p key={l.id} className={`text-sm leading-relaxed ${l.who === 'user' ? 'text-gray-400' : 'text-white'}`}>
                <span className="font-semibold">{l.who === 'user' ? 'You: ' : 'Navya: '}</span>
                {l.text}
              </p>
            ))}
            <div ref={logEndRef} />
          </div>
        </div>
      )}

      <p className="mt-4 text-xs text-gray-500">
        Navya is an aid, not a replacement for your cane, guide dog or a sighted guide. Always double-check before crossing roads.
      </p>
    </div>
  )
}
