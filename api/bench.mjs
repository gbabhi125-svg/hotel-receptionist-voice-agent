// Temporary: records Roopa for a listening test. Removed afterwards.
import { WebSocket } from 'ws';
import { ROOPA, askSarvam } from './_roopa.js';
import { callSettings } from './_call.mjs';
export const maxDuration = 120;
const LINES = {
  greet: 'Hi, good afternoon! Grand Horizon Hotel, this is Ava. How can I help you?',
  rooms: 'Good evening! Yes, rooms are available for tomorrow. Deluxe Room is four thousand five hundred rupees per night, with breakfast. How many nights will you be staying?',
  fixed: "Haha, I wish! The rates are fixed, but breakfast and wifi are on us.",
  sorry: "Oh no, I'm so sorry about that. Which room are you in, and what's going wrong?",
  hinrom: 'Haan ji, Deluxe Room hai. Kab ke liye chahiye? Breakfast subah saat se saadhe das tak milta hai.',
  hindev: 'हाँ जी, Deluxe Room है। कब के लिए चाहिए? Breakfast सुबह सात से साढ़े दस तक मिलता है।'
};
const hear = async (b, lang) => { const j = await (await fetch('https://api.deepgram.com/v1/listen?model=nova-3&language=' + lang + '&encoding=linear16&sample_rate=24000&channels=1', { method: 'POST', headers: { Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY }, body: b })).json(); const a = j.results?.channels[0].alternatives[0]; return a ? a.confidence.toFixed(3) + ' ' + a.transcript : JSON.stringify(j).slice(0, 120); };
export async function GET(req){
  const u = new URL(req.url).searchParams, out = [];
  if (u.get('k') !== process.env.VERCEL_GIT_COMMIT_SHA) return new Response('Not found', { status: 404 });
  if (u.getAll('q').length) return new Response(await new Promise((res) => {
    const qs = u.getAll('q'); let i = 0, pcm = [], sent = 0, first = 0, t;
    const ws = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', { headers: { Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY } }), end = setTimeout(() => ws.close(), 100000);
    const next = async () => { if (pcm.length){ const p = Buffer.concat(pcm); pcm = []; out.push('  HEARD ' + (p.length / 48000).toFixed(1) + 's ' + await hear(p, 'multi') + (sent ? '  [' + (first - sent) + ' ms]' : '')); } if (i >= qs.length) return ws.close(); out.push('GUEST: ' + qs[i]); first = 0; sent = Date.now(); ws.send(JSON.stringify({ type: 'InjectUserMessage', content: qs[i++] })); };
    ws.on('message', (d, b) => { if (b){ if (!first) first = Date.now(); pcm.push(d); return; } const m = JSON.parse(d.toString()); if (m.type === 'Welcome') ws.send(JSON.stringify(callSettings({ hotel: 'Grand Horizon Hotel', type: 'hotel', lang: 'en-IN', voice: u.get('v') || 'roopa-companion', greeting: LINES.greet, site: 'hotel-receptionist-voice-agent.vercel.app' })));
      if (m.type === 'ConversationText' && m.role === 'assistant') out.push('AVA:   ' + m.content); if (m.type === 'Error' || m.type === 'Warning') out.push(m.type + ' ' + m.code + ' ' + m.description); if (m.type === 'AgentAudioDone'){ clearTimeout(t); t = setTimeout(next, 700); } });
    ws.on('close', () => { clearTimeout(end); res(out.join('\n')); }); ws.on('error', e => out.push(e.message)); }), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  if (!process.env.SARVAM_API_KEY) return new Response('SARVAM_API_KEY is not set here');
  const list = u.getAll('t').length ? u.getAll('t').map((t, i) => ['t' + i, t]) : u.get('j').split(',').map(k => [k, LINES[k]]);
  for (const [k, t] of list) for (const v of (u.get('v') || 'roopa-companion').split(',')) {
    const t0 = Date.now(), r = await askSarvam(t, ROOPA[v] || v); if (!r.ok) { out.push({ job: v + '_' + k, status: r.status, err: (await r.text()).slice(0, 300) }); continue; }
    let first = 0; const parts = []; for await (const c of r.body) { first ||= Date.now() - t0; parts.push(Buffer.from(c)); }
    const b = Buffer.concat(parts); out.push({ job: v + '_' + k, type: r.headers.get('content-type'), first, all: Date.now() - t0, secs: +(b.length / 48000).toFixed(2), head: b.subarray(0, 4).toString('latin1') === 'RIFF' ? 'wav' : 'raw', heard: await hear(b.subarray(0, b.length & ~1), 'multi'), ...(u.get('quiet') ? {} : { pcm: b.toString('base64') }) });
  }
  return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
