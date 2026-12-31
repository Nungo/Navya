import { useState } from 'react'
import { Loader2, MapPin, Mic, Navigation, RotateCcw, Volume2 } from 'lucide-react'
import { getPlaceBrief } from '../lib/api'
import { speak, stopSpeaking } from '../lib/feedback'
import LiveGuide from './LiveGuide'

export default function PlaceMission({ onNeedAccess }) {
  const [venue, setVenue] = useState('')
  const [destination, setDestination] = useState('')
  const [brief, setBrief] = useState(null)
  const [loading, setLoading] = useState(false)
  const [listeningField, setListeningField] = useState(null)
  const [status, setStatus] = useState('Enter a venue and destination')
  const [error, setError] = useState('')

  const listenFor = (field) => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setStatus('Voice entry is not supported in this browser. Type the place instead.')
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
      setStatus(`${field === 'venue' ? 'Venue' : 'Destination'} set to ${value}`)
    }
    recognition.onerror = () => setStatus('I could not hear that. Please try again or type it.')
    recognition.onend = () => setListeningField(null)
    setListeningField(field)
    setStatus(`Listening for ${field}`)
    recognition.start()
  }

  const prepareBrief = async (event) => {
    event.preventDefault()
    if (!venue.trim() || !destination.trim() || loading) return
    stopSpeaking()
    setLoading(true)
    setError('')
    setStatus(`Searching for ${destination} at ${venue}`)
    try {
      const result = await getPlaceBrief(venue.trim(), destination.trim())
      setBrief(result)
      setStatus('Place brief ready')
      speak(result.text, { rate: 0.95 })
    } catch (err) {
      if (err.status === 401) onNeedAccess?.()
      const message = err.message || 'Could not prepare the place brief'
      setError(message)
      setStatus(`Error: ${message}`)
    } finally {
      setLoading(false)
    }
  }

  const reset = () => {
    stopSpeaking()
    setBrief(null)
    setError('')
    setStatus('Change the venue or destination')
  }

  const context = brief
    ? `Venue: ${brief.venue}\nDestination: ${brief.destination}\nSearch-grounded orientation brief: ${brief.text}`
    : ''

  return (
    <div>
      <div className="flex items-center gap-3 mb-2">
        <Navigation className="w-7 h-7" aria-hidden="true" />
        <h1 className="text-3xl font-bold">Find a Place</h1>
      </div>
      <p className="text-gray-300 mb-5">
        Get a short orientation brief for a mall, station, airport, campus, or other venue. Navya will verify it from signs during live guidance.
      </p>
      <div className="sr-only" aria-live="assertive" aria-atomic="true">{status}</div>

      {!brief ? (
        <form onSubmit={prepareBrief} className="glass rounded-2xl border border-white/20 p-4 mb-6">
          <div className="mb-5">
            <label htmlFor="venue" className="block font-semibold mb-2">Venue</label>
            <div className="flex gap-2">
              <input
                id="venue"
                value={venue}
                onChange={(event) => setVenue(event.target.value)}
                placeholder="Centurion Mall"
                className="flex-1 min-w-0 p-4 text-lg glass rounded-xl border border-white/30 outline-none focus:ring-4 focus:ring-blue-400"
                autoComplete="off"
              />
              <button
                type="button"
                onClick={() => listenFor('venue')}
                disabled={Boolean(listeningField)}
                className="min-w-14 min-h-14 glass-button rounded-xl border border-white/30 flex items-center justify-center disabled:opacity-60"
                aria-label={listeningField === 'venue' ? 'Listening for venue' : 'Speak venue'}
              >
                <Mic className="w-6 h-6" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="mb-5">
            <label htmlFor="destination" className="block font-semibold mb-2">Destination</label>
            <div className="flex gap-2">
              <input
                id="destination"
                value={destination}
                onChange={(event) => setDestination(event.target.value)}
                placeholder="Lovisa"
                className="flex-1 min-w-0 p-4 text-lg glass rounded-xl border border-white/30 outline-none focus:ring-4 focus:ring-blue-400"
                autoComplete="off"
              />
              <button
                type="button"
                onClick={() => listenFor('destination')}
                disabled={Boolean(listeningField)}
                className="min-w-14 min-h-14 glass-button rounded-xl border border-white/30 flex items-center justify-center disabled:opacity-60"
                aria-label={listeningField === 'destination' ? 'Listening for destination' : 'Speak destination'}
              >
                <Mic className="w-6 h-6" aria-hidden="true" />
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !venue.trim() || !destination.trim()}
            className="w-full min-h-16 bg-white text-black rounded-xl font-bold text-xl flex items-center justify-center gap-3 disabled:opacity-50 focus:outline-none focus:ring-4 focus:ring-blue-400"
          >
            {loading ? <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" /> : <MapPin className="w-6 h-6" aria-hidden="true" />}
            {loading ? 'Preparing brief' : 'Get place brief'}
          </button>
        </form>
      ) : (
        <section className="glass rounded-2xl border border-white/20 p-5 mb-6" aria-labelledby="place-brief-title">
          <div className="flex items-start justify-between gap-3 mb-3">
            <h2 id="place-brief-title" className="text-2xl font-bold">Your place brief</h2>
            <button
              type="button"
              onClick={() => speak(brief.text, { rate: 0.95 })}
              className="min-w-12 min-h-12 flex items-center justify-center rounded-lg border border-white/25"
              aria-label="Read the place brief again"
            >
              <Volume2 className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
          <p className="leading-relaxed mb-4">{brief.text}</p>
          {brief.sources.length > 0 && (
            <div>
              <h3 className="font-bold mb-2">Sources</h3>
              <ul className="space-y-2">
                {brief.sources.map((source) => (
                  <li key={source.url}>
                    <a className="underline text-blue-300 min-h-12 inline-flex items-center" href={source.url} target="_blank" rel="noreferrer">
                      {source.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <button
            type="button"
            onClick={reset}
            className="mt-4 min-h-12 px-4 rounded-xl glass-button border border-white/25 flex items-center gap-2"
          >
            <RotateCcw className="w-5 h-5" aria-hidden="true" /> Change destination
          </button>
        </section>
      )}

      {error && (
        <div className="mb-5 p-4 rounded-xl border-2 border-red-500 bg-red-500/10" role="alert">
          {error}
        </div>
      )}

      {brief && (
        <LiveGuide
          mission="place"
          context={context}
          title={`Live guidance to ${brief.destination}`}
          onNeedAccess={onNeedAccess}
        />
      )}
    </div>
  )
}
