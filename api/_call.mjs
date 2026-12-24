import { LANGS, systemPrompt, cleanHotel } from './_receptionist.mjs';
import { speakProvider, isBilingual } from './_voices.js';
import { hasRoopa, speakToken } from './_roopa.js';

const LISTEN = { 'kn-IN': 'kn', 'ta-IN': 'ta', 'te-IN': 'te', 'mr-IN': 'mr', 'bn-IN': 'bn', 'gu-IN': 'gu' };

// Words guests use at a hotel desk, so fast or noisy speech is still heard right.
const DESK_WORDS = ['room', 'Deluxe Room', 'Premier Suite', 'Executive Suite', 'Garden Cottage', 'Pool Villa', 'Lake View Suite', 'booking', 'check-in', 'check-out', 'breakfast', 'extra bed', 'airport pickup', 'wifi password', 'parking', 'swimming pool', 'cancel', 'refund', 'AC', 'कमरा', 'किराया', 'नाश्ता', 'खाना', 'रुकना', 'कितना', 'रात', 'कल', 'परसों', 'खाली', 'बच्चा', 'पैसे'];

// Everything the voice service needs to run the call: ears, brain, voice.
export function callSettings({ hotel, type, lang, voice, accent, greeting, messages, site }){
  lang = LANGS[lang] ? lang : 'en-IN';
  type = type === 'resort' ? 'resort' : 'hotel';
  return {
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
      think: {
        provider: { type: 'google', model: 'gemini-3.5-flash-lite', temperature: 0.4 },
        prompt: systemPrompt(cleanHotel(hotel), type, lang, true),
        functions: [{ name: 'end_call', description: 'Hang up. Use only after saying goodbye, when the guest has nothing more to ask.', parameters: { type: 'object', properties: {} } }]
      },
      speak: site && isBilingual(lang) && hasRoopa(voice)
        ? { provider: { type: 'open_ai', model: 'tts-1', voice }, endpoint: { url: `https://${site}/api/speak`, headers: { authorization: 'Bearer ' + speakToken() } } }
        : { provider: speakProvider(lang, voice, { accent }) }
    }
  };
}
