import { useState } from 'react'
import { Database, Eye, EyeOff, Gauge, Info, KeyRound, RotateCcw, SunMoon } from 'lucide-react'
import { getAccessCode, setAccessCode } from '../lib/api'
import {
  loadLastSessionBytes,
  loadLowData,
  loadSpeechRate,
  saveLowData,
  saveSpeechRate,
  saveTheme,
} from '../lib/preferences'
import Switch from './Switch'

const THEME_OPTIONS = [
  { value: 'system', label: 'Match my phone' },
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
]

function SettingRow({ icon: Icon, title, description, children }) {
  return (
    <div className="py-6 flex flex-col gap-4 border-b" style={{ borderColor: 'var(--line)' }}>
      <div className="flex gap-4">
        <Icon className="w-7 h-7 shrink-0 mt-1" style={{ color: 'var(--muted)' }} aria-hidden="true" />
        <div className="min-w-0">
          <h2 className="text-xl mb-1">{title}</h2>
          <p className="muted mb-0">{description}</p>
        </div>
      </div>
      {children}
    </div>
  )
}

export default function Settings({ theme, onThemeChange, onReplayWelcome }) {
  const [lowData, setLowDataState] = useState(loadLowData)
  const [speechRate, setSpeechRateState] = useState(loadSpeechRate)
  const [accessCode, setAccessCodeState] = useState(getAccessCode)
  const [showAccessCode, setShowAccessCode] = useState(false)
  const [announcement, setAnnouncement] = useState('Settings ready')
  const sessionMegabytes = (loadLastSessionBytes() / 1_000_000).toFixed(2)

  const changeLowData = (enabled) => {
    setLowDataState(enabled)
    saveLowData(enabled)
    setAnnouncement(`Low data mode ${enabled ? 'on' : 'off'}`)
  }

  const changeSpeechRate = (value) => {
    const rate = Number(value)
    setSpeechRateState(rate)
    saveSpeechRate(rate)
    setAnnouncement(`Quick Look speech speed ${rate.toFixed(1)}`)
  }

  const changeTheme = (next) => {
    saveTheme(next)
    onThemeChange(next)
    const label = THEME_OPTIONS.find((option) => option.value === next)?.label || 'Match my phone'
    setAnnouncement(`Theme set to ${label}`)
  }

  const saveCode = () => {
    setAccessCode(accessCode.trim())
    setAnnouncement(accessCode.trim() ? 'Access code saved' : 'Access code cleared')
  }

  return (
    <section className="screen" aria-labelledby="settings-title">
      <h1 id="settings-title" data-screen-title tabIndex="-1" className="mb-2">Settings</h1>
      <p className="muted mb-2">Choose how Navya works for you.</p>
      <div className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</div>

      <SettingRow icon={Database} title="Low data mode" description="Uses smaller camera pictures less often.">
        <Switch checked={lowData} onChange={changeLowData} label="Low data mode" />
        <p className="muted mb-0">Last live session sent about {sessionMegabytes} MB.</p>
      </SettingRow>

      <SettingRow icon={Gauge} title="Quick Look speech" description="Change how fast answers are spoken.">
        <label htmlFor="speech-rate" className="font-bold">Speed: {speechRate.toFixed(1)}</label>
        <input
          id="speech-rate"
          type="range"
          min="0.8"
          max="1.2"
          step="0.1"
          value={speechRate}
          onChange={(event) => changeSpeechRate(event.target.value)}
          aria-valuetext={`${speechRate.toFixed(1)} speed`}
          style={{ accentColor: 'var(--accent)' }}
        />
      </SettingRow>

      <SettingRow icon={KeyRound} title="Access code" description="Use the code for your Navya server.">
        <label htmlFor="settings-access-code" className="sr-only">Server access code</label>
        <div className="flex gap-3">
          <input
            id="settings-access-code"
            type={showAccessCode ? 'text' : 'password'}
            value={accessCode}
            onChange={(event) => setAccessCodeState(event.target.value)}
            placeholder="Enter access code"
            className="field min-w-0 flex-1"
            autoComplete="off"
          />
          <button
            type="button"
            onClick={() => setShowAccessCode((visible) => !visible)}
            className="icon-button"
            aria-label={showAccessCode ? 'Hide access code' : 'Show access code'}
            aria-pressed={showAccessCode}
          >
            {showAccessCode ? <EyeOff className="w-6 h-6" aria-hidden="true" /> : <Eye className="w-6 h-6" aria-hidden="true" />}
          </button>
        </div>
        <button type="button" onClick={saveCode} className="secondary-button w-full">Save access code</button>
      </SettingRow>

      <SettingRow icon={SunMoon} title="Theme" description="Choose a theme or follow your phone.">
        <div className="theme-options" role="radiogroup" aria-label="Theme">
          {THEME_OPTIONS.map((option) => (
            <button
              type="button"
              role="radio"
              aria-checked={theme === option.value}
              key={option.value}
              onClick={() => changeTheme(option.value)}
              className="theme-option"
            >
              {option.label}
            </button>
          ))}
        </div>
      </SettingRow>

      <SettingRow icon={RotateCcw} title="Welcome" description="Hear the introduction and safety note again.">
        <button type="button" onClick={onReplayWelcome} className="secondary-button w-full">Replay welcome</button>
      </SettingRow>

      <div className="py-6 flex gap-4">
        <Info className="w-7 h-7 shrink-0 mt-1" style={{ color: 'var(--muted)' }} aria-hidden="true" />
        <div>
          <h2 className="text-xl mb-2">About Navya</h2>
          <p className="mb-2">Navya supports independent errands in South Africa.</p>
          <p className="muted mb-0">It is an aid. Keep using your cane or guide dog.</p>
        </div>
      </div>
    </section>
  )
}
