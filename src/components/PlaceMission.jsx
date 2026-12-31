import { useEffect, useRef, useState } from 'react'
import { Loader2, MapPin, Mic, RotateCcw, Volume2 } from 'lucide-react'
import { getPlaceBrief } from '../lib/api'
import { speak, stopSpeaking } from '../lib/feedback'
import LiveGuide from './LiveGuide'

export default function PlaceMission({ onNeedAccess, onImmersiveChange }) {
  const titleRef = useRef(null)
  const [venue, setVenue] = useState('')
  const [destination, setDestination] = useState('')
  const [brief, setBrief] = useState(null)
  const [loading, setLoading] = useState(false)
  const [listeningField, setListeningField] = useState(null)
  const [sessionOpen, setSessionOpen] = useState(false)
  const [status, setStatus] = useState('Enter a place and destination')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!sessionOpen) titleRef.current?.focus({ preventScroll: true })
  }, [brief, sessionOpen])

  const listenFor = (field) => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setStatus('Voice entry is unavailable. Type the place instead.')
      return
    }
    const recognition = new SpeechRecognition()
    recognition.lang = 'en-ZA'
    recognition.interimResults = false
    recognition.maxAlternatives = 1
    recognition.onresult = (event) => {
      const value = event.results[0][0].transcript.trim()
      if (field === 'venue') setVenue(value)
      else setDestination(value)
      setStatus(`${field === 'venue' ? 'Where' : 'Looking for'} set to ${value}`)
    }
    recognition.onerror = () => setStatus('I missed that. Try again.')
    recognition.onend = () => setListeningField(null)
    setListeningField(field)
    setStatus(`Listening for ${field === 'venue' ? 'where you are' : 'your destination'}`)
    recognition.start()
  }

  const prepareBrief = async (event) => {
    event.preventDefault()
    if (!venue.trim() || !destination.trim() || loading) return
    stopSpeaking()
    setLoading(true)
    setError('')
    setStatus('Getting your directions brief')
    try {
      const result = await getPlaceBrief(venue.trim(), destination.trim())
      setBrief(result)
      setStatus('Directions brief ready')
      speak(result.text, { rate: 0.95 })
    } catch (err) {
      if (err.status === 401) onNeedAccess?.()
      const message = err.message || 'Navya could not get the brief. Try again.'
      setError(message)
      setStatus(message)
    } finally {
      setLoading(false)
    }
  }

  const reset = () => {
    stopSpeaking()
    setBrief(null)
    setError('')
    setStatus('Change your place')
  }

  const changeSession = (open) => {
    setSessionOpen(open)
    onImmersiveChange?.(open)
  }

  const context = brief
    ? `Venue: ${brief.venue}\nDestination: ${brief.destination}\nSearch-grounded orientation brief: ${brief.text}`
    : ''
  const fieldsComplete = Boolean(venue.trim() && destination.trim())

  return (
    <div className={sessionOpen ? '' : 'screen'}>
      <div className="sr-only" aria-live="polite" aria-atomic="true">{status}</div>

      {!sessionOpen && !brief && (
        <section aria-labelledby="place-title">
          <MapPin className="mission-icon mb-4" aria-hidden="true" />
          <h1 id="place-title" ref={titleRef} data-screen-title tabIndex="-1" className="mb-3">Find a Place</h1>
          <p className="muted mb-8">Tell Navya where you are going.</p>

          <form onSubmit={prepareBrief}>
            <div className="mb-6">
              <label htmlFor="venue" className="block text-xl font-bold mb-2">Where?</label>
              <div className="flex gap-3">
                <input
                  id="venue"
                  value={venue}
                  onChange={(event) => setVenue(event.target.value)}
                  placeholder="Centurion Mall"
                  className="field min-w-0 flex-1"
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={() => listenFor('venue')}
                  disabled={Boolean(listeningField)}
                  className="icon-button"
                  aria-label={listeningField === 'venue' ? 'Listening for where you are' : 'Speak where you are'}
                >
                  <Mic className="w-6 h-6" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="mb-6">
              <label htmlFor="destination" className="block text-xl font-bold mb-2">Looking for?</label>
              <div className="flex gap-3">
                <input
                  id="destination"
                  value={destination}
                  onChange={(event) => setDestination(event.target.value)}
                  placeholder="Lovisa"
                  className="field min-w-0 flex-1"
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={() => listenFor('destination')}
                  disabled={Boolean(listeningField)}
                  className="icon-button"
                  aria-label={listeningField === 'destination' ? 'Listening for your destination' : 'Speak your destination'}
                >
                  <Mic className="w-6 h-6" aria-hidden="true" />
                </button>
              </div>
            </div>

            {error && (
              <div className="notice-banner error-banner !w-full !mx-0" role="alert" aria-live="assertive">
                {error}
              </div>
            )}

            <div className="sticky-action">
              <button
                type="submit"
                disabled={loading || !fieldsComplete}
                className="primary-button w-full"
                aria-describedby={!fieldsComplete ? 'brief-fields-hint' : undefined}
              >
                {loading && <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />}
                {loading ? 'Getting brief…' : 'Get directions brief'}
              </button>
              {!fieldsComplete && (
                <p id="brief-fields-hint" className="disabled-hint">Fill in both fields</p>
              )}
            </div>
          </form>
        </section>
      )}

      {!sessionOpen && brief && (
        <section aria-labelledby="brief-title">
          <MapPin className="mission-icon mb-4" aria-hidden="true" />
          <h1 id="brief-title" ref={titleRef} data-screen-title tabIndex="-1" className="mb-6">Your directions brief</h1>

          <article className="surface p-6 mb-5">
            <p className="text-xl leading-relaxed mb-0">{brief.text}</p>
          </article>

          <button type="button" onClick={() => speak(brief.text, { rate: 0.95 })} className="secondary-button w-full mb-4">
            <Volume2 className="w-6 h-6" aria-hidden="true" /> Hear again
          </button>

          {(brief.sources || []).length > 0 && (
            <details className="surface px-5 mb-4">
              <summary>Sources</summary>
              <ul className="space-y-3 pb-5">
                {brief.sources.map((source) => (
                  <li key={source.url}>
                    <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
                  </li>
                ))}
              </ul>
            </details>
          )}

          <button type="button" onClick={reset} className="secondary-button w-full">
            <RotateCcw className="w-5 h-5" aria-hidden="true" /> Change place
          </button>
        </section>
      )}

      {brief && (
        <LiveGuide
          mission="place"
          context={context}
          startLabel="Start guiding"
          onNeedAccess={onNeedAccess}
          onSessionChange={changeSession}
        />
      )}
    </div>
  )
}
