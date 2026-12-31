import { useEffect, useRef, useState } from 'react'
import {
  Camera,
  CameraOff,
  SwitchCamera,
  Scan,
  BookOpen,
  Zap,
  StopCircle,
  Mic,
  Send,
  Trash2,
  Volume2,
} from 'lucide-react'
import { analyzeImage } from '../lib/api'
import { openCamera, closeCamera, captureJpeg } from '../lib/camera'
import { speak, stopSpeaking } from '../lib/feedback'

const TASKS = [
  { id: 'scene', icon: Scan, label: 'Describe what I see', busy: 'Looking', userText: 'Describe the scene' },
  { id: 'text', icon: BookOpen, label: 'Read visible text', busy: 'Reading', userText: 'Read the text' },
]

const HISTORY_KEY = 'navya_quick_look_history'

function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []
  } catch {
    return []
  }
}

export default function SnapshotAssist({ onNeedAccess }) {
  const videoRef = useRef(null)
  const lastImage = useRef(null)
  const [cameraOn, setCameraOn] = useState(false)
  const [facing, setFacing] = useState('environment')
  const [loading, setLoading] = useState(null)
  const [answer, setAnswer] = useState('')
  const [question, setQuestion] = useState('')
  const [listening, setListening] = useState(false)
  const [history, setHistory] = useState(loadHistory)
  const [announcement, setAnnouncement] = useState('Quick Look ready')

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(-40)))
    } catch {
      /* storage unavailable */
    }
  }, [history])

  useEffect(
    () => () => {
      closeCamera(videoRef.current)
      stopSpeaking()
    },
    [],
  )

  const startCamera = async (mode = facing) => {
    setAnnouncement('Opening camera')
    try {
      await openCamera(videoRef.current, mode)
      setCameraOn(true)
      setAnnouncement('Camera ready. Choose Describe what I see or Read visible text.')
    } catch (err) {
      const message = `Camera error: ${err.message}`
      setAnswer(message)
      setAnnouncement(message)
      speak('I could not open the camera.')
    }
  }

  const stopCamera = () => {
    closeCamera(videoRef.current)
    setCameraOn(false)
    stopSpeaking()
    setAnnouncement('Camera off')
  }

  const flip = async () => {
    const next = facing === 'user' ? 'environment' : 'user'
    setFacing(next)
    closeCamera(videoRef.current)
    await startCamera(next)
  }

  const run = async (taskId, followUpQuestion) => {
    if (loading) return
    const task = TASKS.find((entry) => entry.id === taskId)
    const image = taskId === 'followup' ? lastImage.current : captureJpeg(videoRef.current, 1280, 0.8)
    if (!image) {
      setAnnouncement('No picture yet. Point the camera and try again.')
      speak('No picture yet. Point the camera and try again.')
      return
    }
    if (taskId !== 'followup') lastImage.current = image

    stopSpeaking()
    const busyMessage = task?.busy || 'Thinking'
    setLoading(busyMessage)
    setAnnouncement(`${busyMessage}. Please wait.`)
    speak(busyMessage, { rate: 1.1 })
    try {
      const text = await analyzeImage(taskId, image, { question: followUpQuestion, history })
      setAnswer(text)
      setHistory((previous) => [
        ...previous,
        { role: 'user', content: followUpQuestion || task.userText, timestamp: Date.now() },
        { role: 'assistant', content: text, timestamp: Date.now() },
      ])
      setAnnouncement('Answer ready')
      speak(text, { rate: 0.95 })
    } catch (err) {
      if (err.status === 401) onNeedAccess?.()
      setAnswer(err.message)
      setAnnouncement(`Error: ${err.message}`)
      speak(err.message)
    } finally {
      setLoading(null)
    }
  }

  const askFollowUp = (value = question) => {
    if (!value.trim()) return
    setQuestion('')
    run('followup', value.trim())
  }

  const listenOnce = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      const message = 'Voice questions are not supported in this browser. Type your question instead.'
      setAnnouncement(message)
      speak(message)
      return
    }
    stopSpeaking()
    const recognition = new SpeechRecognition()
    recognition.lang = 'en-ZA'
    recognition.interimResults = false
    recognition.onresult = (event) => {
      const value = event.results[0][0].transcript
      setQuestion(value)
      askFollowUp(value)
    }
    recognition.onend = () => setListening(false)
    recognition.onerror = () => {
      setListening(false)
      setAnnouncement('I could not hear the question. Please try again or type it.')
    }
    setListening(true)
    setAnnouncement('Listening for your question')
    recognition.start()
  }

  return (
    <div>
      <div className="flex items-center gap-3 mb-2">
        <Camera className="w-7 h-7" aria-hidden="true" />
        <h1 className="text-3xl font-bold">Quick Look</h1>
      </div>
      <p className="text-gray-300 mb-5">Take one picture for a description or to read visible text.</p>
      <div className="sr-only" aria-live="assertive" aria-atomic="true">{announcement}</div>

      <div className="mb-4 relative bg-black rounded-2xl overflow-hidden aspect-[3/4] sm:aspect-video max-h-[55vh] border border-white/15">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          aria-label="Quick Look camera preview"
          className="w-full h-full object-cover"
          style={{ transform: facing === 'user' ? 'scaleX(-1)' : 'none' }}
        />
        {!cameraOn && (
          <div className="absolute inset-0 flex items-center justify-center glass" aria-hidden="true">
            <CameraOff className="w-14 h-14 opacity-60" />
          </div>
        )}
        {cameraOn && (
          <button
            type="button"
            onClick={flip}
            className="absolute top-3 right-3 glass min-w-12 min-h-12 p-3 rounded-full border border-white/40"
            aria-label={`Switch to ${facing === 'user' ? 'back' : 'front'} camera`}
          >
            <SwitchCamera className="w-6 h-6" aria-hidden="true" />
          </button>
        )}
      </div>

      {!cameraOn ? (
        <button
          type="button"
          onClick={() => startCamera()}
          className="w-full bg-white text-black py-5 min-h-16 rounded-xl font-bold text-xl mb-4 flex items-center justify-center gap-3 focus:outline-none focus:ring-4 focus:ring-blue-400"
        >
          <Camera className="w-6 h-6" aria-hidden="true" />
          Start camera
        </button>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
            {TASKS.map(({ id, icon: Icon, label }, index) => (
              <button
                type="button"
                key={id}
                onClick={() => run(id)}
                disabled={Boolean(loading)}
                className={`min-h-16 p-4 rounded-xl font-bold flex items-center justify-center gap-3 disabled:opacity-50 ${
                  index === 0 ? 'bg-white text-black' : 'glass-button border border-white/30 text-white'
                }`}
              >
                <Icon className="w-6 h-6" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {loading && (
            <div className="mb-3 flex items-center justify-center gap-2 min-h-12 text-gray-200" role="status" aria-live="polite">
              <Zap className="w-5 h-5 animate-pulse" aria-hidden="true" /> {loading}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 mb-4">
            <button
              type="button"
              onClick={stopSpeaking}
              className="min-h-14 rounded-xl font-semibold glass border border-white/25 flex items-center justify-center gap-2"
            >
              <StopCircle className="w-5 h-5" aria-hidden="true" /> Stop speech
            </button>
            <button
              type="button"
              onClick={stopCamera}
              className="min-h-14 rounded-xl font-semibold glass border border-red-500/50 flex items-center justify-center gap-2"
            >
              <CameraOff className="w-5 h-5" aria-hidden="true" /> Camera off
            </button>
          </div>
        </>
      )}

      {answer && (
        <section className="glass p-5 rounded-xl border border-white/20 mb-4" aria-labelledby="quick-look-answer" aria-live="polite">
          <div className="flex items-center justify-between gap-3 mb-2">
            <h2 id="quick-look-answer" className="font-bold text-xl">Navya says</h2>
            <button
              type="button"
              onClick={() => speak(answer, { rate: 0.95 })}
              className="min-w-12 min-h-12 flex items-center justify-center rounded-lg border border-white/25"
              aria-label="Read the answer again"
            >
              <Volume2 className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
          <p className="leading-relaxed whitespace-pre-wrap text-gray-100">{answer}</p>
        </section>
      )}

      {lastImage.current && (
        <section className="glass p-4 rounded-xl border border-white/20 mb-4" aria-labelledby="follow-up-title">
          <h2 id="follow-up-title" className="font-bold mb-2">Ask about the last picture</h2>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={listenOnce}
              disabled={Boolean(loading)}
              className={`min-w-14 min-h-14 rounded-xl border ${listening ? 'border-red-400 animate-pulse' : 'border-white/30'} glass-button disabled:opacity-50`}
              aria-label={listening ? 'Listening for your question' : 'Ask by voice'}
            >
              <Mic className="w-6 h-6 mx-auto" aria-hidden="true" />
            </button>
            <label htmlFor="photo-question" className="sr-only">Question about the last picture</label>
            <input
              id="photo-question"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && askFollowUp()}
              placeholder="What colour is the shirt?"
              className="flex-1 min-w-0 px-4 py-3 glass rounded-xl border border-white/20 focus:ring-4 focus:ring-blue-400 outline-none"
              disabled={Boolean(loading)}
            />
            <button
              type="button"
              onClick={() => askFollowUp()}
              disabled={Boolean(loading) || !question.trim()}
              className="min-w-14 min-h-14 glass-button rounded-xl border border-white/30 disabled:opacity-50"
              aria-label="Send question"
            >
              <Send className="w-6 h-6 mx-auto" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {history.length > 0 && (
        <button
          type="button"
          onClick={() => setHistory([])}
          className="w-full min-h-12 glass rounded-xl border border-white/15 flex items-center justify-center gap-2 text-gray-300"
        >
          <Trash2 className="w-5 h-5" aria-hidden="true" /> Clear Quick Look history
        </button>
      )}
    </div>
  )
}
