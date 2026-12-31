import { useEffect, useRef, useState } from 'react'
import {
  Footprints,
  List,
  MapPin,
  Mic,
  MicOff,
  ShoppingBasket,
  Square,
  SwitchCamera,
  X,
} from 'lucide-react'
import { LiveAgent } from '../lib/liveAgent'
import { MicStream, PcmPlayer } from '../lib/audio'
import { openCamera, closeCamera, captureJpeg } from '../lib/camera'
import { alertUser } from '../lib/feedback'
import { loadLowData, saveLastSessionBytes } from '../lib/preferences'
import Switch from './Switch'

const QUICK_ACTIONS = {
  grocery: [
    { label: "What's this?", text: 'Identify the exact product I am pointing at.' },
    { label: 'Read price', text: 'Read the exact shelf price and every offer condition.' },
    { label: 'Read date', text: 'Read the expiry, use-by, or best-before date.' },
  ],
  place: [
    { label: 'What signs do you see?', text: 'Read the useful signs and level numbers around me.' },
    { label: 'Where now?', text: 'Use visible landmarks to tell me the next step.' },
    { label: 'Am I there?', text: 'Read the visible sign and confirm whether this is my destination.' },
  ],
}

const STATUS_LABELS = {
  connecting: 'Connecting',
  reconnecting: 'Reconnecting',
  live: 'Live',
  error: 'Connection lost',
}

function base64ByteLength(value) {
  if (!value) return 0
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((value.length * 3) / 4) - padding)
}

