# Hotel Receptionist Voice Agent (Demo)

A self-contained, single-page demo of an AI voice receptionist ("Ava") for a
fictional hotel/resort ("Aurora Bay Resort"), built as an internship take-home
demo.

## What it does
- Voice in/out using the browser's Web Speech API (SpeechRecognition +
  SpeechSynthesis) — click the mic and talk, or type instead.
- Handles common front-desk intents: room bookings (multi-turn flow), rates,
  check-in/out times, amenities (pool, gym, spa, dining, Wi-Fi, parking,
  shuttle, pets), cancellation policy, wake-up calls, complaints with
  escalation, and handoff to a "human" agent.
- Pure client-side JS — no backend, no API keys, nothing to configure.

## Running it
Just open `index.html` in Chrome or Edge (best Web Speech API support), or
serve the folder with any static file server:

```bash
npx serve .
```

## Notes
This is a scripted/rule-based conversational demo, not an LLM-backed agent.
The intent-matching logic lives entirely in `index.html`'s `<script>` block,
so swapping in a real LLM call (e.g. an API request per turn) is the natural
next step for production use.
