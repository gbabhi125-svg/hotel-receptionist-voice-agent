// The call service sends each line Nidhi says here, in the format it uses for OpenAI voices, and gets
// Roopa's voice back.

import { ROOPA, hasRoopa, speakToken, askSarvam } from './_roopa.js';

export const maxDuration = 60;

export async function POST(req){
  if (req.headers.get('authorization') !== 'Bearer ' + speakToken()) return new Response('Not allowed', { status: 401 });
  const { input, voice } = await req.json().catch(() => ({}));
  const text = String(input || '').slice(0, 2500).trim();
  if (!text || !hasRoopa(voice)) return new Response('Voice unavailable', { status: 503 });
  const r = await askSarvam(text, ROOPA[voice], req.signal);
  if (!r.ok){ console.error('Sarvam', r.status, (await r.text()).slice(0, 200)); return new Response('Voice unavailable', { status: 502 }); }
  return new Response(r.body, { headers: { 'Content-Type': 'audio/pcm', 'Cache-Control': 'no-store' } });
}