export default function LiveGuide({
  mission,
  context,
  startLabel,
  onNeedAccess,
  onToolCall,
  onSessionChange,
  shoppingItems = [],
}) {
  const titleRef = useRef(null)
  const videoRef = useRef(null)
  const agentRef = useRef(null)
  const micRef = useRef(null)
  const playerRef = useRef(null)
  const frameTimer = useRef(null)
  const dataTimer = useRef(null)
  const turnRef = useRef({ user: null, agent: null })
  const latestRef = useRef('')
  const bytesRef = useRef(0)
  const lineCounter = useRef(0)
  const immediateFrameBlocked = useRef(false)

  const [sessionOpen, setSessionOpen] = useState(false)
  const [status, setStatus] = useState('connecting')
  const [announcement, setAnnouncement] = useState('Ready')
  const [hazard, setHazard] = useState('')
  const [error, setError] = useState('')
  const [facing, setFacing] = useState('environment')
  const [muted, setMuted] = useState(false)
  const [watch, setWatch] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [latestSentence, setLatestSentence] = useState('I’m ready when you are.')
  const [log, setLog] = useState([])
  const [showList, setShowList] = useState(false)
  const [cameraExpanded, setCameraExpanded] = useState(false)

  const lowData = loadLowData()
  const active = status === 'live' || status === 'connecting' || status === 'reconnecting'
  const missionName = mission === 'grocery' ? 'Grocery Run' : 'Find a Place'
  const MissionIcon = mission === 'grocery' ? ShoppingBasket : MapPin

  useEffect(() => {
    if (sessionOpen) titleRef.current?.focus({ preventScroll: true })
  }, [sessionOpen])

  const appendLine = (who, chunk) => {
    const currentId = turnRef.current[who]
    if (currentId) {
      setLog((previous) =>
        previous.map((line) => (line.id === currentId ? { ...line, text: line.text + chunk } : line)),
      )
    } else {
      lineCounter.current += 1
      const id = `${who}-${lineCounter.current}`
      turnRef.current[who] = id
      turnRef.current[who === 'user' ? 'agent' : 'user'] = null
      setLog((previous) => [...previous.slice(-59), { id, who, text: chunk.trimStart() }])
    }

    if (who === 'agent') {
      latestRef.current = currentId ? latestRef.current + chunk : chunk.trimStart()
      setLatestSentence(latestRef.current.slice(-240))
    }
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
    const frame = captureJpeg(videoRef.current, lowData ? 512 : 768, lowData ? 0.62 : 0.7)
    if (!frame) return
    agentRef.current.sendVideoFrame(frame)
    addSentBytes(base64ByteLength(frame))
  }

  const releaseConnection = () => {
    clearInterval(frameTimer.current)
    clearInterval(dataTimer.current)
    const agent = agentRef.current
    agentRef.current = null
    micRef.current?.stop()
    playerRef.current?.close()
    closeCamera(videoRef.current)
    micRef.current = playerRef.current = null
    try {
      agent?.close()
    } catch {
      /* already closed */
    }
    saveLastSessionBytes(bytesRef.current)
    setSpeaking(false)
  }

  const startFrames = () => {
    clearInterval(frameTimer.current)
    frameTimer.current = setInterval(() => sendFrame(false), lowData ? 3000 : 1000)
    clearInterval(dataTimer.current)
    dataTimer.current = setInterval(() => saveLastSessionBytes(bytesRef.current), 2000)
  }

  const start = async () => {
    setSessionOpen(true)
    onSessionChange?.(true)
    setStatus('connecting')
    setError('')
    setHazard('')
    setAnnouncement('Connecting to Navya')
    setLatestSentence('Connecting…')
    setLog([])
    latestRef.current = ''
    turnRef.current = { user: null, agent: null }
    bytesRef.current = 0

    try {
      playerRef.current = new PcmPlayer(24000)
      playerRef.current.onSpeakingChange = setSpeaking
      await playerRef.current.resume()
      await openCamera(videoRef.current, facing)

      agentRef.current = new LiveAgent('guide', {
        onStatus: (nextStatus, detail) => {
          if (nextStatus === 'idle' && sessionOpen) return
          setStatus(nextStatus)
          setAnnouncement(detail || STATUS_LABELS[nextStatus] || nextStatus)
          if (detail) setError(detail)
        },
        onError: (message) => {
          setError(message)
          setAnnouncement(`Navya says: ${message}`)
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
          latestRef.current = ''
        },
        onToolCall: async (call) => {
          if (call.name === 'alert_user') {
            const message = call.args?.message || 'Please stop and check your surroundings.'
            alertUser(call.args?.level || 'caution')
            setHazard(message)
            return 'Alert shown to the user.'
          }
          if (onToolCall) {
            const result = await onToolCall(call)
            setAnnouncement(typeof result === 'string' ? result : 'List updated')
            return result
          }
          return 'That tool is unavailable.'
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
          ? 'Start my grocery run. Help with the first unchecked item.'
          : 'Start guiding me. Verify the brief using visible signs.'
      agentRef.current.sendText(opening)
      addSentBytes(new TextEncoder().encode(opening).byteLength)
    } catch (err) {
      console.error(err)
      if (err?.status === 401) onNeedAccess?.()
      const message = err?.message || 'Navya could not start. Try again.'
      releaseConnection()
      setError(message)
      setStatus('error')
      setLatestSentence('Navya could not connect.')
      setAnnouncement(message)
    }
  }

  const endSession = () => {
    releaseConnection()
    setSessionOpen(false)
    setShowList(false)
    setCameraExpanded(false)
    onSessionChange?.(false)
  }

  useEffect(
    () => () => {
      clearInterval(frameTimer.current)
      clearInterval(dataTimer.current)
      micRef.current?.stop()
      playerRef.current?.close()
      closeCamera(videoRef.current)
      try {
        agentRef.current?.close()
      } catch {
        /* already closed */
      }
      saveLastSessionBytes(bytesRef.current)
    },
    [],
  )

  const flipCamera = async () => {
    const next = facing === 'user' ? 'environment' : 'user'
    setFacing(next)
    closeCamera(videoRef.current)
    await openCamera(videoRef.current, next).catch((err) => setError(err.message))
    sendFrame(true)
  }

  const toggleMute = () => {
    const next = !muted
    setMuted(next)
    micRef.current?.setMuted(next)
    setAnnouncement(next ? 'Microphone muted' : 'Microphone on')
  }

  const toggleWatch = async (next) => {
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

  const ask = (text) => {
    playerRef.current?.interrupt()
    appendLine('user', text)
    turnRef.current.user = null
    agentRef.current?.sendText(text)
    addSentBytes(new TextEncoder().encode(text).byteLength)
    sendFrame(true)
  }

  if (!sessionOpen) {
    return (
      <div className="sticky-action">
        <button type="button" onClick={start} className="primary-button w-full">
          {startLabel}
        </button>
      </div>
    )
  }

  return (
    <section className="screen-wide live-session-layout" aria-labelledby="live-title">
      <div className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</div>
      <div className="sr-only" aria-live="assertive" aria-atomic="true">{hazard}</div>

      <header className="live-session-header pr-24">
        <MissionIcon className="w-7 h-7 mb-2" style={{ color: 'var(--accent)' }} aria-hidden="true" />
        <h1 id="live-title" ref={titleRef} tabIndex="-1" className="text-3xl mb-3">{missionName}</h1>
        <div className="status-pill" role="status" aria-live="polite">
          <span className="status-dot" aria-hidden="true" />
          {STATUS_LABELS[status] || 'Connecting'}
        </div>
      </header>

      <div className={`live-camera ${cameraExpanded ? 'expanded' : ''}`}>
        <button
          type="button"
          onClick={() => setCameraExpanded((value) => !value)}
          className="live-camera-preview"
          aria-label={cameraExpanded ? 'Close large camera view' : 'Enlarge camera view'}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            aria-hidden="true"
            style={{ transform: facing === 'user' ? 'scaleX(-1)' : 'none' }}
          />
        </button>
        <button
          type="button"
          onClick={flipCamera}
          className="icon-button absolute -bottom-16 right-0"
          aria-label={`Switch to ${facing === 'user' ? 'back' : 'front'} camera`}
        >
          <SwitchCamera className="w-6 h-6" aria-hidden="true" />
        </button>
      </div>

      <div className="live-session-scroll">
        <div className="flex flex-col items-center justify-center text-center py-8 px-2">
          <div className={`voice-orb ${speaking ? 'speaking' : ''}`} aria-hidden="true" />
          <p className="mt-7 mb-2 font-bold text-xl">{speaking ? 'Navya is speaking' : active ? 'Listening' : 'Paused'}</p>
          <p className="text-2xl font-bold leading-snug max-w-xl mb-0" aria-live="polite">{latestSentence}</p>
        </div>

        {error && (
          <div className="notice-banner error-banner !w-full !mx-0" role="alert" aria-live="assertive">
            {error}
            <button type="button" onClick={start} className="secondary-button w-full mt-4">Try again</button>
          </div>
        )}

        <div className="flex flex-wrap justify-center gap-3 mb-4" aria-label="Quick actions">
          {QUICK_ACTIONS[mission].map((action) => (
            <button
              type="button"
              key={action.label}
              onClick={() => ask(action.text)}
              disabled={status !== 'live'}
              className="chip"
            >
              {action.label}
            </button>
          ))}
          {mission === 'grocery' && (
            <button type="button" onClick={() => setShowList(true)} className="chip flex items-center gap-2">
              <List className="w-5 h-5" aria-hidden="true" /> List
            </button>
          )}
        </div>

        {log.length > 0 && (
          <details className="surface px-4 mb-4">
            <summary>Conversation</summary>
            <div className="max-h-64 overflow-y-auto pb-4 space-y-3">
              {log.map((line) => (
                <p key={line.id} className="mb-0">
                  <strong>{line.who === 'user' ? 'You: ' : 'Navya: '}</strong>{line.text}
                </p>
              ))}
            </div>
          </details>
        )}
      </div>

      <footer className="live-controls">
        <div className="flex min-h-14 items-center justify-between gap-3 mb-3">
          <span className="flex items-center gap-2 font-bold">
            <Footprints className="w-5 h-5" aria-hidden="true" /> Watch mode
          </span>
          <Switch
            checked={watch}
            onChange={toggleWatch}
            label="Watch mode"
            disabled={status !== 'live'}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={toggleMute} className="secondary-button" aria-pressed={muted}>
            {muted ? <MicOff className="w-6 h-6" aria-hidden="true" /> : <Mic className="w-6 h-6" aria-hidden="true" />}
            {muted ? 'Unmute' : 'Mute'}
          </button>
          <button type="button" onClick={endSession} className="danger-button">
            <Square className="w-6 h-6" aria-hidden="true" /> End
          </button>
        </div>
      </footer>

      {showList && (
        <div className="sheet-backdrop" role="presentation" onMouseDown={() => setShowList(false)}>
          <section
            className="bottom-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="live-list-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 id="live-list-title" className="text-2xl mb-0">Shopping list</h2>
              <button type="button" onClick={() => setShowList(false)} className="icon-button" aria-label="Close shopping list">
                <X className="w-6 h-6" aria-hidden="true" />
              </button>
            </div>
            {shoppingItems.length ? (
              <ul className="space-y-3">
                {shoppingItems.map((item) => (
                  <li key={item.id} className="surface p-4 text-lg">
                    {item.name} <span className="muted">{item.done ? 'Found' : 'Still needed'}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Your list is empty.</p>
            )}
          </section>
        </div>
      )}
    </section>
  )
}
