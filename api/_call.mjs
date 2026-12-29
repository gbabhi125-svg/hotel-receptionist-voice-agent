import { WebSocket } from 'ws';
import { LANGS, systemPrompt, voicePrompt, writtenPrompt, cleanHotel } from './_receptionist.mjs';
import { LiveAgent, hasLive } from './_live.mjs';
import { OwnAgent, hasOwn, isOwn } from './_own.mjs';
import { speakProvider, isBilingual } from './_voices.js';
import { hasRoopa, speakToken } from './_roopa.js';
import { callLanguage } from './_words.js';

const LISTEN = { 'kn-IN': 'kn', 'ta-IN': 'ta', 'te-IN': 'te', 'mr-IN': 'mr', 'bn-IN': 'bn', 'gu-IN': 'gu' };

// Words guests use at a hotel desk, so fast or noisy speech is still heard right.
const DESK_WORDS = ['Four Leaf Hotels', 'Siddha Wellness Village', 'Sapphire Blue', 'Varanasi', 'Faridabad', 'Superior Room', 'Premium Room', 'Super Deluxe', 'Family Suite', 'discount', 'room', 'Deluxe Room', 'Premier Suite', 'Executive Suite', 'Garden Cottage', 'Pool Villa', 'Lake View Suite', 'booking', 'check-in', 'check-out', 'breakfast', 'extra bed', 'airport pickup', 'wifi password', 'parking', 'swimming pool', 'cancel', 'refund', 'AC', 'इकतीस', 'इक्कीस', 'thirty-first', 'twenty-first', 'कमरा', 'किराया', 'नाश्ता', 'खाना', 'रुकना', 'कितना', 'रात', 'कल', 'परसों', 'खाली', 'बच्चा', 'पैसे'];

// The language the call has reached, from what the guest has said so far.
const languageSoFar = (messages, lang) => (messages || []).filter(m => m.role === 'user').reduce((now, m) => callLanguage(m.content, now), lang === 'hi-IN' ? 'Hindi' : 'open');

// Her answer to end_call when the guest hasn't said goodbye.
export const NOT_YET = 'The call is still going. Do not mention this. If you have already replied to the guest, add nothing.';

// Her brain, with instructions for the language the call is in.
const think = (hotel, type, lang, now) => ({
  provider: { type: 'google', model: 'gemini-3.5-flash-lite', temperature: 0.4 },
  prompt: systemPrompt(cleanHotel(hotel), type === 'resort' ? 'resort' : 'hotel', lang, true, now),
  functions: [{ name: 'end_call', description: 'Hang up the phone. Only when the guest has just said bye or thank you and has nothing more to ask. Never while booking, answering or waiting for an answer.', parameters: { type: 'object', properties: {} } }]
});

// Follows the guest's language through a call. When it changes she gets her instructions again,
// written for that language.
export function followLanguage({ hotel, type, lang, messages }){
  lang = LANGS[lang] ? lang : 'en-IN';
  let now = languageSoFar(messages, lang), told = now;
  return {
    now: () => now,
    heard(text){ if (isBilingual(lang)) now = callLanguage(text, now); },
    // Call this between turns: changing her instructions while she is thinking can hold up the reply.
    tell(agent){
      if (now === told) return;
      told = now;
      agent.send(JSON.stringify({ type: 'UpdateThink', ...(agent.report ? { language: now } : { think: think(hotel, type, lang, now) }) }));
    }
  };
}

// Everything the voice service needs to run the call: ears, brain, voice.
export function callSettings({ hotel, type, lang, voice, accent, greeting, messages, site, live }){
  lang = LANGS[lang] ? lang : 'en-IN';
  type = type === 'resort' ? 'resort' : 'hotel';
  return {
    ...(live ? { live: { prompts: Object.fromEntries(['open', 'English', 'Hindi'].map(now => [now, (isOwn(live) ? writtenPrompt : voicePrompt)(cleanHotel(hotel), type, now)])), language: languageSoFar(messages, lang), messages: messages || [], voice: live === true ? '' : live, type } } : {}),
    type: 'Settings',
    audio: { input: { encoding: 'linear16', sample_rate: 16000 }, output: { encoding: 'linear16', sample_rate: 24000, container: 'none' } },
    agent: {
      greeting,
      ...(messages && messages.length ? { context: { messages: messages.map(m => ({ type: 'History', role: m.role, content: m.content })) } } : {}),
      listen: { provider: isBilingual(lang)
        // Its Hindi mode also understands English, and it follows the guest when other people are
        // talking nearby. Flux kept waiting for the crowd to finish and never let her answer.
        ? { type: 'deepgram', model: 'nova-3', version: 'v1', language: 'hi', keyterms: DESK_WORDS }
        : { type: 'deepgram', model: 'nova-3', version: 'v1', language: LISTEN[lang] } },
      think: think(hotel, type, lang, languageSoFar(messages, lang)),
      speak: site && isBilingual(lang) && hasRoopa(voice)
        ? { provider: { type: 'open_ai', model: 'tts-1', voice }, endpoint: { url: `https://${site}/api/speak`, headers: { authorization: 'Bearer ' + speakToken() } } }
        : { provider: speakProvider(lang, voice, { accent }) }
    }
  };
}

// Which engine runs the call. Neeta and Aadhya run on separate parts, a Google voice on Gemini Live. Both speak
// English and Hindi; everything else stays on Deepgram.
export { isOwn };
// Sini's usual voice is Anisha. Setting USUAL_VOICE to live goes back to the Google one.
export const usual = () => { const voice = process.env.USUAL_VOICE || 'anisha'; return hasOwn(voice) ? voice : true; };
export const canLive = (lang, voice) => (isOwn(voice) ? hasOwn(voice) : hasLive()) && isBilingual(lang);
export const openAgent = (live) => isOwn(live) ? new OwnAgent() : live ? new LiveAgent()
  : new WebSocket('wss://agent.deepgram.com/v1/agent/converse', { headers: { Authorization: `Token ${process.env.DEEPGRAM_API_KEY}` } });
