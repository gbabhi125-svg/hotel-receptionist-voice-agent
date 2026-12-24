// Roopa, an Indian voice from Sarvam. Sarvam isn't one of the voices the call service runs itself,
// so the call service is pointed at /api/speak, which asks Sarvam and passes the sound back.
// Used only when SARVAM_API_KEY is set; without it Nidhi keeps her usual voice.

import { createHash } from 'node:crypto';
import { englishNumbers, isHindi } from './_words.js';

export const ROOPA = { 'roopa-companion': 'roopa_hi_companion', 'roopa-narration': 'roopa_hi_narration' };
export const hasRoopa = (name) => Boolean(process.env.SARVAM_API_KEY && ROOPA[name]);

// Only our own calls may use /api/speak, so nobody else can spend the credit.
export const speakToken = () => createHash('sha256').update('ava-speak:' + process.env.DEEPGRAM_API_KEY).digest('hex');

// 24 kHz, 16-bit, mono samples, arriving while she is still speaking.
export const askSarvam = (text, speaker, signal) => fetch((process.env.SARVAM_URL || 'https://api.sarvam.ai') + '/text-to-speech/stream', {
  method: 'POST', signal,
  headers: { 'api-subscription-key': process.env.SARVAM_API_KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({ text: englishNumbers(text), language_code: isHindi(text) ? 'hi-IN' : 'en-IN', model: 'bulbul:v4-flash', speaker, output_audio_codec: 'linear16', speech_sample_rate: 24000 })
});
