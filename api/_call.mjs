import { LANGS, systemPrompt, cleanHotel } from './_receptionist.mjs';

const LISTEN = { 'hi-IN': 'hi', 'kn-IN': 'kn', 'ta-IN': 'ta', 'te-IN': 'te', 'mr-IN': 'mr', 'bn-IN': 'bn', 'gu-IN': 'gu' };
export const VOICES = { 'hi-IN': 'flux-anjali-hi', 'kn-IN': 'flux-manjunath-kn', 'ta-IN': 'flux-kavya-ta', 'te-IN': 'flux-sravani-te', 'mr-IN': 'flux-pooja-mr', 'bn-IN': 'flux-afsana-bn', 'gu-IN': 'flux-bhavna-gu' };
export const ENGLISH_VOICES = ['priya', 'meena', 'sienna', 'hannah'];

export function voiceFor(lang, name){
  if (lang === 'en-IN') return `flux-${ENGLISH_VOICES.includes(name) ? name : 'priya'}-en`;
  return VOICES[lang] || null;
}

// Everything the voice service needs to run the call: ears, brain, voice.
const TRY = { 'gpt-4.1-mini': { type: 'open_ai', model: 'gpt-4.1-mini', temperature: 0.7 }, 'claude-haiku-4-5': { type: 'anthropic', model: 'claude-haiku-4-5', temperature: 0.7 }, 'gemini-3.6-flash': { type: 'google', model: 'gemini-3.6-flash', temperature: 0.7 } };
export function callSettings({ model, hotel, type, lang, voice, greeting, messages }){
  lang = LANGS[lang] ? lang : 'en-IN';
  type = type === 'resort' ? 'resort' : 'hotel';
  return {
    type: 'Settings',
    audio: { input: { encoding: 'linear16', sample_rate: 16000 }, output: { encoding: 'linear16', sample_rate: 24000, container: 'none' } },
    agent: {
      greeting,
      ...(messages && messages.length ? { context: { messages: messages.map(m => ({ type: 'History', role: m.role, content: m.content })) } } : {}),
      listen: { provider: lang === 'en-IN'
        ? { type: 'deepgram', model: 'flux-general-en', version: 'v2' }
        : { type: 'deepgram', model: 'nova-3', version: 'v1', language: LISTEN[lang] } },
      think: {
        provider: TRY[model] || { type: 'google', model: 'gemini-3.5-flash-lite', temperature: 0.7 },
        prompt: systemPrompt(cleanHotel(hotel), type, lang, true),
        functions: [{ name: 'end_call', description: 'Hang up. Use only after saying goodbye, when the guest has nothing more to ask.', parameters: { type: 'object', properties: {} } }]
      },
      speak: { provider: { type: 'deepgram', version: 'v2', model: voiceFor(lang, voice) } }
    }
  };
}
