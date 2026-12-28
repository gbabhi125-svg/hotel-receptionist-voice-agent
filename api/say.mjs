// Speaks one line in Sini's voice, for typed questions outside a call. Her voice only exists
// inside Voice Agent sessions, so this opens one with the line as its greeting and passes the
// audio on as it arrives: 24 kHz, 16-bit, mono samples.

import { WebSocket } from 'ws';
import { speakProvider, isBilingual } from './_voices.js';
import { englishNumbers, isHindi } from './_words.js';
import { ROOPA, hasRoopa, askSarvam } from './_roopa.js';
import { hasLive, LIVE_VOICE } from './_live.mjs';

export const maxDuration = 60;

// Her live-call voice, for lines spoken outside a call. Null if Google can't do it right now.
const STYLE = 'A warm Indian woman at a hotel front desk, on the phone with a guest. Relaxed, friendly, natural Indian accent, not an announcement.';
async function inLiveVoice(text, signal){
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST', signal, headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'gemini-3.8-flash-tts', stream: true, input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style: STYLE }] }] }], response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice: LIVE_VOICE }] } })
  });
  if (!r.ok){ console.error('Live voice', r.status, (await r.text()).slice(0, 200)); return null; }
  const reader = r.body.getReader(), read = new TextDecoder(); let rest = '';
  // The sound arrives as text events, each holding a piece of it.
  const next = async () => {
    for (;;){
      const i = rest.indexOf('\n');
      if (i < 0){ const { done, value } = await reader.read(); if (done) return null; rest += read.decode(value, { stream: true }); continue; }
      const line = rest.slice(0, i).trim(); rest = rest.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      let m; try { m = JSON.parse(line.slice(5)); } catch (e) { continue; }
      if (m.error) console.error('Live voice', JSON.stringify(m.error).slice(0, 200));
      const d = m.delta || {}, piece = d.data || d.audio && d.audio.data;
      if (piece) return Buffer.from(piece, 'base64');
    }
  };
  const first = await next();
  if (!first) return null;
  return new ReadableStream({
    start(c){ c.enqueue(new Uint8Array(first)); },
    async pull(c){ const b = await next().catch(() => null); if (b) c.enqueue(new Uint8Array(b)); else c.close(); },
    cancel(){ reader.cancel().catch(() => {}); }
  });
}

export async function GET(req){
  const q = new URL(req.url).searchParams;
  const text = englishNumbers((q.get('text') || '').slice(0, 900).trim());
  const lang = q.get('lang') || 'en-IN';
  if (!text) return new Response('Missing text', { status: 400 });
  if (!isBilingual(lang)) return new Response(null, { status: 204 });

  if (q.get('voice') === 'live' && hasLive()){
    const sound = await inLiveVoice(text, req.signal).catch((e) => { console.error('Live voice', e.message); return null; });
    if (sound) return new Response(sound, { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': q.get('keep') === '1' ? 'public, max-age=86400, s-maxage=2592000' : 'no-store' } });
  }

  if (hasRoopa(q.get('voice'))){
    const r = await askSarvam(text, ROOPA[q.get('voice')], req.signal).catch(() => null);
    if (r && r.ok) return new Response(r.body, { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': q.get('keep') === '1' ? 'public, max-age=86400, s-maxage=2592000' : 'no-store' } });
    console.error('Sarvam', r ? r.status : 'unreachable');
  }

  const ws = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', { headers: { Authorization: `Token ${process.env.DEEPGRAM_API_KEY}` } });
  let push = null, over = false, sent = false;
  const body = new ReadableStream({
    start(c){ push = c; },
    cancel(){ over = true; ws.close(); }
  });
  const started = await new Promise((resolve) => {
    const finish = (ok) => { if (!over && sent){ over = true; try { push.close(); } catch (e) {} } clearTimeout(limit); if (ws.readyState < 2) ws.close(); resolve(ok); };
    const limit = setTimeout(() => finish(false), 50000);
    ws.on('message', (data, binary) => {
      if (over) return;
      if (binary){ sent = true; push.enqueue(new Uint8Array(data)); resolve(true); return; }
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
