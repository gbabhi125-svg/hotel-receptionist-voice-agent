import { LANGS, systemPrompt, cleanHotel } from './_receptionist.mjs';
import { speakProvider, isBilingual } from './_voices.js';

const LISTEN = { 'kn-IN': 'kn', 'ta-IN': 'ta', 'te-IN': 'te', 'mr-IN': 'mr', 'bn-IN': 'bn', 'gu-IN': 'gu' };

const TRY = { haiku: { type: 'anthropic', model: 'claude-haiku-4-5', temperature: 0.6 }, gpt54: { type: 'open_ai', model: 'gpt-5.4-mini' }, gpt41: { type: 'open_ai', model: 'gpt-4.1', temperature: 0.7 }, flash: { type: 'google', model: 'gemini-3.5-flash', temperature: 0.7 }, lite: { type: 'google', model: 'gemini-3.5-flash-lite', temperature: 0.4 } };
// Everything the voice service needs to run the call: ears, brain, voice.
export function callSettings({ model, hotel, type, lang, voice, greeting, messages }){
  lang = LANGS[lang] ? lang : 'en-IN';
  type = type === 'resort' ? 'resort' : 'hotel';
  return {
    type: 'Settings',
    audio: { input: { encoding: 'linear16', sample_rate: 16000 }, output: { encoding: 'linear16', sample_rate: 24000, container: 'none' } },
    agent: {
      greeting,
      ...(messages && messages.length ? { context: { messages: messages.map(m => ({ type: 'History', role: m.role, content: m.content })) } } : {}),
      listen: { provider: isBilingual(lang)
        ? { type: 'deepgram', model: 'flux-general-multi', version: 'v2', language_hints: ['en', 'hi'] }
        : { type: 'deepgram', model: 'nova-3', version: 'v1', language: LISTEN[lang] } },
      think: {
        provider: TRY[model] || { type: 'google', model: 'gemini-3.5-flash-lite', temperature: 0.7 },
        prompt: systemPrompt(cleanHotel(hotel), type, lang, true),
        functions: [{ name: 'end_call', description: 'Hang up. Use only after saying goodbye, when the guest has nothing more to ask.', parameters: { type: 'object', properties: {} } }]
      },
      speak: { provider: speakProvider(lang, voice) }
    }
  };
}
