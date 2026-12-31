import { useEffect, useRef, useState } from 'react'
import {
  Camera, CameraOff, SwitchCamera, Scan, BookOpen, Navigation, Zap, StopCircle, Mic, Send, Trash2, Volume2,
} from 'lucide-react'
import { analyzeImage } from '../lib/api'
import { openCamera, closeCamera, captureJpeg } from '../lib/camera'
import { speak, stopSpeaking, alertUser } from '../lib/feedback'

const TASKS = [
  { id: 'scene', icon: Scan, label: 'Describe', busy: 'Looking…', userText: 'Describe the scene' },
  { id: 'text', icon: BookOpen, label: 'Read text', busy: 'Reading…', userText: 'Read the text' },
  { id: 'navigation', icon: Navigation, label: 'Path clear?', busy: 'Checking…', userText: 'Is the path clear?' },
]

const HISTORY_KEY = 'navya_conversation'
const loadHistory = () => {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []
  } catch {
    return []
  }
}

// One-tap photo analysis. Cheaper than Live Guide and works on any browser.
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

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(-40)))
    } catch {
      /* storage full or blocked */
    }
  }, [history])

  useEffect(() => () => {
    closeCamera(videoRef.current)
    stopSpeaking()
  }, [])

  const startCamera = async (mode = facing) => {
    try {
      await openCamera(videoRef.current, mode)
      setCameraOn(true)
    } catch (e) {
      setAnswer(`Camera error: ${e.message}`)
      speak('I could not open the camera.')
    }
  }

  const stopCamera = () => {
    closeCamera(videoRef.current)
    setCameraOn(false)
    stopSpeaking()
  }

  const flip = async () => {
    const next = facing === 'user' ? 'environment' : 'user'
    setFacing(next)
    closeCamera(videoRef.current)
    await startCamera(next)
  }

  const run = async (taskId, q) => {
    if (loading) return
    const task = TASKS.find((t) => t.id === taskId)
    const image = taskId === 'followup' ? lastImage.current : captureJpeg(videoRef.current, 1280, 0.8)
    if (!image) {
      speak('No picture yet. Point the camera and try again.')
      return
    }
    if (taskId !== 'followup') lastImage.current = image

    stopSpeaking()
    setLoading(task?.busy || 'Thinking…')
    speak(task?.busy || 'Thinking', { rate: 1.1 })
    try {
      const text = await analyzeImage(taskId, image, { question: q, history })
      setAnswer(text)
      setHistory((h) => [
        ...h,
        { role: 'user', content: q || task.userText, timestamp: Date.now() },
        { role: 'assistant', content: text, timestamp: Date.now() },
      ])
      if (taskId === 'navigation') {
        if (/^stop/i.test(text)) alertUser('urgent')
        else if (/^caution/i.test(text)) alertUser('caution')
      }
      speak(text, { rate: 0.95 })
    } catch (err) {
      if (err.status === 401) onNeedAccess?.()
      setAnswer(err.message)
      speak(err.message)
    } finally {
      setLoading(null)
    }
  }

  const askFollowUp = (q = question) => {
    if (!q.trim()) return
    setQuestion('')
    run('followup', q.trim())
  }

  const listenOnce = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) {
      speak('Voice questions are not supported in this browser. Type your question instead, or use Live Guide.')
      return
    }
    stopSpeaking()
    const rec = new SR()
    rec.lang = navigator.language || 'en-US'
    rec.interimResults = false
    rec.onresult = (e) => {
      const q = e.results[0][0].transcript
      setQuestion(q)
      askFollowUp(q)
    }
    rec.onend = () => setListening(false)
    rec.onerror = () => setListening(false)
    setListening(true)
    rec.start()
  }

  return (
    <div>
      <div className="mb-4 relative bg-black rounded-2xl overflow-hidden aspect-[3/4] sm:aspect-video max-h-[55vh] border border-white/10">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="w-full h-full object-cover"
          style={{ transform: facing === 'user' ? 'scaleX(-1)' : 'none' }}
        />
        {!cameraOn && (
          <div className="absolute inset-0 flex items-center justify-center glass">
            <div className="text-center">
              <CameraOff className="w-12 h-12 mx-auto mb-2 opacity-50" />
              <p className="text-gray-400">Camera off</p>
            </div>
          </div>
        )}
        {cameraOn && (
          <button
            onClick={flip}
            className="absolute top-3 right-3 glass p-3 rounded-full border border-white/30"
            aria-label={`Switch to ${facing === 'user' ? 'back' : 'front'} camera`}
          >
            <SwitchCamera className="w-5 h-5" />
          </button>
        )}
      </div>

      {!cameraOn ? (
        <button
          onClick={() => startCamera()}
          className="w-full glass-button py-5 rounded-xl font-semibold text-lg mb-4 border border-white/20 hover:border-white/40 flex items-center justify-center gap-2"
        >
          <Camera className="w-5 h-5" />
          <span>Start camera</span>
        </button>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3 mb-3">
            {TASKS.map(({ id, icon: Icon, label }) => (
              <button
                key={id}
                onClick={() => run(id)}
                disabled={!!loading}
                className="py-5 rounded-xl font-semibold text-sm glass-button border border-white/20 hover:border-white/40 flex flex-col items-center gap-1 disabled:opacity-50"
              >
                <Icon className="w-6 h-6" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {loading && (
            <div className="mb-3 flex items-center justify-center gap-2 text-sm text-gray-300" role="status">
              <Zap className="w-4 h-4 animate-pulse" /> {loading}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 mb-4">
            <button
              onClick={stopSpeaking}
              className="py-3 rounded-xl font-semibold text-sm glass border border-white/15 flex items-center justify-center gap-2"
            >
              <StopCircle className="w-4 h-4" /> Stop talking
            </button>
            <button
              onClick={stopCamera}
              className="py-3 rounded-xl font-semibold text-sm glass border border-red-500/30 flex items-center justify-center gap-2"
            >
              <CameraOff className="w-4 h-4" /> Camera off
            </button>
          </div>
        </>
      )}

      {answer && (
        <div className="glass p-4 rounded-xl border border-white/10 mb-4" aria-live="polite">
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-bold text-sm">Navya</h3>
            <button onClick={() => speak(answer, { rate: 0.95 })} className="text-xs flex items-center gap-1 text-gray-300" aria-label="Read answer again">
              <Volume2 className="w-4 h-4" /> Repeat
            </button>
          </div>
          <p className="text-sm leading-relaxed whitespace-pre-wrap text-gray-200">{answer}</p>
        </div>
      )}

      {lastImage.current && (
        <div className="glass p-4 rounded-xl border border-white/15 mb-4">
          <p className="text-xs text-gray-400 mb-2">Ask about the last picture</p>
          <div className="flex gap-2">
            <button
              onClick={listenOnce}
              disabled={!!loading}
              className={`px-3 rounded-lg border ${listening ? 'border-red-500/60 animate-pulse' : 'border-white/20'} glass-button disabled:opacity-50`}
              aria-label="Ask by voice"
            >
              <Mic className="w-5 h-5" />
            </button>
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && askFollowUp()}
              placeholder="e.g. What colour is the shirt?"
              className="flex-1 min-w-0 px-3 py-2 glass rounded-lg text-sm border border-white/10 focus:border-white/30 outline-none"
              disabled={!!loading}
              aria-label="Question about the last picture"
            />
            <button
              onClick={() => askFollowUp()}
              disabled={!!loading || !question.trim()}
              className="glass-button px-3 rounded-lg border border-white/20 disabled:opacity-50"
              aria-label="Send question"
            >
              <Send className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {history.length > 0 && (
        <button
          onClick={() => setHistory([])}
          className="w-full glass py-2 rounded-xl text-sm border border-white/10 flex items-center justify-center gap-2 text-gray-400"
        >
          <Trash2 className="w-4 h-4" /> Clear memory ({history.length / 2 | 0} questions)
        </button>
      )}
    </div>
  )
}
