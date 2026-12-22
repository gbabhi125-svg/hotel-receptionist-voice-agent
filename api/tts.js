// Serverless function (Vercel, Edge runtime) that turns bot text into real speech using
// Deepgram's Flux TTS, instead of relying on whatever voice the visitor's browser ships.
// The API key stays server-side only (set as the DEEPGRAM_API_KEY env var on the Vercel
// project) and is never sent to the browser.
//
// This runs on the Edge runtime and passes Deepgram's audio straight through as it arrives.
// Buffering the whole clip first (await resp.arrayBuffer()) meant nothing played until the
// entire answer had been synthesised and downloaded, which is what made long answers take
// ten seconds to start. Streaming lets playback begin on the first chunks.

export const config = { runtime: 'edge' };

import { voiceFor } from './_voices.js';

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
});

export default async function handler(req){
  let text = '';
  let lang = 'en-IN';
  let name = '';        // which of Ava's voices
  let raw = false;      // plain audio samples, which the page can play from the very first piece
  let keep = false;     // fixed answers (the quick questions) may be cached and reused

  // GET is the one the browser's audio element uses, so the MP3 can stream natively.
  if (req.method === 'GET'){
    const url = new URL(req.url);
    text = url.searchParams.get('text') || '';
    lang = url.searchParams.get('lang') || 'en-IN';
    name = url.searchParams.get('voice') || '';
    raw = url.searchParams.get('fmt') === 'pcm';
    keep = url.searchParams.get('keep') === '1';
  } else if (req.method === 'POST'){
    const body = await req.json().catch(() => ({}));
    text = body.text || '';
    lang = body.lang || 'en-IN';
  } else {
    return json(405, { error: 'Use GET or POST' });
  }

  const apiKey = process.env.DEEPGRAM_API_KEY;
  if (!apiKey) return json(501, { error: 'DEEPGRAM_API_KEY is not configured on this deployment yet.' });

  text = String(text).slice(0, 1900);   // Deepgram accepts up to 2,000 characters per request
  if (!text.trim()) return json(400, { error: 'Missing text' });

  const voice = voiceFor(lang, name);
  if (!voice) return new Response(null, { status: 204 });   // no cloud voice for this language

  async function callDeepgram(){
    const qs = new URLSearchParams({ model: voice, ...(raw ? { encoding: 'linear16', container: 'none', sample_rate: '24000' } : { encoding: 'mp3', bit_rate: '48000' }) });
    const send = () => fetch(`https://api.deepgram.com/v2/speak?${qs}`, {
      method: 'POST',
      headers: { Authorization: `Token ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
    // A dropped connection to Deepgram is usually momentary, so try once more.
    return send().catch(send);
  }

  let upstream;
  try {
    upstream = await callDeepgram();
  } catch (err){
    console.error('Deepgram TTS request threw', String(err && err.message || err));
    return json(502, { error: 'TTS synthesis failed' });
  }

  if (!upstream.ok || !upstream.body){
    const detail = await upstream.text().catch(() => '');
    console.error('Deepgram TTS failed', upstream.status, detail.slice(0, 300));
    return json(502, { error: 'TTS synthesis failed', status: upstream.status });
  }

  return new Response(upstream.body, {
    status: 200,
    headers: {
      'Content-Type': raw ? 'application/octet-stream' : 'audio/mpeg',
      'Cache-Control': keep ? 'public, max-age=86400, s-maxage=2592000' : 'no-store',
      'X-Voice-Model': voice
    }
  });
}
