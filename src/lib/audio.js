// Mic capture (16 kHz PCM16 for Gemini Live) and playback of the agent's voice.

export function bytesToBase64(buffer) {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const step = 0x8000
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + step))
  }
  return btoa(binary)
}

export function base64ToBytes(b64) {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export class MicStream {
  constructor() {
    this.ctx = null
    this.stream = null
    this.node = null
    this.source = null
    this.muted = false
  }

  async start(onChunk) {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
    this.ctx = new AudioContext()
    await this.ctx.audioWorklet.addModule('/worklets/pcm-capture.js')
    this.source = this.ctx.createMediaStreamSource(this.stream)
    this.node = new AudioWorkletNode(this.ctx, 'pcm-capture')
    this.node.port.onmessage = (e) => {
      if (!this.muted) onChunk(bytesToBase64(e.data))
    }
    this.source.connect(this.node)
    // Worklets only run when connected to the graph; route through a silent gain.
    const sink = this.ctx.createGain()
    sink.gain.value = 0
    this.node.connect(sink).connect(this.ctx.destination)
  }

  setMuted(m) {
    this.muted = m
  }

  stop() {
    try {
      this.source?.disconnect()
      this.node?.disconnect()
    } catch {
      /* already disconnected */
    }
    this.stream?.getTracks().forEach((t) => t.stop())
    this.ctx?.close().catch(() => {})
    this.ctx = this.stream = this.node = this.source = null
  }
}

export class PcmPlayer {
  constructor(sampleRate = 24000) {
    this.sampleRate = sampleRate
    this.ctx = null
    this.nextTime = 0
    this.sources = new Set()
    this.onSpeakingChange = null
  }

  // Must be called from a user gesture on iOS/Safari so audio is allowed.
  async resume() {
    if (!this.ctx) this.ctx = new AudioContext({ sampleRate: this.sampleRate })
    if (this.ctx.state === 'suspended') await this.ctx.resume()
  }

  play(b64, mimeType = '') {
    if (!this.ctx) return
    const rateMatch = /rate=(\d+)/.exec(mimeType)
    const rate = rateMatch ? Number(rateMatch[1]) : this.sampleRate
    const bytes = base64ToBytes(b64)
    const pcm = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2))
    const float = new Float32Array(pcm.length)
    for (let i = 0; i < pcm.length; i++) float[i] = pcm[i] / 0x8000

    const buffer = this.ctx.createBuffer(1, float.length, rate)
    buffer.copyToChannel(float, 0)
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    src.connect(this.ctx.destination)

    const startAt = Math.max(this.ctx.currentTime + 0.02, this.nextTime)
    src.start(startAt)
    this.nextTime = startAt + buffer.duration
    this.sources.add(src)
    if (this.sources.size === 1) this.onSpeakingChange?.(true)
    src.onended = () => {
      this.sources.delete(src)
      if (this.sources.size === 0) this.onSpeakingChange?.(false)
    }
  }

  // Barge-in: user started talking, drop everything queued.
  interrupt() {
    this.sources.forEach((s) => {
      try {
        s.stop()
      } catch {
        /* not started */
      }
    })
    this.sources.clear()
    this.nextTime = 0
    this.onSpeakingChange?.(false)
  }

  close() {
    this.interrupt()
    this.ctx?.close().catch(() => {})
    this.ctx = null
  }
}
