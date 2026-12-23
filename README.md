# Hotel Receptionist Voice Agent

Ava is a voice receptionist for Indian hotels and resorts. Tap once to call the front desk, then just talk. She answers in English, switches to Hindi when the guest speaks Hindi, takes bookings, handles room problems, and stops talking when you cut in.

**[Live demo](https://hotel-receptionist-voice-agent.vercel.app)**

## What it does

- **Hands-free calls.** One connection stays open for the whole call. Turn-taking, interruptions and hanging up on "bye" need no button presses.
- **English by default, Hindi when asked.** She replies in the language of the guest's last question and switches back just as easily. A "namaste" or "acha" in an English sentence doesn't flip her into Hindi. The transcript stays in English letters.
- **An Indian voice.** Five to choose from in Settings, each speaking both languages. English and Hindi are each spoken in their own mode, switched mid-call.
- **You can talk over her.** A browser turns the microphone down while its speaker is playing, so an interruption arrives faint. The page learns how much of her own voice leaks back and treats anything above that as the guest, so she stops and listens.
- **Front desk rules.** She politely refuses to cut the rate, reads a booking back before confirming it, and says she'll check when she doesn't know something.
- **Knows the time.** What's open right now is worked out in code and handed to her, because a language model can't tell the time.
- **Her voice arrives untouched.** It plays at the rate it is made at, so the browser doesn't stretch and dull it. On Android, using the browser's echo cancelling switches the whole phone to call audio, so there the page takes the raw microphone and cancels the echo itself with WebRTC's AEC3 in WebAssembly. The phone stays in full media sound during a call.
- **Typing works too,** during a call or without one.
- **Six more languages for calls:** Kannada, Tamil, Telugu, Marathi, Bengali and Gujarati. Malayalam and Punjabi use tap-to-talk with the browser's voice.

## How a call works

```mermaid
flowchart LR
  A[Guest's browser<br/>mic and speaker] <-->|one WebSocket| B[Relay on Vercel<br/>holds the API key]
  B <--> C[Deepgram Voice Agent]
  C --- D[Listens<br/>Deepgram Flux multilingual]
  C --- E[Thinks<br/>Gemini 3.5 Flash-Lite]
  C --- F[Speaks<br/>Cartesia Sonic 3.6]
```

- **Listening:** Deepgram Flux multilingual, which also decides when the guest has finished speaking
- **Thinking:** Gemini 3.5 Flash-Lite
- **Speaking:** Cartesia Sonic 3.6

All three models run through Deepgram, so one key covers them. The key stays on the server. A call that drops or reaches the time limit reconnects with its history.

| Part | Where |
|---|---|
| Interface, microphone capture, audio playback | `index.html` |
| Echo cancelling for Android calls | `echo/` |
| Live call relay | `api/call.mjs`, `api/_call.mjs` |
| Who Ava is, what she knows, how she talks | `api/_receptionist.mjs` |
| Voices | `api/_voices.js` |
| Language check, and numbers spelled out for speech | `api/_words.js` |
| Typed replies and their speech | `api/chat.mjs`, `api/say.mjs`, `api/tts.js` |
| Tap-to-talk transcription | `api/stt.mjs` |

## Response time

| Measure | Result |
|---|---|
| Median reply | about 0.8 s |
| Replies under 1 s | 44 of 58 (76%) |
| Slowest reply | 2.1 s |

Time is from the end of the guest's speech to Ava's first audio, over 58 turns in eight scripted calls on 23 December 2026, in English, Hindi and a mix. The guest was a synthetic voice and the timing was taken on the server, so a real phone adds its own network delay.

In a separate check, a simulated guest talked over her seven times, at normal and faint levels, with some of her voice leaking back into the microphone. She stopped all seven times, 0.35 to 0.8 seconds after the guest began, and never stopped without reason.

## Running it

```bash
npm install
npx vercel dev
```

Set `DEEPGRAM_API_KEY` in the environment. The page needs microphone permission for calls.

## Current limits

- Rooms, prices and bookings are sample data. Nothing is sent to a real booking system.
- Names and numbers can be misheard, which is why bookings are read back first.
- Typed and quick questions outside a call can take 1 to 2.5 seconds to start speaking.

## Author

G B Abhilash, [GitHub](https://github.com/gbabhi125-svg)
