# Sini, Hotel Receptionist Voice Agent

Sini is a voice receptionist for Indian hotels and resorts. Tap once on the website, or ring a real phone number, then just talk. She speaks the guest's language, English or Hindi, takes bookings, handles room problems, and stops talking when you cut in.

**[Live demo](https://hotel-receptionist-voice-agent.vercel.app)**

## What it does

- **Hands-free calls.** One connection stays open for the whole call. Turn-taking, interruptions and hanging up on "bye" need no button presses.
- **The guest's language, all the way through.** A call in Hindi stays in Hindi, even when the guest answers "Deluxe", "two nights" or "yes". It moves to English when they ask something in English, or ask for English. The code follows the language and hands her a fresh set of instructions when it changes, because left to decide for herself she drifted back to English after short answers. The transcript stays in English letters.
- **An Indian voice.** Seven to choose from in Settings, each speaking both languages. They run in Hindi mode throughout, which keeps the Indian accent in English.
- **You can talk over her.** A browser turns the microphone down while its speaker is playing, so an interruption arrives faint. The page learns how much of her own voice leaks back and treats anything above that as the guest, so she stops and listens. It also measures how noisy the place is, so a crowd doesn't keep turning her volume down.
- **Fast Hindi and noisy places.** The listener knows hotel words in both languages and follows the guest when other people are talking nearby. If she still isn't sure, she asks instead of guessing.
- **Front desk rules.** She politely refuses to cut the rate, reads a booking back before confirming it, and says she'll check when she doesn't know something.
- **Sums and dates worked out in code.** Room totals with GST, two-room prices, tomorrow's date and what's open right now are handed to her in words, in both languages, because a language model gets them wrong.
- **Her voice arrives untouched.** It plays through its own 24 kHz output, the rate it is made at, so the browser doesn't stretch and dull it.
- **A real phone number.** The same receptionist can answer an Indian phone number, through Exotel (a Voicebot applet pointing at `wss://<site>/api/exotel`) or Vobiz (the number's answer URL pointing at `https://<site>/api/phone`). Calls run up to five minutes. First live calls through Exotel were on 25 December 2026.
- **Typing works too,** during a call or without one.
- **Six more languages for calls:** Kannada, Tamil, Telugu, Marathi, Bengali and Gujarati. Malayalam and Punjabi use tap-to-talk with the browser's voice.

## How a call works

```mermaid
flowchart LR
  A[Guest's browser<br/>mic and speaker] <-->|one WebSocket| B[Relay on Vercel<br/>holds the API key]
  P[Guest's phone] <-->|Exotel or Vobiz| B
  B <--> C[Deepgram Voice Agent]
  C --- D[Listens<br/>Deepgram Nova-3, Hindi and English]
  C --- E[Thinks<br/>Gemini 3.5 Flash-Lite]
  C --- F[Speaks<br/>Cartesia Sonic 3.6]
```

- **Listening:** Deepgram Nova-3 in Hindi mode, which also understands English. In a test of ten fast guest lines with people talking nearby, it let her answer all ten, against two with Flux multilingual
- **Thinking:** Gemini 3.5 Flash-Lite
- **Speaking:** Cartesia Sonic 3.6

All three models run through Deepgram, so one key covers them. The key stays on the server. A call that drops or reaches the time limit reconnects with its history.

| Part | Where |
|---|---|
| Interface, microphone capture, audio playback | `index.html` |
| Live call relay | `api/call.mjs`, `api/_call.mjs` |
| Phone number line | `api/_phone.mjs`, with `api/exotel.mjs` and `api/phone.mjs` (Vobiz) |
| Who Sini is, what she knows, how she talks | `api/_receptionist.mjs` |
| Voices | `api/_voices.js` |
| Which language the call is in, prices in English and Hindi words | `api/_words.js` |
| Typed replies and their speech | `api/chat.mjs`, `api/say.mjs`, `api/tts.js` |
| Tap-to-talk transcription | `api/stt.mjs` |

## Response time

| Measure | Result |
|---|---|
| Median reply in a quiet place | about 1.1 s, 19 turns |
| Median reply with people talking nearby | about 2.3 s, 10 turns |

Time is from the end of the guest's speech to Sini's first audio, on 24 December 2026, in English, Hindi and a mix. The guest was a synthetic voice, sped up for the Hindi lines, and the timing was taken on the server, so a real phone adds its own network delay.

When a guest talks over her, the page lowers her voice within about 0.2 seconds. In ten test calls the service then recognised the guest and stopped her 0.7 to 1.9 seconds after they began.

## Running it

```bash
npm install
npx vercel dev
```

Set `DEEPGRAM_API_KEY` in the environment. The page needs microphone permission for calls. 
### Putting her on a phone number

1. In Exotel's App Bazaar, create a flow with **Voicebot**, then **Hangup** after it.
2. Set the Voicebot URL to `wss://<site>/api/exotel`.
3. Under ExoPhones, assign that flow to your number.

`PHONE_HOTEL` sets the hotel name she answers with.

## Current limits

- Rooms, prices, hotel rules and bookings are sample data. Nothing is sent to a real booking system.
- The phone line isn't always on. It is a trial number, so the website is the way to try her.
- Names and numbers can be misheard, which is why bookings are read back first.
- Typed and quick questions outside a call can take 1 to 2.5 seconds to start speaking.

## Author

G B Abhilash, [GitHub](https://github.com/gbabhi125-svg)
