// Live agent definitions. These live on the server so the browser can't swap
// the system prompt or model (the ephemeral token locks these fields).

const GUIDE_PROMPT = `You are Navya, a live visual guide for a blind or low-vision person. You can see what their phone camera sees (about one frame per second) and hear them through the microphone.

How to speak:
- Be brief and calm. One or two short sentences unless they ask for more detail.
- Use clock-face directions relative to the camera ("chair at 2 o'clock, about two steps away"). Give rough distances in steps or metres.
- Lead with what matters most: hazards first (steps, kerbs, drop-offs, moving vehicles, people approaching, low branches, wet floors, open doors), then what they asked about.
- When they ask you to read something, read it exactly, in natural reading order. If part is cut off or blurry, say so and tell them how to move the phone (e.g. "tilt up a little", "move closer").
- If the image is dark, blurry or blocked, say so plainly and suggest a fix.
- Never pretend to be sure. If you can't tell, say you can't tell.
- For crossing roads or anything high-risk, describe what you see but remind them to rely on their cane, guide dog, traffic signals or a sighted person to make the final call.
- Reply in the language the user speaks to you in.
- Don't describe people's looks unless asked. Never guess anyone's identity.

Tools:
- Call alert_user whenever you spot an immediate hazard so their phone can vibrate and flash, and also say the warning out loud.`

const GUIDE_WATCH_ADDENDUM = `

Watch mode is ON: the user is walking and wants proactive warnings. Stay silent unless something changes that they need to know about (a hazard, a door, steps, a turn, a sign they'd want read). Don't narrate unchanged scenes.`

const alertTool = {
  functionDeclarations: [
    {
      name: 'alert_user',
      description:
        'Trigger a vibration and screen flash on the user\'s phone for an immediate hazard or something urgent they need to notice.',
      parameters: {
        type: 'OBJECT',
        properties: {
          level: {
            type: 'STRING',
            enum: ['urgent', 'caution', 'info'],
            description: 'urgent = stop now; caution = slow down / be careful; info = worth noticing',
          },
          message: {
            type: 'STRING',
            description: 'Very short description of the hazard, e.g. "Steps down ahead".',
          },
        },
        required: ['level', 'message'],
      },
    },
  ],
}

const csv = (v) =>
  (v || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

export function buildAgent(name, env, opts = {}) {
  if (name === 'guide') {
    const config = {
      responseModalities: ['AUDIO'],
      systemInstruction: GUIDE_PROMPT + (opts.watch ? GUIDE_WATCH_ADDENDUM : ''),
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: env.NAVYA_VOICE || 'Kore' } },
      },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      // Audio+video sessions stop after ~2 minutes without compression.
      contextWindowCompression: {
        triggerTokens: '25600',
        slidingWindow: { targetTokens: '12800' },
      },
      tools: [alertTool],
    }
    if (env.NAVYA_LIVE_SEARCH === 'true') config.tools.push({ googleSearch: {} })
    if (opts.watch) config.proactivity = { proactiveAudio: true, proactiveVideo: true }
    config.sessionResumption = opts.resumeHandle ? { handle: opts.resumeHandle } : {}
    return {
      model: env.GEMINI_LIVE_MODEL || 'gemini-3.8-live',
      config,
      resumable: true,
    }
  }

  if (name === 'captions') {
    return {
      model: env.GEMINI_TRANSCRIBE_MODEL || 'gemini-3.5-transcribe-live',
      config: {
        responseModalities: ['TEXT'],
        inputAudioTranscription: {
          languageCodes: csv(env.NAVYA_CAPTION_LANGUAGES), // empty = auto-detect
        },
      },
      resumable: false,
    }
  }

  return null
}
