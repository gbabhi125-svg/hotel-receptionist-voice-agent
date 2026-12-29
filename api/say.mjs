// Speaks one line in Sini's voice, for typed questions outside a call. Her voice only exists
// inside Voice Agent sessions, so this opens one with the line as its greeting and passes the
// audio on as it arrives: 24 kHz, 16-bit, mono samples.

import { WebSocket } from 'ws';
import { speakProvider, isBilingual, AVA_VOICES } from './_voices.js';
import { easeMeera } from './_sound.js';
import { englishNumbers, isHindi } from './_words.js';
import { ROOPA, hasRoopa, askSarvam } from './_roopa.js';

export const maxDuration = 60;

export async function GET(req){
  const q = new URL(req.url).searchParams;
  const text = englishNumbers((q.get('text') || '').slice(0, 900).trim());
  const lang = q.get('lang') || 'en-IN';
  if (!text) return new Response('Missing text', { status: 400 });
  if (!isBilingual(lang)) return new Response(null, { status: 204 });

  if (hasRoopa(q.get('voice'))){
    const r = await askSarvam(text, ROOPA[q.get('voice')], req.signal).catch(() => null);
    if (r && r.ok) return new Response(r.body, { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': q.get('keep') === '1' ? 'public, max-age=86400, s-maxage=2592000' : 'no-store' } });
    console.error('Sarvam', r ? r.status : 'unreachable');
  }

  const ws = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', { headers: { Authorization: `Token ${process.env.DEEPGRAM_API_KEY}` } });
  let push = null, over = false, sent = false;
  const ease = q.get('voice') in AVA_VOICES && q.get('voice') !== 'meera' ? null : easeMeera(24000);
  const body = new ReadableStream({
    start(c){ push = c; },
    cancel(){ over = true; ws.close(); }
  });
  const started = await new Promise((resolve) => {
    const finish = (ok) => { if (!over && sent){ over = true; try { push.close(); } catch (e) {} } clearTimeout(limit); if (ws.readyState < 2) ws.close(); resolve(ok); };
    const limit = setTimeout(() => finish(false), 50000);
    ws.on('message', (data, binary) => {
      if (over) return;
      if (binary){ sent = true; push.enqueue(new Uint8Array(ease ? ease(data) : data)); resolve(true); return; }
      const m = JSON.parse(data.toString());
      if (m.type === 'Welcome') ws.send(JSON.stringify({
        type: 'Settings',
        audio: { input: { encoding: 'linear16', sample_rate: 16000 }, output: { encoding: 'linear16', sample_rate: 24000, container: 'none' } },
        agent: {
          greeting: text,
          listen: { provider: { type: 'deepgram', model: 'nova-3', version: 'v1' } },
          think: { provider: { type: 'google', model: 'gemini-3.5-flash-lite' }, prompt: 'Stay silent.' },
          speak: { provider: speakProvider(lang, q.get('voice'), { accent: q.get('accent'), hindi: isHindi(text) }) }
        }
      }));
      else if (m.type === 'AgentAudioDone') finish(true);
      else if (m.type === 'Error'){ console.error('Say failed', m.code, m.description); finish(false); }
    });
    ws.on('close', () => finish(sent));
    ws.on('error', (e) => { console.error('Say connection failed', e.message); finish(sent); });
  });
  if (!started) return new Response('Voice unavailable', { status: 502, headers: { 'Cache-Control': 'no-store' } });
  return new Response(body, { headers: {
    'Content-Type': 'application/octet-stream',
    'Cache-Control': q.get('keep') === '1' ? 'public, max-age=86400, s-maxage=2592000' : 'no-store'
  } });
}
