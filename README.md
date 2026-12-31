# Navya

Navya is a South African errand companion for blind and low-vision people who shop, travel, and navigate public places independently. It uses live voice, camera guidance, short researched place briefs, and one-photo assistance.

## Main journeys

### Grocery Run

Create a shopping list by typing or speaking one item at a time. The list stays on the device in `localStorage`. During live guidance, Navya can:

- distinguish products by brand, variant, size, flavour, and visible packaging text
- read South African shelf prices in Rand, including loyalty prices, multi-buy offers, and per-kilogram prices
- read expiry, use-by, and best-before dates
- give short hand-guide cues while the user reaches for an item
- identify South African notes and coins, count change, and read a till slip
- add, read, and tick list items through client-handled Live API tools

### Find a Place

Enter or speak a venue and destination, such as `Centurion Mall` and `Lovisa`. Navya first calls `/api/place-brief`, which uses Gemini with Google Search grounding to find likely levels, landmarks, entrances, information desks, and accessible lifts or entrances. The response includes source URLs and always warns that the information may be uncertain or outdated.

The brief becomes context for live camera guidance. The live agent verifies directory boards, signs, lift or escalator labels, level numbers, platforms, gates, and the final destination sign. If it cannot verify the route, it gives the user an exact question to ask staff or security.

### Quick Look

Take one picture to:

- describe the visible scene
- read visible text
- ask a follow-up question about the last picture

## Accessibility

- The home screen has three large, labelled choices.
- Interactive controls have large touch targets and visible keyboard focus.
- Status and error changes use live regions for TalkBack and VoiceOver.
- Important information is available as text and speech, not colour or animation alone.
- English is the default spoken and speech-recognition language.
- The former Live Captions and Sound Alerts components remain in the repository but are not linked from navigation.

## Low data mode

The live mission screen has a low data toggle stored in `localStorage`.

- Off: one camera frame per second, maximum 768 px.
- On: one camera frame every three seconds, maximum 512 px.
- Both modes send an immediate frame when the user speaks or taps a quick request.
- The session screen estimates megabytes sent by counting outgoing microphone, camera, and text payload bytes.

## Architecture

```text
Browser                                    Navya server                         Google
──────────────────────────────────         ───────────────────────────          ─────────────
Grocery Run / Find a Place ──live-token──▶ locked one-use token ──────────────▶ Gemini Live
             └──────────────── WebSocket with ephemeral token ───────────────▶ Gemini Live
Find a Place ───────────────place-brief──▶ grounded generateContent ─────────▶ Gemini + Search
Quick Look ─────────────────────vision───▶ image generateContent ─────────────▶ Gemini
```

The permanent `GEMINI_API_KEY` stays on the server. `/api/live-token` creates a one-use ephemeral token that locks the model, mission prompt, tools, and voice. Mission context is validated and capped at 6,000 characters on the server.

The server applies a 25-second timeout to Gemini HTTP calls. The browser applies a 30-second timeout to Navya API requests.

## Local setup

```bash
npm install
cp .env.example .env
# Add GEMINI_API_KEY to .env
npm run dev
```

Open `http://localhost:5173` in desktop Chrome first.

For a phone on the same Wi-Fi network, set `DEV_HTTPS=true` in `.env`, restart the server, open the HTTPS LAN URL printed by Vite, and accept the local certificate warning. Camera and microphone access require a secure context.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | Yes | Server-side Gemini key |
| `NAVYA_ACCESS_CODE` | Recommended after deployment | Shared code sent as `x-navya-access` |
| `GEMINI_LIVE_MODEL` | No | Grocery Run and Find a Place live model |
| `GEMINI_VISION_MODEL` | No | Quick Look and Google Search-grounded place briefs |
| `GEMINI_LIVE_API_VERSION` | No | API version for ephemeral tokens and Live |
| `NAVYA_VOICE` | No | Prebuilt live voice, default `Kore` |
| `NAVYA_SESSION_MINUTES` | No | Ephemeral token lifetime |
| `NAVYA_RATE_LIMIT_PER_MIN` | No | Best-effort per-instance API limit |
| `DEV_HTTPS` | No | Self-signed HTTPS for local phone testing |

`GEMINI_TRANSCRIBE_MODEL` and `NAVYA_CAPTION_LANGUAGES` remain available for the unlinked LiveCaptions component.

## API routes

- `GET /api/health`: server and model configuration status
- `POST /api/live-token`: accepts `{ agent: "guide", mission, context, watch, lowData }`
- `POST /api/vision`: Quick Look image analysis
- `POST /api/place-brief`: accepts `{ venue, destination }` and returns `{ text, sources }`

Authenticated POST routes use the optional `x-navya-access` header and a best-effort per-IP rate limit.

## Safety

Navya is an aid. It does not replace a white cane, guide dog, sighted guide, verified venue information, or staff assistance. It must never decide that a road is safe to cross.

## Deploy to Vercel

1. Import the repository into Vercel.
2. Add `GEMINI_API_KEY` and, for a shared deployment, `NAVYA_ACCESS_CODE`.
3. Deploy and test camera, microphone, Quick Look, place briefs, and both live missions on the target phone.

## Creator

Nungo Tshidzumba
