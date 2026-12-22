# Hotel Receptionist Voice Agent

A browser based voice receptionist ("Ava") for Indian hotels and resorts. Speak or type a question and she answers out loud, takes a booking, or logs a complaint.

**[Live demo](https://hotel-receptionist-voice-agent.vercel.app)**

## What it does

- **Voice in and out.** Speech recognition uses the browser's Web Speech API. Replies are spoken with Deepgram Flux neural voices, falling back to the browser's own voice when a cloud voice is not available.
- **Front desk flows.** Multi step room booking, complaints with a room number, and handoff to a person.
- **Common questions.** Rates, check in and check out, dining, pool, spa, Wi-Fi, parking, airport pickup, pets, ID documents, cancellation, accessibility and more.
- **Hotel or resort.** Changing the property type swaps the rooms, prices in rupees and the relevant answers.
- **Ten languages in the menu.** English plus nine Indian languages for the main prompts and booking replies.

## How it works

| Part | Where |
|---|---|
| Interface, intent matching, booking and complaint state machine | `index.html` |
| Streaming text to speech proxy (Vercel Edge function) | `api/tts.js` |

The Deepgram key stays on the server. The Edge function streams audio straight through, so playback starts before the full reply has been synthesised.

## Running it

```bash
npm i -g vercel
vercel dev
```

Set `DEEPGRAM_API_KEY` in the environment for the neural voices. Without it the page still works and uses the browser voice. Chrome or Edge is recommended for the microphone.

## Current limits

- Intent matching is rule based, not a language model, and its keywords are English. Detailed FAQ answers are also in English.
- Deepgram has no Malayalam or Punjabi voice, so those two use the browser voice.
- Property data and bookings are sample data. Nothing is sent to a real booking system.

## Author

G B Abhilash, [GitHub](https://github.com/gbabhi125-svg)
