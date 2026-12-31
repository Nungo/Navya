import { AudioClassifier, FilesetResolver } from '@mediapipe/tasks-audio'

// Real on-device sound recognition using Google's YAMNet model (521 sound
// classes) through MediaPipe. Runs in the browser: free, private, no API calls.
// Replaces the old volume-threshold heuristics that labelled almost anything
// as "sound detected".

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-audio@1.5.0/wasm'
const MODEL = 'https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite'

// Map YAMNet labels to what matters for a Deaf / hard-of-hearing user.
// First match wins, so the most urgent groups come first.
const GROUPS = [
  { type: 'alarm', urgency: 'urgent', label: 'Alarm', icon: 'AlertTriangle', min: 0.25,
    match: /smoke detector|fire alarm|alarm|siren|civil defense|buzzer|foghorn/i },
  { type: 'baby', urgency: 'urgent', label: 'Baby crying', icon: 'Baby', min: 0.3,
    match: /baby cry|infant cry/i },
  { type: 'glass', urgency: 'urgent', label: 'Glass breaking', icon: 'AlertTriangle', min: 0.3,
    match: /shatter|glass/i },
  { type: 'scream', urgency: 'urgent', label: 'Shouting or screaming', icon: 'AlertTriangle', min: 0.35,
    match: /scream|yell|shout/i },
  { type: 'vehicle_horn', urgency: 'urgent', label: 'Car horn', icon: 'Car', min: 0.3,
    match: /vehicle horn|car horn|honk|air horn|truck horn/i },
  { type: 'doorbell', urgency: 'attention', label: 'Doorbell', icon: 'Bell', min: 0.3,
    match: /doorbell|ding-dong/i },
  { type: 'knock', urgency: 'attention', label: 'Knocking', icon: 'HandMetal', min: 0.3,
    match: /knock/i },
  { type: 'phone', urgency: 'attention', label: 'Phone ringing', icon: 'Phone', min: 0.3,
    match: /telephone|ringtone|telephone bell/i },
  { type: 'dog', urgency: 'attention', label: 'Dog barking', icon: 'Dog', min: 0.35,
    match: /bark|dog|growl|howl/i },
  { type: 'kettle', urgency: 'attention', label: 'Kettle / whistle', icon: 'Coffee', min: 0.35,
    match: /kettle|whistle|steam/i },
  { type: 'water', urgency: 'attention', label: 'Running water', icon: 'Droplets', min: 0.45,
    match: /water tap|faucet|sink|bathtub|toilet flush/i },
  { type: 'beep', urgency: 'attention', label: 'Beeping (appliance)', icon: 'Bell', min: 0.35,
    match: /beep|bleep|microwave/i },
  { type: 'speech', urgency: 'info', label: 'Someone talking', icon: 'MessageCircle', min: 0.5,
    match: /^speech$|conversation|narration|whispering/i },
  { type: 'name_call', urgency: 'info', label: 'Laughter', icon: 'Smile', min: 0.5,
    match: /laugh/i },
]

class SoundClassifier {
  constructor() {
    this.classifier = null
    this.loading = null
  }

  load() {
    if (this.classifier) return Promise.resolve(this.classifier)
    if (!this.loading) {
      this.loading = (async () => {
        const fileset = await FilesetResolver.forAudioTasks(WASM)
        this.classifier = await AudioClassifier.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL },
          maxResults: 5,
          scoreThreshold: 0.15,
        })
        return this.classifier
      })().catch((e) => {
        this.loading = null
        throw e
      })
    }
    return this.loading
  }

  async start(onEvent, onLevel) {
    await this.load()
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    })
    this.ctx = new AudioContext()
    const source = this.ctx.createMediaStreamSource(this.stream)
    // ScriptProcessor is deprecated but universally supported and simple here.
    const proc = this.ctx.createScriptProcessor(8192, 1, 1)
    const lastFired = {}
    // YAMNet looks at ~1 s windows, so keep a rolling 1 s buffer and classify
    // it every time a new ~170 ms block arrives.
    const windowSize = Math.round(this.ctx.sampleRate)
    const ring = new Float32Array(windowSize)

    proc.onaudioprocess = (e) => {
      const data = e.inputBuffer.getChannelData(0)
      ring.copyWithin(0, data.length)
      ring.set(data, windowSize - data.length)

      let sum = 0
      for (let i = 0; i < data.length; i++) sum += data[i] * data[i]
      const rms = Math.sqrt(sum / data.length)
      onLevel?.(Math.min(100, Math.round(rms * 400)))
      if (rms < 0.004) return // near silence, skip the model

      const results = this.classifier.classify(ring.slice(), this.ctx.sampleRate)
      const cats = results.flatMap((r) => r.classifications?.[0]?.categories || [])
      for (const c of cats) {
        const group = GROUPS.find((g) => g.match.test(c.categoryName))
        if (!group || c.score < group.min) continue
        const now = Date.now()
        const cooldown = group.urgency === 'urgent' ? 3000 : 6000
        if (now - (lastFired[group.type] || 0) < cooldown) break
        lastFired[group.type] = now
        onEvent({
          ...group,
          match: undefined,
          raw: c.categoryName,
          confidence: Math.round(c.score * 100),
          volume: Math.min(100, Math.round(rms * 400)),
        })
        break
      }
    }

    source.connect(proc)
    const mute = this.ctx.createGain()
    mute.gain.value = 0
    proc.connect(mute).connect(this.ctx.destination)
    this.proc = proc
  }

  stop() {
    try {
      this.proc?.disconnect()
    } catch {
      /* ignore */
    }
    this.stream?.getTracks().forEach((t) => t.stop())
    this.ctx?.close().catch(() => {})
    this.proc = this.stream = this.ctx = null
  }
}

export default new SoundClassifier()
