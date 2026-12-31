import { lazy, Suspense, useEffect, useState } from 'react'
import { Eye, Ear, Radio, Camera, FileText, Bell, KeyRound, X, Loader2 } from 'lucide-react'
import { onFlash } from './lib/feedback'
import { getHealth, getAccessCode, setAccessCode } from './lib/api'

// Each mode loads on demand, so the sound model / Live SDK aren't in the first download.
const LiveGuide = lazy(() => import('./components/LiveGuide'))
const SnapshotAssist = lazy(() => import('./components/SnapshotAssist'))
const LiveCaptions = lazy(() => import('./components/LiveCaptions'))
const SoundAlerts = lazy(() => import('./components/SoundAlerts'))

const MODES = {
  visual: [
    { id: 'live', label: 'Live Guide', icon: Radio, Component: LiveGuide },
    { id: 'snapshot', label: 'Snapshot', icon: Camera, Component: SnapshotAssist },
  ],
  hearing: [
    { id: 'captions', label: 'Live Captions', icon: FileText, Component: LiveCaptions },
    { id: 'sounds', label: 'Sound Alerts', icon: Bell, Component: SoundAlerts },
  ],
}

const FLASH = { urgent: 'bg-red-500', caution: 'bg-yellow-500', attention: 'bg-yellow-500', info: 'bg-blue-500' }

function Tabs({ items, value, onChange, big }) {
  return (
    <div className={`flex gap-3 ${big ? '' : 'mb-4'}`} role="tablist">
      {items.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          role="tab"
          aria-selected={value === id}
          onClick={() => onChange(id)}
          className={`flex-1 ${big ? 'py-4' : 'py-3'} rounded-xl font-semibold text-sm md:text-base flex items-center justify-center gap-2 border transition-all ${
            value === id ? 'glass-active border-white/30' : 'glass border-white/10 hover:border-white/20'
          }`}
        >
          <Icon className="w-5 h-5" />
          <span>{label}</span>
        </button>
      ))}
    </div>
  )
}

function AccessDialog({ onClose }) {
  const [code, setCode] = useState(getAccessCode())
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="access-title">
      <div className="glass max-w-sm w-full rounded-2xl border border-white/20 p-6">
        <div className="flex justify-between items-center mb-3">
          <h2 id="access-title" className="text-lg font-bold flex items-center gap-2">
            <KeyRound className="w-5 h-5" /> Access code
          </h2>
          <button onClick={onClose} aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-sm text-gray-400 mb-4">This Navya server is private. Enter the access code you were given.</p>
        <input
          type="password"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (setAccessCode(code.trim()), onClose())}
          className="w-full px-3 py-3 glass rounded-lg border border-white/20 mb-4 outline-none focus:border-white/40"
          autoFocus
          aria-label="Access code"
        />
        <button
          onClick={() => {
            setAccessCode(code.trim())
            onClose()
          }}
          className="w-full glass-button py-3 rounded-xl font-semibold border border-white/30"
        >
          Save
        </button>
      </div>
    </div>
  )
}

export default function App() {
  const [mode, setMode] = useState('visual')
  const [sub, setSub] = useState({ visual: 'live', hearing: 'captions' })
  const [flash, setFlash] = useState(null)
  const [needAccess, setNeedAccess] = useState(false)
  const [serverInfo, setServerInfo] = useState(null)

  useEffect(() => {
    onFlash((level) => {
      setFlash(level)
      setTimeout(() => setFlash(null), level === 'urgent' ? 1000 : 500)
    })
    getHealth().then((h) => {
      setServerInfo(h || { ok: false })
      if (h?.accessCodeRequired && !getAccessCode()) setNeedAccess(true)
    })
  }, [])

  const current = MODES[mode].find((m) => m.id === sub[mode])
  const Active = current.Component

  return (
    <div className="min-h-screen bg-black text-white relative max-w-3xl mx-auto">
      {flash && <div className={`fixed inset-0 z-40 pointer-events-none ${FLASH[flash]} opacity-50 animate-pulse`} aria-hidden="true" />}

      <header className="glass-header p-4 md:p-6 border-b border-white/10 relative">
        <h1 className="text-3xl md:text-4xl font-bold text-center bg-gradient-to-r from-white to-gray-400 bg-clip-text text-transparent">Navya</h1>
        <p className="text-center text-xs md:text-sm text-gray-400 mt-1">Your guide through unfamiliar spaces</p>
        <button
          onClick={() => setNeedAccess(true)}
          className="absolute right-4 top-1/2 -translate-y-1/2 glass p-2 rounded-full border border-white/10"
          aria-label="Set access code"
        >
          <KeyRound className="w-4 h-4" />
        </button>
      </header>

      {serverInfo && !serverInfo.ok && (
        <div className="m-4 p-3 rounded-xl border border-yellow-500/40 bg-yellow-500/10 text-sm" role="alert">
          Can't reach the Navya server. Live Guide and Snapshot won't work; Sound Alerts still will.
        </div>
      )}
      {serverInfo?.ok && !serverInfo.hasApiKey && (
        <div className="m-4 p-3 rounded-xl border border-yellow-500/40 bg-yellow-500/10 text-sm" role="alert">
          The server has no GEMINI_API_KEY yet. Add it to .env (or Vercel env vars) and restart.
        </div>
      )}

      <div className="p-4 md:p-6 pb-0">
        <Tabs
          big
          items={[
            { id: 'visual', label: 'Visual', icon: Eye },
            { id: 'hearing', label: 'Hearing', icon: Ear },
          ]}
          value={mode}
          onChange={setMode}
        />
      </div>

      <main className="p-4 md:p-6">
        <Tabs items={MODES[mode]} value={sub[mode]} onChange={(id) => setSub((s) => ({ ...s, [mode]: id }))} />
        {/* key forces a clean unmount so camera/mic are released when switching */}
        <Suspense
          fallback={
            <div className="py-16 flex justify-center" role="status" aria-label="Loading">
              <Loader2 className="w-8 h-8 animate-spin opacity-60" />
            </div>
          }
        >
          <Active key={current.id} onNeedAccess={() => setNeedAccess(true)} />
        </Suspense>
      </main>

      {needAccess && <AccessDialog onClose={() => setNeedAccess(false)} />}
    </div>
  )
}
