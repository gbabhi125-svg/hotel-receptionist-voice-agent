# Hotel Receptionist Voice Agent

A voice receptionist ("Ava") for Indian hotels and resorts. Tap once to call the front desk and talk normally, in English, Hindi or a mix of both. She answers in the language you use, takes a booking, deals with room problems, and stops talking when you cut in.

**[Live demo](https://hotel-receptionist-voice-agent.vercel.app)**

## What it does

- **Hands-free calls.** One connection stays open for the whole call. Turn detection, interruptions and hanging up on "bye" need no button presses.
- **English, Hindi and Hinglish in one call.** Listening handles switching mid-sentence, and one Indian voice (Cartesia Sonic 3.6, run through Deepgram) speaks all three. The transcript stays in English letters.
- **A language model runs the conversation.** It remembers the call, bargains politely without inventing discounts, and reads a booking back before confirming it.
- **Typing works too,** during a call or without one.
- **Six more Indian languages** for calls: Kannada, Tamil, Telugu, Marathi, Bengali and Gujarati. Malayalam and Punjabi use tap-to-talk with the browser's voice.

## How it works

| Part | Where |
|---|---|
| Interface, microphone capture, audio playback | `index.html` |
| Live call relay (WebSocket, page to server to Deepgram Voice Agent) | `api/call.mjs`, `api/_call.mjs` |
| Who Ava is and what she knows | `api/_receptionist.mjs` |
| Typed replies and their speech | `api/chat.mjs`, `api/say.mjs`, `api/tts.js` |
| Tap-to-talk transcription | `api/stt.mjs` |

The Deepgram key stays on the server. A call that drops or passes five minutes reconnects with its history.

## Running it

```bash
npm install
npx vercel dev
```

Set `DEEPGRAM_API_KEY` in the environment. The page needs microphone permission for calls.

## Current limits

- Rooms, prices and bookings are sample data. Nothing is sent to a real booking system.
- Names and numbers can be misheard, which is why bookings are read back first.

## Author

G B Abhilash, [GitHub](https://github.com/gbabhi125-svg)
