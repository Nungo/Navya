export default function Switch({ checked, onChange, label, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={`${label}: ${checked ? 'On' : 'Off'}`}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="switch-control"
    >
      <span className="switch-state">{checked ? 'On' : 'Off'}</span>
      <span className="switch-track" aria-hidden="true">
        <span className="switch-thumb" />
      </span>
    </button>
  )
}
