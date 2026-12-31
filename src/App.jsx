import { lazy, Suspense, useEffect, useState } from 'react'
import { ArrowLeft, Camera, Loader2, MapPin, Settings as SettingsIcon, ShoppingBasket } from 'lucide-react'
import { onFlash } from './lib/feedback'
import { getAccessCode, getHealth, setAccessCode } from './lib/api'
import { hasSeenWelcome, loadTheme, markWelcomeSeen, resetWelcome } from './lib/preferences'

const GroceryMission = lazy(() => import('./components/GroceryMission'))
const PlaceMission = lazy(() => import('./components/PlaceMission'))
const SnapshotAssist = lazy(() => import('./components/SnapshotAssist'))
const Settings = lazy(() => import('./components/Settings'))

const SCREENS = {
  welcome: 'Welcome',
  home: 'Home',
  grocery: 'Grocery Run',
  place: 'Find a Place',
  quick: 'Quick Look',
  settings: 'Settings',
}

const MISSIONS = [
  { id: 'grocery', title: 'Grocery Run', description: 'Shop with a live guide', icon: ShoppingBasket },
  { id: 'place', title: 'Find a Place', description: 'Get to a shop, gate or platform', icon: MapPin },
  { id: 'quick', title: 'Quick Look', description: 'Describe or read one picture', icon: Camera },
]

function systemPrefersDark() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
}

function Welcome({ accessRequired, checkingServer, onDone }) {
  const [code, setCode] = useState(getAccessCode)

  return (
    <section className="screen flex min-h-dvh flex-col justify-between" aria-labelledby="welcome-title">
      <div className="pt-8">
        <p className="wordmark mb-10">Navya</p>
        <h1 id="welcome-title" data-screen-title tabIndex="-1" className="mb-5">Welcome to Navya</h1>
        <p className="text-xl mb-4">Navya helps with everyday errands.</p>
        <p className="muted mb-8">It sees through your camera and speaks with you.</p>

        <div className="surface p-5 mb-8">
          <h2 className="text-xl mb-2">Stay in control</h2>
          <p className="mb-0">Navya is an aid. Keep using your cane or guide dog.</p>
        </div>

        {accessRequired && (
          <div>
            <label htmlFor="welcome-access" className="block font-bold mb-2">Access code</label>
            <input
              id="welcome-access"
              type="password"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              className="field"
              autoComplete="off"
            />
          </div>
        )}
      </div>

      <div className="sticky-action">
        <button
          type="button"
          onClick={() => onDone(code)}
          disabled={checkingServer || (accessRequired && !code.trim())}
          className="primary-button w-full"
        >
          {checkingServer ? 'Checking server…' : 'Get started'}
        </button>
      </div>
    </section>
  )
}

