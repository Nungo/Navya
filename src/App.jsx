import { lazy, Suspense, useEffect, useState } from 'react'
import { ArrowLeft, Camera, KeyRound, Loader2, MapPin, ShoppingBasket, X } from 'lucide-react'
import { onFlash } from './lib/feedback'
import { getHealth, getAccessCode, setAccessCode } from './lib/api'

const GroceryMission = lazy(() => import('./components/GroceryMission'))
const PlaceMission = lazy(() => import('./components/PlaceMission'))
const SnapshotAssist = lazy(() => import('./components/SnapshotAssist'))

const FLASH = {
  urgent: 'bg-red-500',
  caution: 'bg-yellow-500',
  attention: 'bg-yellow-500',
  info: 'bg-blue-500',
}

const SCREEN_NAMES = {
  home: 'Home',
  grocery: 'Grocery Run',
  place: 'Find a Place',
  quick: 'Quick Look',
}

const HOME_CHOICES = [
  {
    id: 'grocery',
    title: 'Grocery Run',
    description: 'Build a shopping list, identify exact products and prices, and get live guidance in the store.',
    icon: ShoppingBasket,
  },
  {
    id: 'place',
    title: 'Find a Place',
    description: 'Find a shop, platform, gate, office, or facility using a researched brief and live signs.',
    icon: MapPin,
  },
  {
    id: 'quick',
    title: 'Quick Look',
    description: 'Take one picture for a short scene description or to read visible text.',
    icon: Camera,
  },
]

function AccessDialog({ onClose }) {
  const [code, setCode] = useState(getAccessCode())

  const save = () => {
    setAccessCode(code.trim())
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="access-title">
      <div className="glass max-w-sm w-full rounded-2xl border border-white/25 p-6">
        <div className="flex justify-between items-center gap-3 mb-3">
          <h2 id="access-title" className="text-2xl font-bold flex items-center gap-2">
            <KeyRound className="w-6 h-6" aria-hidden="true" /> Access code
          </h2>
          <button type="button" onClick={onClose} className="min-w-12 min-h-12 flex items-center justify-center rounded-lg" aria-label="Close access code dialog">
            <X className="w-6 h-6" aria-hidden="true" />
          </button>
        </div>
        <p className="text-gray-300 mb-4">Enter the shared code for this Navya server, if one is required.</p>
        <label htmlFor="access-code" className="sr-only">Access code</label>
        <input
          id="access-code"
          type="password"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && save()}
          className="w-full px-4 py-4 text-lg glass rounded-xl border border-white/30 mb-4 outline-none focus:ring-4 focus:ring-blue-400"
          autoFocus
        />
        <button type="button" onClick={save} className="w-full min-h-14 bg-white text-black rounded-xl font-bold text-lg">
          Save access code
        </button>
      </div>
    </div>
  )
}

function Home({ onChoose }) {
  return (
    <section aria-labelledby="home-title">
      <h1 id="home-title" className="text-3xl md:text-4xl font-bold mb-2">What do you need help with?</h1>
      <p className="text-lg text-gray-300 mb-6">Choose one errand. Navya speaks English by default.</p>
      <div className="space-y-4">
        {HOME_CHOICES.map(({ id, title, description, icon: Icon }) => (
          <button
            type="button"
            key={id}
            onClick={() => onChoose(id)}
            aria-describedby={`${id}-description`}
            className="w-full min-h-28 p-5 text-left rounded-2xl border-2 border-white/30 glass-button hover:border-white/60 focus:outline-none focus:ring-4 focus:ring-blue-400 flex items-start gap-4"
          >
            <Icon className="w-9 h-9 shrink-0 mt-1" aria-hidden="true" />
            <span>
              <span className="block text-2xl font-bold mb-1">{title}</span>
              <span id={`${id}-description`} className="block text-base text-gray-200 leading-relaxed">{description}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

export default function App() {
  const [screen, setScreen] = useState('home')
  const [flash, setFlash] = useState(null)
  const [needAccess, setNeedAccess] = useState(false)
  const [serverInfo, setServerInfo] = useState(null)
  const [announcement, setAnnouncement] = useState('Navya home')

  useEffect(() => {
    onFlash((level) => {
      setFlash(level)
      setTimeout(() => setFlash(null), level === 'urgent' ? 1000 : 500)
    })
    getHealth().then((health) => {
      setServerInfo(health || { ok: false })
      if (health?.accessCodeRequired && !getAccessCode()) setNeedAccess(true)
    })
  }, [])

  const goTo = (next) => {
    setScreen(next)
    setAnnouncement(`${SCREEN_NAMES[next]} opened`)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const content = {
    grocery: <GroceryMission onNeedAccess={() => setNeedAccess(true)} />,
    place: <PlaceMission onNeedAccess={() => setNeedAccess(true)} />,
    quick: <SnapshotAssist onNeedAccess={() => setNeedAccess(true)} />,
  }

  return (
    <div className="min-h-screen bg-black text-white relative max-w-3xl mx-auto">
      {flash && <div className={`fixed inset-0 z-40 pointer-events-none ${FLASH[flash]} opacity-50 animate-pulse`} aria-hidden="true" />}
      <div className="sr-only" aria-live="assertive" aria-atomic="true">{announcement}</div>

      <header className="glass-header min-h-24 px-4 py-4 md:px-6 border-b border-white/15 relative flex items-center justify-center">
        {screen !== 'home' && (
          <button
            type="button"
            onClick={() => goTo('home')}
            className="absolute left-3 min-w-12 min-h-12 p-2 rounded-xl flex items-center justify-center border border-white/20"
            aria-label={`Back to home from ${SCREEN_NAMES[screen]}`}
          >
            <ArrowLeft className="w-6 h-6" aria-hidden="true" />
          </button>
        )}
        <div className="text-center px-14">
          <p className="text-3xl md:text-4xl font-bold">Navya</p>
          <p className="text-sm text-gray-300 mt-1">Your South African errand companion</p>
        </div>
        <button
          type="button"
          onClick={() => setNeedAccess(true)}
          className="absolute right-3 min-w-12 min-h-12 p-2 rounded-xl flex items-center justify-center border border-white/20"
          aria-label="Set server access code"
        >
          <KeyRound className="w-5 h-5" aria-hidden="true" />
        </button>
      </header>

      {serverInfo && !serverInfo.ok && (
        <div className="m-4 p-4 rounded-xl border-2 border-yellow-500 bg-yellow-500/10" role="alert">
          Navya cannot reach its server. Check that the development server is running and try again.
        </div>
      )}
      {serverInfo?.ok && !serverInfo.hasApiKey && (
        <div className="m-4 p-4 rounded-xl border-2 border-yellow-500 bg-yellow-500/10" role="alert">
          The server has no Gemini API key. Add GEMINI_API_KEY to the server environment and restart it.
        </div>
      )}

      <main className="p-4 md:p-6">
        {screen === 'home' ? (
          <Home onChoose={goTo} />
        ) : (
          <Suspense
            fallback={
              <div className="py-20 flex items-center justify-center gap-3" role="status" aria-live="polite">
                <Loader2 className="w-8 h-8 animate-spin" aria-hidden="true" />
                <span className="text-lg">Loading {SCREEN_NAMES[screen]}</span>
              </div>
            }
          >
            {content[screen]}
          </Suspense>
        )}
      </main>

      {needAccess && <AccessDialog onClose={() => setNeedAccess(false)} />}
    </div>
  )
}
