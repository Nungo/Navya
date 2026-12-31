# Navya manual test checklist

Use a phone when possible. Allow camera and microphone access. Keep your API key private.

## Before testing

- Start Navya with `npm run dev`.
- Open the address shown by Vite.
- Check `/api/health` reports `hasApiKey: true`.
- On a phone, use HTTPS and accept the local certificate warning.

## Quick Look

- Open **Quick Look**. The camera should start without page overflow.
- Tap **Describe**. A spoken description and answer sheet should appear.
- Tap **Read text** while pointing at a label or receipt. Visible text should be read in order.
- Tap **Hear again**. The same answer should play again.
- Ask one voice question and one typed question about the picture.
- Change the speech speed in Settings and repeat the test.

**Pass:** The camera, both actions, speech, follow-up questions, and Close control all work. Errors appear as a readable banner instead of hanging.

## Grocery Run

- Add one item by voice and another by typing.
- Reload the page. The list should still be there.
- Tap a list row. That item should be removed.
- Start shopping with a list, then repeat with an empty list.
- Ask Navya to add an item, read the list, and mark an item found.
- Test **What’s this?**, **Read price**, and **Read date**.
- Open the List and Conversation sections during the live session.
- Test Mute, Watch mode, camera switching, and End.

**Pass:** The list stays in sync, live guidance responds, controls remain reachable, and End releases the camera and microphone.

## Find a Place

- Enter a venue under **Where?** and a destination under **Looking for?**.
- Check the directions button stays disabled until both fields are filled.
- Use each microphone button to enter the same information by voice.
- Get a directions brief. It should be shown and spoken.
- Open Sources and test **Hear again**.
- Start guiding and test all three quick actions.
- Test Mute, Watch mode, camera switching, and End.

**Pass:** The brief includes an uncertainty warning, sources open, and live guidance starts with the brief as context.

## Settings

- Set Theme to **Match my phone**. Change the phone’s appearance and reopen Navya.
- Select **Dark**, then **Light**. Each choice should remain after a reload.
- Confirm the light theme uses a pale sky-blue background.
- Turn Low data mode on and off.
- Change Quick Look speech speed.
- Save an access code, then test Show and Hide.
- Replay the welcome screen.

**Pass:** Every setting is announced, saved, and restored. The selected theme appears before the page content, without a colour flash.

## TalkBack and VoiceOver

Test Android with TalkBack and iPhone with VoiceOver.

- Move through Home in swipe order. The three missions should be clear and separate.
- Open every screen. Its heading should be announced first.
- Check every button, switch, field, and theme choice has a clear name and state.
- Confirm Low data and Watch mode announce On or Off.
- Confirm the theme control announces one selected option.
- Trigger an ordinary status update and a hazard warning.
- Use the Grocery list and Quick Look answer sheet without looking at the screen.

**Pass:** Focus follows the visual order, controls announce their purpose and state, status messages are polite, and hazards interrupt as urgent alerts.

## Common errors

- **429 or “Too many requests”**: The Gemini free-tier limit was reached. Wait for the quota window to reset, reduce testing, or use a billed project. This usually is not an app bug.
- **Timeout after 25 or 30 seconds**: Google or the network did not answer in time. Check the connection and terminal log, then try again.
- **Model not found or model unavailable**: The configured model name is unavailable for that account, region, or API tier. Check current Gemini model names and update the matching environment variable.
- **Access code required**: The saved code does not match `NAVYA_ACCESS_CODE`. Enter the correct code in Settings.
- **Camera or microphone denied**: Allow permission in browser settings. On a phone, confirm the page uses HTTPS.
- **Browser caption fallback appears**: The hidden captions feature could not start Gemini Live. This does not affect the three main Navya missions.
