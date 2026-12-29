# Sini, Hotel Receptionist Voice Agent

Sini is a voice receptionist for Indian hotels and resorts. Tap once on the website, or ring a real phone number, then just talk. She speaks the guest's language, English or Hindi, takes bookings, handles room problems, and stops talking when you cut in.

**[Live demo](https://hotel-receptionist-voice-agent.vercel.app)** | **[How it works and what a call costs](https://hotel-receptionist-voice-agent.vercel.app/how.html)**

## What it does

- **Hands-free calls.** One connection stays open for the whole call. Turn-taking, interruptions and hanging up on "bye" need no button presses.
- **The guest's language, all the way through.** A call in Hindi stays in Hindi, even when the guest answers "Deluxe", "two nights" or "yes". It moves to English when they ask something in English, or ask for English. The code follows the language and hands her a fresh set of instructions when it changes, because left to decide for herself she drifted back to English after short answers. The transcript stays in English letters.
- **An Indian voice.** Her usual one is from Google's library of Indian voices and speaks both languages, on calls and for typed questions. The website keeps one voice for the whole visit. Seven more are in Settings.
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
  A[Guest's browser<br/>mic and speaker] <-->|one WebSocket| B[Relay on Vercel<br/>holds the API keys]
  P[Guest's phone] <-->|Exotel or Vobiz| B
  B <--> C[Gemini Live 1<br/>hears, thinks and speaks]
  B -.->|if it is busy, same voice| E[Gemini 3.8 Live]
  B -.->|if Google can't take the call| D[Deepgram Voice Agent<br/>Nova-3, Gemini 3.5 Flash-Lite,<br/>Cartesia Sonic 3.6]
```

- **One model for English and Hindi calls.** Gemini Live 1 works on the sound itself: it hears the guest, answers in speech, and notices when they cut in.
- **Backups that need nobody.** If Gemini Live 1 refuses a call, Gemini 3.8 Live takes it in the same voice. If that refuses too, the call carries on with Deepgram, Gemini 3.5 Flash-Lite and Cartesia Sonic 3.6. Other languages and the other voices always use this.
- **The language is held by code.** When the guest changes language, she moves to a fresh connection with instructions for it and the call so far in writing, in a quiet moment. The last second of sound is replayed to it, so no word is lost.
- **Cheaper memory.** Google charges for the whole call again with every reply, and past speech costs far more as sound than as text. With `GEMINI_PAID` set, she makes the same move every few replies, which keeps the history in text.

The keys stay on the server. A call that drops in the middle is picked up again where it was.

| Part | Where |
|---|---|
| Interface, microphone capture, audio playback | `index.html` |
| Live call relay | `api/call.mjs`, `api/_call.mjs` |
| Gemini Live: one call, its memory, its cost | `api/_live.mjs` |
| Sound for phone lines | `api/_sound.js` |
| Phone number line | `api/_phone.mjs`, with `api/exotel.mjs` and `api/phone.mjs` (Vobiz) |
| Who Sini is, what she knows, how she talks | `api/_receptionist.mjs` |
| Voices | `api/_voices.js` |
| Which language the call is in, prices in English and Hindi words | `api/_words.js` |
| Typed replies and their speech | `api/chat.mjs`, `api/say.mjs`, `api/tts.js` |
| Tap-to-talk transcription | `api/stt.mjs` |

## Response time and cost

| Measure | Gemini Live 1 | Backup |
|---|---|---|
| Middle reply time | about 0.8 s, 26 replies | about 1.2 s, 19 replies |
| Stops after the guest cuts in | about 0.3 s, 5 times | about 0.9 s |
| Cost a minute, without the phone line | about ₹2.80 | about ₹7 |

Measured on 29 December 2026 on test calls to the live phone address, with a synthetic guest speaking English, Hindi and a mix. With people talking behind the guest, replies after an interruption took about 2 seconds. Each call logs its own cost from Google's token counts. [How the cost is worked out](https://hotel-receptionist-voice-agent.vercel.app/how.html).

## Running it

```bash
npm install
npx vercel dev
```

| Variable | What it's for |
|---|---|
| `GEMINI_API_KEY` | Calls in English and Hindi. Without it every call uses the backup |
| `DEEPGRAM_API_KEY` | The backup, and the other languages |
| `GEMINI_PAID` | Set to 1 on Google's paid plan to keep the call's memory in text |
| `LIVE_VOICE` | Another voice from Google's library |
| `LIVE_OFF` | Set to 1 to put every call on the backup |

The page needs microphone permission for calls.

### Putting her on a phone number

1. In Exotel's App Bazaar, create a flow with **Voicebot**, then **Hangup** after it.
2. Set the Voicebot URL to `wss://<site>/api/exotel`.
3. Under ExoPhones, assign that flow to your number.

`PHONE_HOTEL` sets the hotel name she answers with.

## Current limits

- The demo runs on Google's free plan, which allows a small number of calls a day. After that Gemini 3.8 Live answers in the same voice, and when that runs out too, the last backup answers in a different one.
- Rooms, prices, hotel rules and bookings are sample data. Nothing is sent to a real booking system.
- The phone line isn't always on. It is a trial number, so the website is the way to try her.
- Names and numbers can be misheard, which is why bookings are read back first.
- Typed and quick questions outside a call can take 1 to 2.5 seconds to start speaking.

## Author

G B Abhilash, [GitHub](https://github.com/gbabhi125-svg)
