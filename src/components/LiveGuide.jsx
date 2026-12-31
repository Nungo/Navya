import { useEffect, useRef, useState } from 'react'
import {
  Radio,
  Square,
  Mic,
  MicOff,
  SwitchCamera,
  Eye,
  Footprints,
  Loader2,
  ShoppingBasket,
  Hand,
  Tags,
  CalendarClock,
  Signpost,
  ScanText,
  ShieldQuestion,
  MapPin,
} from 'lucide-react'
import { LiveAgent } from '../lib/liveAgent'
import { MicStream, PcmPlayer } from '../lib/audio'
import { openCamera, closeCamera, captureJpeg } from '../lib/camera'
import { alertUser } from '../lib/feedback'
import { loadLowData, saveLowData } from '../lib/preferences'

const GROCERY_QUICK = [
  { icon: ShoppingBasket, label: 'Next item', text: 'What is the next unchecked item, and can you see where I should start looking?' },
  { icon: Hand, label: 'Hand guide', text: 'Start hand guide mode for the item we just identified. Use very short repeated cues.' },
  { icon: Tags, label: 'Read price', text: 'Read the exact price tag, including normal, loyalty, multi-buy, and per-kilogram prices.' },
  { icon: CalendarClock, label: 'Read date', text: 'Read the expiry, use-by, or best-before date on the product.' },
]

const PLACE_QUICK = [
  { icon: ScanText, label: 'Scan signs', text: 'Read the signs and level numbers around me, then tell me which one helps our route.' },
  { icon: Signpost, label: 'Where am I?', text: 'Use visible landmarks and signs to work out where I am inside the venue.' },
  { icon: ShieldQuestion, label: 'Find help', text: 'Help me find security or an information desk and tell me the exact question to ask.' },
  { icon: MapPin, label: 'Confirm place', text: 'Check the visible sign and confirm whether I have reached my destination.' },
]

const STATUS_LABEL = {
  idle: 'Not connected',
  connecting: 'Connecting',
  reconnecting: 'Reconnecting',
  live: 'Live guidance active',
  error: 'Disconnected',
}

function base64ByteLength(value) {
  if (!value) return 0
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((value.length * 3) / 4) - padding)
}

