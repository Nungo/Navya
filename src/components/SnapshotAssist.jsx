import { useEffect, useRef, useState } from 'react'
import { BookOpen, Camera, Loader2, Mic, Scan, Send, SwitchCamera, Volume2, X } from 'lucide-react'
import { analyzeImage } from '../lib/api'
import { openCamera, closeCamera, captureJpeg } from '../lib/camera'
import { speak, stopSpeaking } from '../lib/feedback'
import { loadSpeechRate } from '../lib/preferences'

const HISTORY_KEY = 'navya_quick_look_history'

function loadHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY))
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}

export default function SnapshotAssist({ onNeedAccess }) {
  const videoRef = useRef(null)
  const answerTitleRef = useRef(null)
  const lastImage = useRef(null)
  const [cameraOn, setCameraOn] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [facing, setFacing] = useState('environment')
  const [loading, setLoading] = useState('')
  const [answer, setAnswer] = useState('')
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const [listening, setListening] = useState(false)
  const [history, setHistory] = useState(loadHistory)
  const [announcement, setAnnouncement] = useState('Opening camera')

  useEffect(() => {
    const video = videoRef.current
    let cancelled = false
    openCamera(video, 'environment')
      .then(() => {
        if (cancelled) closeCamera(video)
        else {
          setCameraOn(true)
          setAnnouncement('Camera ready')
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCameraError('Navya can’t open the camera. Try again.')
          setAnnouncement('Navya can’t open the camera. Try again.')
        }
      })
    return () => {
      cancelled = true
      closeCamera(video)
      stopSpeaking()
    }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(-40)))
    } catch {
      /* storage unavailable */
    }
  }, [history])

  useEffect(() => {
    if (answer) answerTitleRef.current?.focus({ preventScroll: true })
  }, [answer])

  const retryCamera = async () => {
    setCameraError('')
    setAnnouncement('Opening camera')
    try {
      await openCamera(videoRef.current, facing)
      setCameraOn(true)
      setAnnouncement('Camera ready')
    } catch {
      setCameraError('Navya can’t open the camera. Try again.')
      setAnnouncement('Navya can’t open the camera. Try again.')
    }
  }

  const flip = async () => {
    const next = facing === 'user' ? 'environment' : 'user'
    setFacing(next)
    closeCamera(videoRef.current)
    try {
      await openCamera(videoRef.current, next)
      setCameraOn(true)
      setAnnouncement(`${next === 'user' ? 'Front' : 'Back'} camera ready`)
    } catch {
      setCameraError('Navya can’t switch the camera. Try again.')
    }
  }

  const run = async (task, followUpQuestion = '') => {
    if (loading) return
    const image = task === 'followup' ? lastImage.current : captureJpeg(videoRef.current, 1280, 0.8)
    if (!image) {
      setAnnouncement('Hold the camera steady and try again.')
      return
    }
    if (task !== 'followup') lastImage.current = image

    stopSpeaking()
    setLoading(task === 'text' ? 'Reading…' : task === 'scene' ? 'Looking…' : 'Thinking…')
    setAnnouncement('Navya is looking at the picture')
    try {
      const text = await analyzeImage(task, image, { question: followUpQuestion, history })
      setAnswer(text)
      setAsking(false)
      setHistory((previous) => [
        ...previous,
        { role: 'user', content: followUpQuestion || (task === 'text' ? 'Read the text' : 'Describe the picture') },
        { role: 'assistant', content: text },
      ])
      setAnnouncement('Answer ready')
      speak(text, { rate: loadSpeechRate() })
    } catch (err) {
      if (err.status === 401) onNeedAccess?.()
      const message = err.message || 'Navya couldn’t read that picture. Try again.'
      setCameraError(message)
      setAnnouncement(message)
    } finally {
      setLoading('')
    }
  }

  const askQuestion = (value = question) => {
    const clean = value.trim()
    if (!clean) return
    setQuestion('')
    run('followup', clean)
  }

  const askByVoice = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setAnnouncement('Voice questions are unavailable. Type your question.')
      return
    }
    stopSpeaking()
    const recognition = new SpeechRecognition()
    recognition.lang = 'en-ZA'
    recognition.interimResults = false
    recognition.onresult = (event) => askQuestion(event.results[0][0].transcript)
    recognition.onerror = () => setAnnouncement('I missed that question. Try again.')
    recognition.onend = () => setListening(false)
    setListening(true)
    setAnnouncement('Listening for your question')
    recognition.start()
  }

  const closeAnswer = () => {
    stopSpeaking()
    setAnswer('')
    setAsking(false)
    setAnnouncement('Answer closed')
  }

  return (
    <section className="screen-wide" aria-labelledby="quick-title">
      <div className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</div>
      <div className="flex items-center gap-3 mb-5">
        <Camera className="mission-icon !w-10 !h-10" aria-hidden="true" />
        <h1 id="quick-title" data-screen-title tabIndex="-1" className="mb-0">Quick Look</h1>
      </div>

      {cameraError && (
        <div className="notice-banner error-banner !w-full !mx-0" role="alert" aria-live="assertive">
          {cameraError}
          {!cameraOn && <button type="button" onClick={retryCamera} className="secondary-button w-full mt-4">Try camera again</button>}
        </div>
      )}

      <div className="camera-stage">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          aria-label="Quick Look camera"
          style={{ transform: facing === 'user' ? 'scaleX(-1)' : 'none' }}
        />
        <button
          type="button"
          onClick={flip}
          disabled={!cameraOn}
          className="icon-button absolute top-4 right-4"
          aria-label={`Switch to ${facing === 'user' ? 'back' : 'front'} camera`}
        >
          <SwitchCamera className="w-6 h-6" aria-hidden="true" />
        </button>
        {loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0B1324]/80 text-[#F1EEE8]" role="status">
            <Loader2 className="w-10 h-10 animate-spin" style={{ color: 'var(--muted)' }} aria-hidden="true" />
            <span className="text-xl font-bold">{loading}</span>
          </div>
        )}
      </div>

      <div className="sticky-action grid grid-cols-2 gap-3">
        <button type="button" onClick={() => run('scene')} disabled={!cameraOn || Boolean(loading)} className="primary-button">
          <Scan className="w-6 h-6" aria-hidden="true" /> Describe
        </button>
        <button type="button" onClick={() => run('text')} disabled={!cameraOn || Boolean(loading)} className="secondary-button">
          <BookOpen className="w-6 h-6" aria-hidden="true" /> Read text
        </button>
      </div>

      {answer && (
        <div className="sheet-backdrop" role="presentation">
          <section className="bottom-sheet" role="dialog" aria-modal="true" aria-labelledby="answer-title">
            <div className="flex items-start justify-between gap-4 mb-4">
              <h2 id="answer-title" ref={answerTitleRef} tabIndex="-1" className="text-2xl mb-0">Navya says</h2>
              <button type="button" onClick={closeAnswer} className="secondary-button !min-h-14 px-4" aria-label="Close answer">
                <X className="w-5 h-5" aria-hidden="true" /> Close
              </button>
            </div>
            <p className="text-xl leading-relaxed mb-6">{answer}</p>

            <div className="grid gap-3 sm:grid-cols-2 mb-4">
              <button type="button" onClick={() => speak(answer, { rate: loadSpeechRate() })} className="secondary-button">
                <Volume2 className="w-6 h-6" aria-hidden="true" /> Hear again
              </button>
              <button type="button" onClick={() => setAsking((value) => !value)} className="secondary-button">
                <Mic className="w-6 h-6" aria-hidden="true" /> Ask a question
              </button>
            </div>

            {asking && (
              <div className="surface p-4">
                <button type="button" onClick={askByVoice} disabled={listening} className="primary-button w-full mb-3">
                  <Mic className="w-6 h-6" aria-hidden="true" /> {listening ? 'Listening…' : 'Ask by voice'}
                </button>
                <label htmlFor="quick-question" className="sr-only">Question about the picture</label>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    id="quick-question"
                    value={question}
                    onChange={(event) => setQuestion(event.target.value)}
                    onKeyDown={(event) => event.key === 'Enter' && askQuestion()}
                    placeholder="Type your question"
                    className="field min-w-0 flex-1"
                  />
                  <button type="button" onClick={() => askQuestion()} disabled={!question.trim()} className="secondary-button" aria-label="Send question">
                    <Send className="w-6 h-6" aria-hidden="true" /> Send
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  )
}
