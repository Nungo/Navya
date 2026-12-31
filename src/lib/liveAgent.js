import { GoogleGenAI } from '@google/genai'
import { getLiveToken } from './api'

// One live connection to a Gemini Live agent ("guide" or "captions").
// Handles ephemeral tokens, tool calls, session resumption and reconnects.
export class LiveAgent {
  constructor(agentName, handlers = {}) {
    this.agentName = agentName
    this.h = handlers
    this.session = null
    this.handle = null
    this.resumable = false
    this.userClosed = false
    this.reconnectAttempts = 0
    this.options = {}
  }

  status(s, detail) {
    this.h.onStatus?.(s, detail)
  }

  async connect(options = this.options) {
    this.options = options
    this.userClosed = false
    this.status(this.handle ? 'reconnecting' : 'connecting')

    const t = await getLiveToken(this.agentName, {
      ...options,
      resumeHandle: this.resumable ? this.handle || undefined : undefined,
    })
    this.resumable = t.resumable

    const ai = new GoogleGenAI({ apiKey: t.token, httpOptions: { apiVersion: t.apiVersion } })
    // Swap out the old session only after the new one is open.
    const old = this.session
    this.session = null

    const session = await ai.live.connect({
      model: t.model,
      config: t.config,
      callbacks: {
        onopen: () => {},
        onmessage: (msg) => this.onMessage(msg),
        onerror: (e) => {
          console.error('[live] error', e)
          this.h.onError?.(e?.message || 'Live connection error')
        },
        onclose: (e) => this.onClose(session, e),
      },
    })
    this.session = session
    this.reconnectAttempts = 0
    if (old) {
      old.__replaced = true
      try {
        old.close()
      } catch {
        /* ignore */
      }
    }
    this.status('live')
  }

  async onMessage(msg) {
    if (msg.sessionResumptionUpdate?.resumable && msg.sessionResumptionUpdate.newHandle) {
      this.handle = msg.sessionResumptionUpdate.newHandle
    }

    // Server is about to drop the socket (connections last ~10 min). Hop over early.
    if (msg.goAway) {
      this.reconnect('goAway')
      return
    }

    const sc = msg.serverContent
    if (sc) {
      if (sc.interrupted) this.h.onInterrupted?.()
      for (const part of sc.modelTurn?.parts || []) {
        if (part.inlineData?.data) this.h.onAudio?.(part.inlineData.data, part.inlineData.mimeType)
        else if (part.text && !part.thought) this.h.onText?.(part.text)
      }
      if (sc.interimInputTranscription?.text) this.h.onUserInterim?.(sc.interimInputTranscription.text)
      if (sc.inputTranscription?.text) this.h.onUserText?.(sc.inputTranscription.text)
      if (sc.outputTranscription?.text) this.h.onAgentText?.(sc.outputTranscription.text)
      if (sc.turnComplete) this.h.onTurnComplete?.()
    }

    if (msg.toolCall?.functionCalls?.length) {
      const functionResponses = []
      for (const fc of msg.toolCall.functionCalls) {
        let response
        try {
          response = { result: (await this.h.onToolCall?.(fc)) ?? 'ok' }
        } catch (err) {
          response = { error: String(err?.message || err) }
        }
        functionResponses.push({ id: fc.id, name: fc.name, response })
      }
      this.session?.sendToolResponse({ functionResponses })
    }

    if (msg.usageMetadata) this.h.onUsage?.(msg.usageMetadata)
  }

  onClose(session, e) {
    if (session.__replaced) return
    if (this.session === session) this.session = null
    if (this.userClosed) {
      this.status('idle')
      return
    }
    console.warn('[live] closed', e?.code, e?.reason)
    this.reconnect(e?.reason || 'closed')
  }

  async reconnect(reason) {
    if (this.userClosed || this.reconnecting) return
    if (this.reconnectAttempts >= 4) {
      this.status('error', `Connection lost (${reason}). Tap start to try again.`)
      return
    }
    this.reconnecting = true
    this.reconnectAttempts++
    const wait = this.reconnectAttempts === 1 ? 0 : 1000 * 2 ** (this.reconnectAttempts - 1)
    await new Promise((r) => setTimeout(r, wait))
    try {
      await this.connect(this.options)
    } catch (err) {
      console.error('[live] reconnect failed', err)
      this.reconnecting = false
      return this.reconnect(err?.message || 'reconnect failed')
    }
    this.reconnecting = false
  }

  // Restart with new options (e.g. toggling watch mode) while keeping context.
  async restart(options) {
    await this.connect({ ...this.options, ...options })
  }

  sendAudio(b64) {
    this.session?.sendRealtimeInput({ audio: { data: b64, mimeType: 'audio/pcm;rate=16000' } })
  }

  sendVideoFrame(b64) {
    this.session?.sendRealtimeInput({ video: { data: b64, mimeType: 'image/jpeg' } })
  }

  sendText(text) {
    this.session?.sendRealtimeInput({ text })
  }

  close() {
    this.userClosed = true
    const s = this.session
    this.session = null
    this.handle = null
    try {
      s?.close()
    } catch {
      /* ignore */
    }
    this.status('idle')
  }
}
