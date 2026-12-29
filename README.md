# Sini, Hotel Receptionist Voice Agent

Sini is a voice receptionist for Indian hotels and resorts. Tap once on the website, or ring a real phone number, then just talk. She speaks the guest's language, English or Hindi, takes bookings, handles room problems, and stops talking when you cut in.

**[Live demo](https://hotel-receptionist-voice-agent.vercel.app)** | **[How it works and what a call costs](https://hotel-receptionist-voice-agent.vercel.app/how.html)**

## What it does

- **Hands-free calls.** One connection stays open for the whole call. Turn-taking, interruptions and hanging up on "bye" need no button presses.
- **The guest's language, all the way through.** A call in Hindi stays in Hindi, even when the guest answers "Deluxe", "two nights" or "yes". It moves to English when they ask something in English, or ask for English. The code follows the language and hands her a fresh set of instructions when it changes, because left to decide for herself she drifted back to English after short answers. The transcript stays in English letters.
- **An Indian voice.** Her usual one is Neeta, an Indian voice from Murf that moves between Hindi and English inside a sentence, on calls and for typed questions. Others are in Settings.
- **You can talk over her.** A browser turns the microphone down while its speaker is playing, so an interruption arrives faint. The page learns how much of her own voice leaks back and treats anything above that as the guest, so she stops and listens. It also measures how noisy the place is, so a crowd doesn't keep turning her volume down.
- **Fast Hindi.** The listener knows hotel words in both languages. If she isn't sure, she asks instead of guessing.
- **Front desk rules.** She politely refuses to cut the rate, reads a booking back before confirming it, and says she'll check when she doesn't know something.
- **Nothing said unchecked.** Before a sentence is spoken, code compares every price, date, time, phone number and facility in it with the hotel's facts and with what the guest said. A wrong one is written again, and the guest never hears it.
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
  B --> C[Deepgram Nova-3<br/>hears]
  C --> G[Gemini 3.5 Flash-Lite<br/>thinks]
  G --> F[Fact check<br/>our code]
  F --> V[Murf Falcon 2.1, Neeta<br/>speaks]
  V --> B
  B -.->|if a part can't go on| D[Deepgram Voice Agent<br/>in a backup voice]
```

- **Separate parts for English and Hindi calls.** Each is paid for only while it is used and can be changed on its own. The first sentence of a reply is spoken while the rest is still being written.
- **A backup that needs nobody.** If one of the parts fails or its allowance runs out, the same call carries on through Deepgram's Voice Agent, in a different voice. Other languages and the other voices always use this.
- **The language is held by code.** When the guest changes language, her instructions are swapped in the middle of the call, so a short answer in the other language doesn't pull her back.
- **A slow answer is chased.** If the language model hasn't begun to answer in 350 ms a second one is asked, and the first to begin is used. The voice is asked again after 700 ms.
- **Gemini Live 1 is still there** as another engine (`USUAL_VOICE=live`), one model that hears and speaks by itself.

The keys stay on the server. A call that drops in the middle is picked up again where it was.

| Part | Where |
|---|---|
| Interface, microphone capture, audio playback | `index.html` |
| Live call relay | `api/call.mjs`, `api/_call.mjs` |
| One call on separate parts: hearing, thinking, speaking, cost | `api/_own.mjs` |
| The fact check | `api/_facts.mjs` |
| One call on Gemini Live | `api/_live.mjs` |
| Sound for phone lines | `api/_sound.js` |
| Phone number line | `api/_phone.mjs`, with `api/exotel.mjs` and `api/phone.mjs` (Vobiz) |
| Who Sini is, what she knows, how she talks | `api/_receptionist.mjs` |
| Voices | `api/_voices.js` |
| Which language the call is in, prices in English and Hindi words | `api/_words.js` |
| Typed replies and their speech | `api/chat.mjs`, `api/say.mjs`, `api/tts.js` |
| Tap-to-talk transcription | `api/stt.mjs` |

## Response time and cost

| Measure | Now | Gemini Live 1 | Backup |
|---|---|---|---|
| Middle reply time | about 1.5 s, 21 replies | about 0.8 s, 26 replies | about 1.2 s, 19 replies |
| Stops after the guest cuts in | about 0.8 s, once | about 0.3 s, 5 times | about 0.9 s |
| Cost a minute, without the phone line | about ₹1.90 | about ₹2.80 | about ₹7 |

Reply times were measured on 29 December 2026 on test calls to the live phone address, with a synthetic guest speaking English, Hindi and a mix. The cost is from a real conversation of 3 minutes 42 seconds. Each call logs its own cost. [How the cost is worked out](https://hotel-receptionist-voice-agent.vercel.app/how.html).

## Running it

```bash
npm install
npx vercel dev
```

| Variable | What it's for |
|---|---|
| `DEEPGRAM_API_KEY` | Hearing the guest, the backup, and the other languages |
| `GEMINI_API_KEY` | Thinking of the replies |
| `MURF_API_KEY` | Her voice |
| `USUAL_VOICE` | Set to `live` to use Gemini Live 1 instead of separate parts |

The page needs microphone permission for calls.

### Putting her on a phone number

1. In Exotel's App Bazaar, create a flow with **Voicebot**, then **Hangup** after it.
2. Set the Voicebot URL to `wss://<site>/api/exotel`.
3. Under ExoPhones, assign that flow to your number.

`PHONE_HOTEL` sets the hotel name she answers with.

## Current limits

- The demo runs on free plans with limits. When one runs out, the backup carries on in a different voice. It is best with one call at a time.
- If someone talks loudly right next to the guest, she can take their words as the guest's.
- Rooms, prices, hotel rules and bookings are sample data. Nothing is sent to a real booking system.
- The phone line isn't always on. It is a trial number, so the website is the way to try her.
- Names and numbers can be misheard, which is why bookings are read back first.
- Typed and quick questions outside a call can take 1 to 2.5 seconds to start speaking.

## Author

G B Abhilash, [GitHub](https://github.com/gbabhi125-svg)