function Home({ serverInfo, onChoose }) {
  return (
    <section className="screen pt-4" aria-labelledby="home-title">
      {serverInfo && !serverInfo.ok && (
        <div className="notice-banner error-banner !w-full !mx-0" role="alert" aria-live="assertive">
          Navya can&apos;t reach the server. Try again.
        </div>
      )}
      {serverInfo?.ok && !serverInfo.hasApiKey && (
        <div className="notice-banner !w-full !mx-0" role="alert" aria-live="assertive">
          Navya needs a Gemini API key.
        </div>
      )}

      <h1 id="home-title" data-screen-title tabIndex="-1" className="mb-8">What are we doing?</h1>
      <div className="space-y-4">
        {MISSIONS.map(({ id, title, description, icon: Icon }) => (
          <button
            type="button"
            key={id}
            onClick={() => onChoose(id)}
            className="mission-tile"
            aria-label={`${title}. ${description}.`}
          >
            <Icon className="mission-icon" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-2xl font-bold leading-tight mb-2">{title}</span>
              <span className="block muted text-lg leading-snug">{description}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

function TopBar({ screen, onBack, onSettings }) {
  const innerScreen = screen !== 'home'
  return (
    <header className="topbar">
      <div className="flex items-center gap-3 min-w-0">
        {innerScreen && (
          <button type="button" onClick={onBack} className="icon-button" aria-label={`Back from ${SCREENS[screen]}`}>
            <ArrowLeft className="w-6 h-6" aria-hidden="true" />
          </button>
        )}
        <span className="wordmark">Navya</span>
      </div>
      {screen === 'home' && (
        <button type="button" onClick={onSettings} className="icon-button" aria-label="Open settings">
          <SettingsIcon className="w-6 h-6" aria-hidden="true" />
        </button>
      )}
    </header>
  )
}

export default function App() {
  const [screen, setScreen] = useState(() => (hasSeenWelcome() ? 'home' : 'welcome'))
  const [themePreference, setThemePreference] = useState(loadTheme)
  const [systemDark, setSystemDark] = useState(systemPrefersDark)
  const [serverInfo, setServerInfo] = useState(null)
  const [flash, setFlash] = useState(null)
  const [immersive, setImmersive] = useState(false)
  const [announcement, setAnnouncement] = useState(SCREENS[screen])
  const resolvedTheme = themePreference === 'system' ? (systemDark ? 'dark' : 'light') : themePreference

  useEffect(() => {
    onFlash((level) => {
      setFlash(level)
      setTimeout(() => setFlash(null), level === 'urgent' ? 1000 : 500)
    })
    getHealth().then((health) => setServerInfo(health || { ok: false }))
  }, [])

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const update = (event) => setSystemDark(event.matches)
    query.addEventListener?.('change', update)
    query.addListener?.(update)
    return () => {
      query.removeEventListener?.('change', update)
      query.removeListener?.(update)
    }
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme
    document.documentElement.style.colorScheme = resolvedTheme
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.content = resolvedTheme === 'dark' ? '#0B1324' : '#E6F1FB'
  }, [resolvedTheme])

  useEffect(() => {
    let attempts = 0
    const focusTitle = () => {
      const title = document.querySelector('[data-screen-title]')
      if (title) {
        title.focus({ preventScroll: true })
        return true
      }
      return false
    }
    if (focusTitle()) return undefined
    const timer = setInterval(() => {
      attempts += 1
      if (focusTitle() || attempts > 20) clearInterval(timer)
    }, 50)
    return () => clearInterval(timer)
  }, [screen, immersive])

  const goTo = (next) => {
    setImmersive(false)
    setScreen(next)
    setAnnouncement(`${SCREENS[next]} opened`)
    window.scrollTo(0, 0)
  }

  const finishWelcome = (code) => {
    if (serverInfo?.accessCodeRequired) setAccessCode(code.trim())
    markWelcomeSeen()
    goTo('home')
  }

  const replayWelcome = () => {
    resetWelcome()
    goTo('welcome')
  }

  const needAccess = () => goTo('settings')

  const content = {
    grocery: <GroceryMission onNeedAccess={needAccess} onImmersiveChange={setImmersive} />,
    place: <PlaceMission onNeedAccess={needAccess} onImmersiveChange={setImmersive} />,
    quick: <SnapshotAssist onNeedAccess={needAccess} />,
    settings: (
      <Settings
        theme={themePreference}
        onThemeChange={setThemePreference}
        onReplayWelcome={replayWelcome}
      />
    ),
  }

  return (
    <div className="app-shell" data-theme={resolvedTheme}>
      {flash && (
        <div
          className="fixed inset-0 z-50 pointer-events-none opacity-50"
          style={{ background: flash === 'urgent' ? 'var(--danger)' : 'var(--live)' }}
          aria-hidden="true"
        />
      )}
      <div className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</div>

      {screen !== 'welcome' && !immersive && (
        <TopBar screen={screen} onBack={() => goTo('home')} onSettings={() => goTo('settings')} />
      )}

      <main>
        {screen === 'welcome' ? (
          <Welcome
            accessRequired={Boolean(serverInfo?.accessCodeRequired)}
            checkingServer={serverInfo === null}
            onDone={finishWelcome}
          />
        ) : screen === 'home' ? (
          <Home serverInfo={serverInfo} onChoose={goTo} />
        ) : (
          <Suspense
            fallback={
              <div className="screen flex items-center justify-center gap-3" role="status" aria-live="polite">
                <Loader2 className="w-7 h-7 animate-spin" style={{ color: 'var(--muted)' }} aria-hidden="true" />
                <span>Opening {SCREENS[screen]}</span>
              </div>
            }
          >
            {content[screen]}
          </Suspense>
        )}
      </main>
    </div>
  )
}
