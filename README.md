# Navya

**A live AI guide for blind, low-vision, Deaf and hard-of-hearing people.**
(Formerly AccessiBridge, built for the Gemini 3 Global Hackathon, Feb 2026.)

Navya has two sides:

### Visual
- **Live Guide** (live agent): a real-time voice conversation with Gemini 3.8 Live that watches through the phone camera at one frame per second. You talk to it naturally, interrupt it, and ask "what's in front of me?", "read this", "is the path clear?". It gives clock-face directions, reads text, and **vibrates and flashes the phone** for hazards through a tool call.
  - **Watch mode**: Navya stays quiet and only speaks up when something changes (steps, doors, obstacles). It's proactive, so it costs more.
- **Snapshot**: one-tap photo analysis (describe, read text, path check) with follow-up questions. It's cheaper and works in any browser.

### Hearing
- **Live Captions** (live agent): real-time captions from Gemini 3.5 Transcribe Live. It works in any browser, detects language automatically, and falls back to the browser's own speech recognition if the server is down.
- **Sound Alerts**: on-device sound recognition with Google's YAMNet model (alarms, doorbells, knocking, babies crying, dogs, car horns, glass breaking and more). The phone flashes and vibrates by urgency. It's free and private, and audio never leaves the phone.

## How it fits together

```
Browser (React + Vite)                   Your server (/api, Vercel functions)        Google
─────────────────────                    ───────────────────────────────────        ──────
Live Guide / Captions ──POST /api/live-token──▶ creates a 1-use ephemeral token ──▶ Gemini API
        │                                       with model + prompt + tools LOCKED
        └──────── WebSocket (token) ────────────────────────────────────────────▶ Gemini Live
Snapshot ─────────POST /api/vision──────────▶ calls Gemini with the real key ────▶ Gemini API
Sound Alerts: runs fully in the browser (MediaPipe + YAMNet)
```

The real `GEMINI_API_KEY` only ever lives on the server. The browser gets short-lived tokens that work only for the Live model and system prompt the server chose.

## Setup

```bash
npm install
cp .env.example .env        # then paste your GEMINI_API_KEY
npm run dev                 # http://localhost:5173
```

The dev server serves `/api/*` itself using `.env`, so you don't need the Vercel CLI locally.

**Testing on your phone:** camera and mic need HTTPS. Set `DEV_HTTPS=true` in `.env`, run `npm run dev`, and open the `https://<your-LAN-IP>:5173` address it prints. Accept the certificate warning.

### Environment variables

| Variable | Required | What it does |
|---|---|---|
| `GEMINI_API_KEY` | ✅ | From [Google AI Studio](https://aistudio.google.com/apikey). Enable billing for production. |
| `NAVYA_ACCESS_CODE` | Recommended in prod | Shared passcode. The app asks for it once and stores it on the device. |
| `GEMINI_LIVE_MODEL` | | Live Guide model (default `gemini-3.8-live`) |
| `GEMINI_TRANSCRIBE_MODEL` | | Captions model (default `gemini-3.5-transcribe-live`) |
| `GEMINI_VISION_MODEL` | | Snapshot model (default `gemini-3.5-flash`) |
| `GEMINI_LIVE_API_VERSION` | | `v1alpha` (what the SDK expects for ephemeral tokens) |
| `NAVYA_VOICE` | | Live Guide voice (default `Kore`) |
| `NAVYA_LIVE_SEARCH` | | `true` lets the guide use Google Search |
| `NAVYA_SESSION_MINUTES` | | Live token lifetime (default 30) |
| `NAVYA_CAPTION_LANGUAGES` | | Language hints, e.g. `en-ZA,zu-ZA,af-ZA` (empty = auto) |
| `NAVYA_RATE_LIMIT_PER_MIN` | | Per-IP request limit (default 20) |
| `DEV_HTTPS` | | `true` gives a self-signed HTTPS dev server for phone testing |

### Deploy to Vercel

1. Import the repo into Vercel. It auto-detects Vite, and the `api/` folder becomes serverless functions.
2. Add `GEMINI_API_KEY` and `NAVYA_ACCESS_CODE` under Settings → Environment Variables.
3. Deploy. Open it on your phone and allow camera and mic.

## Rough costs (Gemini paid tier, Nov 2026)

- **Live Guide**: list prices are about $0.005/min audio in, $0.018/min audio out and $0.002/min video in. The Live API re-bills the session context every turn, so expect roughly **$0.03–0.07 per minute** of real use. Context compression is enabled to keep this down. Watch mode costs more.
- **Live Captions**: about $0.005/min.
- **Snapshot**: fractions of a cent per photo.
- **Sound Alerts**: free (on-device).

Set a budget alert in Google Cloud billing before sharing the link.

## Project structure

```
api/                 Vercel functions (thin wrappers)
server/agents.js     Live agent definitions: prompts, tools, voice, models
server/handlers.js   Token minting, vision proxy, access code, rate limit
src/lib/liveAgent.js Live session: tokens, tool calls, resumption, reconnects
src/lib/audio.js     16 kHz mic capture (AudioWorklet) + 24 kHz playback
src/lib/soundClassifier.js  YAMNet sound recognition
src/components/      LiveGuide, SnapshotAssist, LiveCaptions, SoundAlerts
public/worklets/     PCM capture worklet
```

## Safety note

Navya is an aid. It doesn't replace a white cane, a guide dog, a sighted guide or a smoke alarm. The model can be wrong, and the app says so.

## Creator

Nungo Tshidzumba
