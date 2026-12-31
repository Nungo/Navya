// AudioWorklet: takes mic audio at the context's native rate, downsamples to
// 16 kHz mono, converts to 16-bit PCM and posts ~100 ms chunks to the main thread.
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.ratio = sampleRate / 16000
    this.chunk = new Int16Array(1600)
    this.filled = 0
    this.acc = 0
    this.accCount = 0
    this.pos = 0
  }

  process(inputs) {
    const input = inputs[0] && inputs[0][0]
    if (!input) return true
    for (let i = 0; i < input.length; i++) {
      this.acc += input[i]
      this.accCount++
      this.pos += 1
      if (this.pos >= this.ratio) {
        this.pos -= this.ratio
        const s = Math.max(-1, Math.min(1, this.acc / this.accCount))
        this.acc = 0
        this.accCount = 0
        this.chunk[this.filled++] = s < 0 ? s * 0x8000 : s * 0x7fff
        if (this.filled === this.chunk.length) {
          this.port.postMessage(this.chunk.buffer, [this.chunk.buffer])
          this.chunk = new Int16Array(1600)
          this.filled = 0
        }
      }
    }
    return true
  }
}

registerProcessor('pcm-capture', PcmCaptureProcessor)