export default function LiveGuide({ mission, context, title, onNeedAccess, onToolCall }) {
  const videoRef = useRef(null)
  const agentRef = useRef(null)
  const micRef = useRef(null)
  const playerRef = useRef(null)
  const frameTimer = useRef(null)
  const turnRef = useRef({ user: null, agent: null })
  const logEndRef = useRef(null)
  const bytesRef = useRef(0)
  const immediateFrameBlocked = useRef(false)

  const [status, setStatus] = useState('idle')
  const [announcement, setAnnouncement] = useState('Ready to start')
  const [error, setError] = useState('')
  const [facing, setFacing] = useState('environment')
  const [muted, setMuted] = useState(false)
  const [watch, setWatch] = useState(false)
  const [lowData, setLowData] = useState(loadLowData)
  const [speaking, setSpeaking] = useState(false)
  const [log, setLog] = useState([])
  const [seconds, setSeconds] = useState(0)
  const [sentBytes, setSentBytes] = useState(0)

  const active = status === 'live' || status === 'connecting' || status === 'reconnecting'
  const quickActions = mission === 'grocery' ? GROCERY_QUICK : PLACE_QUICK

  const appendLine = (who, chunk) => {
    setLog((previous) => {
      const id = turnRef.current[who]
      if (id && previous.length && previous[previous.length - 1].id === id) {
        const copy = previous.slice()
        copy[copy.length - 1] = { ...copy[copy.length - 1], text: copy[copy.length - 1].text + chunk }
        return copy
      }
      const newId = `${who}-${Date.now()}-${Math.random()}`
      turnRef.current[who] = newId
      turnRef.current[who === 'user' ? 'agent' : 'user'] = null
      return [...previous.slice(-60), { id: newId, who, text: chunk.trimStart() }]
    })
  }

  const addSentBytes = (amount) => {
    bytesRef.current += amount
  }

  const sendFrame = (immediate = false) => {
    if (!agentRef.current || document.hidden) return
    if (immediate) {
      if (immediateFrameBlocked.current) return
      immediateFrameBlocked.current = true
      setTimeout(() => {
        immediateFrameBlocked.current = false
      }, 750)
    }
    const maxSize = lowData ? 512 : 768
    const quality = lowData ? 0.62 : 0.7
    const frame = captureJpeg(videoRef.current, maxSize, quality)
    if (!frame) return
    agentRef.current.sendVideoFrame(frame)
    addSentBytes(base64ByteLength(frame))
  }

  const startFrames = () => {
    clearInterval(frameTimer.current)
    frameTimer.current = setInterval(() => sendFrame(false), lowData ? 3000 : 1000)
  }

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [log])

  useEffect(() => {
    if (status !== 'live') return
    const timer = setInterval(() => {
      setSeconds((value) => value + 1)
      setSentBytes(bytesRef.current)
    }, 1000)
    return () => clearInterval(timer)
  }, [status])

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
    setSentBytes(bytesRef.current)
  }

  const start = async () => {
    setError('')
    setSeconds(0)
    bytesRef.current = 0
    setSentBytes(0)
    setAnnouncement('Starting camera and live guidance')
    try {
      playerRef.current = new PcmPlayer(24000)
      playerRef.current.onSpeakingChange = setSpeaking
      await playerRef.current.resume()
      await openCamera(videoRef.current, facing)

      agentRef.current = new LiveAgent('guide', {
        onStatus: (nextStatus, detail) => {
          if (nextStatus === 'error') teardown()
          setStatus(nextStatus)
          setAnnouncement(detail || STATUS_LABEL[nextStatus] || nextStatus)
          if (detail) setError(detail)
        },
        onError: (message) => {
          setError(message)
          setAnnouncement(`Error: ${message}`)
        },
        onAudio: (data, mime) => playerRef.current?.play(data, mime),
        onInterrupted: () => playerRef.current?.interrupt(),
        onUserInterim: () => sendFrame(true),
        onUserText: (text) => {
          appendLine('user', text)
          sendFrame(true)
        },
        onAgentText: (text) => appendLine('agent', text),
        onText: (text) => appendLine('agent', text),
        onTurnComplete: () => {
          turnRef.current = { user: null, agent: null }
        },
        onToolCall: async (call) => {
          if (call.name === 'alert_user') {
            alertUser(call.args?.level || 'caution')
            setAnnouncement(call.args?.message || 'Navya sent an alert')
            return 'Alert shown to the user.'
          }
          if (onToolCall) {
            const result = await onToolCall(call)
            setAnnouncement(typeof result === 'string' ? result : 'Shopping list updated')
            return result
          }
          return 'That tool is not available in this mission.'
        },
      })
      await agentRef.current.connect({ mission, context, watch, lowData })

      micRef.current = new MicStream()
      await micRef.current.start((audio) => {
        agentRef.current?.sendAudio(audio)
        addSentBytes(base64ByteLength(audio))
      })
      micRef.current.setMuted(muted)
      startFrames()
      sendFrame(true)

      const opening =
        mission === 'grocery'
          ? 'We are starting the grocery run. Read my list, then help me with the first unchecked item.'
          : 'We are starting the place-finding mission. Use the brief as uncertain orientation, then verify the route from visible signs.'
      agentRef.current.sendText(opening)
      addSentBytes(new TextEncoder().encode(opening).byteLength)
    } catch (err) {
      console.error(err)
      if (err?.status === 401) onNeedAccess?.()
      const message = err?.message || 'Could not start live guidance'
      setError(message)
      setAnnouncement(`Could not start: ${message}`)
      teardown()
      setStatus('error')
    }
  }

  const stop = () => {
    teardown()
    setStatus('idle')
    setAnnouncement('Live guidance ended')
  }

  useEffect(() => () => stop(), []) // eslint-disable-line react-hooks/exhaustive-deps

  const flipCamera = async () => {
    const next = facing === 'user' ? 'environment' : 'user'
    setFacing(next)
    if (videoRef.current?.srcObject) {
      closeCamera(videoRef.current)
      await openCamera(videoRef.current, next).catch((err) => setError(err.message))
      sendFrame(true)
    }
  }

  const toggleMute = () => {
    const next = !muted
    setMuted(next)
    micRef.current?.setMuted(next)
    setAnnouncement(next ? 'Microphone muted' : 'Microphone on')
  }

  const toggleWatch = async () => {
    const next = !watch
    setWatch(next)
    setAnnouncement(next ? 'Watch mode on' : 'Watch mode off')
    if (agentRef.current && status === 'live') {
      try {
        await agentRef.current.restart({ watch: next })
      } catch (err) {
        setError(err.message)
      }
    }
  }

  const toggleLowData = () => {
    const next = !lowData
    setLowData(next)
    saveLowData(next)
    setAnnouncement(next ? 'Low data mode on' : 'Low data mode off')
  }

  const ask = (text) => {
    playerRef.current?.interrupt()
    appendLine('user', text)
    turnRef.current.user = null
    agentRef.current?.sendText(text)
    addSentBytes(new TextEncoder().encode(text).byteLength)
    sendFrame(true)
  }

  const minutes = String(Math.floor(seconds / 60)).padStart(2, '0')
  const remainingSeconds = String(seconds % 60).padStart(2, '0')
  const megabytes = (sentBytes / 1_000_000).toFixed(2)

  return (
    <section aria-labelledby="live-guide-title">
      <h2 id="live-guide-title" className="text-2xl font-bold mb-2">{title}</h2>
      <p className="text-gray-300 mb-4">
        Navya uses your camera and microphone to guide this errand in real time.
      </p>
      <div className="sr-only" aria-live="assertive" aria-atomic="true">{announcement}</div>

      <label className={`mb-4 flex items-start gap-3 rounded-xl border p-4 min-h-14 ${active ? 'border-white/10 opacity-70' : 'border-white/25 glass'}`}>
        <input
          type="checkbox"
          checked={lowData}
          onChange={toggleLowData}
          disabled={active}
          className="mt-0.5 h-6 w-6 shrink-0"
          aria-describedby="low-data-help"
        />
        <span>
          <span className="block font-semibold">Low data mode</span>
          <span id="low-data-help" className="block text-sm text-gray-400">
            Sends a smaller camera frame every 3 seconds instead of every second. Change this before starting.
          </span>
        </span>
      </label>

      <div className="mb-4 relative bg-black rounded-2xl overflow-hidden aspect-[3/4] sm:aspect-video max-h-[60vh] border border-white/15">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          aria-label="Live camera preview"
          className="w-full h-full object-cover"
          style={{ transform: facing === 'user' ? 'scaleX(-1)' : 'none' }}
        />
        {!active && (
          <div className="absolute inset-0 flex items-center justify-center glass" aria-hidden="true">
            <Eye className="w-14 h-14 opacity-60" />
          </div>
        )}

        <div className="absolute top-3 left-3 glass-badge px-3 py-2 rounded-full text-sm font-bold flex items-center gap-2 border border-white/30" role="status" aria-live="polite">
          {status === 'live' ? (
            <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
          ) : active ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : null}
          <span>{STATUS_LABEL[status]}</span>
          {status === 'live' && <span className="text-gray-300 font-normal">{minutes}:{remainingSeconds}</span>}
        </div>

        {speaking && (
          <div className="absolute bottom-3 left-3 glass-badge px-3 py-2 rounded-full text-sm font-bold border border-white/30" role="status">
            Navya is speaking
          </div>
        )}

        <button
          type="button"
          onClick={flipCamera}
          className="absolute top-3 right-3 glass p-3 min-w-12 min-h-12 rounded-full border border-white/40"
          aria-label={`Switch to ${facing === 'user' ? 'back' : 'front'} camera`}
        >
          <SwitchCamera className="w-6 h-6" aria-hidden="true" />
        </button>
      </div>

      {!active ? (
        <button
          type="button"
          onClick={start}
          className="w-full bg-white text-black py-5 min-h-16 rounded-xl font-bold text-xl mb-4 flex items-center justify-center gap-3 focus:outline-none focus:ring-4 focus:ring-blue-400"
        >
          <Radio className="w-7 h-7" aria-hidden="true" />
          <span>Start {mission === 'grocery' ? 'Grocery Run' : 'Live Guidance'}</span>
        </button>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <button
              type="button"
              onClick={toggleMute}
              aria-pressed={muted}
              className={`min-h-14 rounded-xl font-semibold flex items-center justify-center gap-2 border ${muted ? 'border-yellow-400 glass-active' : 'border-white/30 glass-button'}`}
            >
              {muted ? <MicOff className="w-5 h-5" aria-hidden="true" /> : <Mic className="w-5 h-5" aria-hidden="true" />}
              <span>{muted ? 'Mic muted' : 'Mic on'}</span>
            </button>
            <button
              type="button"
              onClick={toggleWatch}
              aria-pressed={watch}
              disabled={status !== 'live'}
              className={`min-h-14 rounded-xl font-semibold flex items-center justify-center gap-2 border disabled:opacity-50 ${watch ? 'border-green-400 glass-active' : 'border-white/30 glass-button'}`}
            >
              <Footprints className="w-5 h-5" aria-hidden="true" />
              <span>{watch ? 'Watch mode on' : 'Watch mode'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-3" aria-label="Quick requests">
            {quickActions.map(({ icon: Icon, label, text }) => (
              <button
                type="button"
                key={label}
                onClick={() => ask(text)}
                disabled={status !== 'live'}
                className="min-h-16 p-3 rounded-xl text-sm font-semibold glass border border-white/25 flex items-center justify-center gap-2 disabled:opacity-50"
                aria-label={`${label}. Sends a fresh camera frame.`}
              >
                <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={stop}
            className="w-full glass-button py-4 min-h-14 rounded-xl font-bold mb-4 border-2 border-red-500 flex items-center justify-center gap-2"
          >
            <Square className="w-5 h-5" aria-hidden="true" />
            <span>End session</span>
          </button>
        </>
      )}

      <p className="mb-4 text-sm text-gray-300" aria-live="polite">
        About {megabytes} MB sent this session. {lowData ? 'Low data mode is on.' : 'Standard data mode is on.'}
      </p>

      {error && (
        <div className="mb-4 p-4 rounded-xl border-2 border-red-500 bg-red-500/10" role="alert">
          {error}
        </div>
      )}

      {watch && status === 'live' && (
        <p className="mb-3 text-sm text-gray-300">
          Watch mode is on. Navya stays quiet until a useful change or hazard appears.
        </p>
      )}

      {log.length > 0 && (
        <div className="glass p-4 rounded-xl border border-white/15 max-h-72 overflow-y-auto" aria-label="Conversation transcript">
          <div className="space-y-3">
            {log.map((line) => (
              <p key={line.id} className={`leading-relaxed ${line.who === 'user' ? 'text-gray-300' : 'text-white'}`}>
                <span className="font-bold">{line.who === 'user' ? 'You: ' : 'Navya: '}</span>
                {line.text}
              </p>
            ))}
            <div ref={logEndRef} />
          </div>
        </div>
      )}

      <p className="mt-4 text-sm text-gray-400">
        Navya is an aid. Keep using your cane or guide dog, and ask a person for help when needed. Navya cannot decide when a road is safe to cross.
      </p>
    </section>
  )
}
