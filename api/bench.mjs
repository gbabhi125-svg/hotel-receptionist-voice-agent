import { WebSocket } from 'ws';
import { callSettings } from './_call.mjs';
export const maxDuration = 90;
const K = () => ({ Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY });
const V = { riya: 'faf0731e-dfb9-4cfc-8119-259a79b27e12', parvati: 'bec003e2-3cb3-429c-8468-206a393c67ad', meera: 'a81fccdc-5595-4dfc-ae76-4de6a515b8a2', sneha: '6b02ffe5-e3cb-48c0-a023-c72f85953375', nisha: '0f14d8cb-f039-41fe-a813-a9b4bee7eed8', kriti: '5283efe8-07d1-4e3a-b615-2ae4a81c1b73', esha: '72656902-fb4b-4c31-af52-c3b68e2cae26', mehak: '911d97fc-e9f5-4249-bf11-50d4edb7b8d8', diya: 'd2d3584d-1b44-428e-aab1-30255d28d978', swati: '126a0835-beea-4e77-a883-f66eabcf6dd4', sanya: '432fc642-6a83-4975-b77a-c605903b5ba6', ishani: '14008c51-fbf4-418e-ae23-9316a03dcfa2', neha: '47f3bbb1-e98f-4e0c-92c5-5f0325e1e206', riva: 'a631bc8b-ea1c-49bb-8dab-7a118afd11b8', sana: 'e6b71342-48f1-4c70-a13a-d197b176ff24', anikah: '32b0f12b-67c3-421d-8850-b46c019ced91', kavyah: 'ce45ddca-5f4b-4047-ada3-3fce2bc78acd', ramya: 'cf061d8b-a752-4865-81a2-57570a6e0565', latha: 'b426013c-002b-4e89-8874-8cd20b68373a', lakshmi: '7f98e662-142d-41ba-89a2-12452640ce6d', sindhu: '07bc462a-c644-49f1-baf7-82d5599131be', anita: '209d9a43-03eb-40d8-a7b7-51a6d54c052f' };
const LINES = {
  en: "Hi, good evening! Yes, we have rooms for tomorrow. The Deluxe is forty-five hundred a night, and breakfast's included. So, how many nights are you staying?",
  sorry: "Oh no, I'm so sorry about that. Let me send someone up right away, okay? Could you tell me your room number?",
  hi: "Haan ji, kal ke liye room available hai. Deluxe Room saadhe chaar hazaar rupaye ka hai, aur breakfast included hai. Kitne din rukna hai aapko?"
};
const speak = (provider, text) => new Promise((res) => {
  const out = []; let err = ''; const ws = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', { headers: K() }); const stop = setTimeout(() => ws.close(), 25000);
  ws.on('message', (d, b) => { if (b){ out.push(d); return; } const m = JSON.parse(d.toString());
    if (m.type === 'Welcome') ws.send(JSON.stringify({ type: 'Settings', audio: { input: { encoding: 'linear16', sample_rate: 16000 }, output: { encoding: 'linear16', sample_rate: 24000, container: 'none' } }, agent: { greeting: text, listen: { provider: { type: 'deepgram', model: 'nova-3', version: 'v1' } }, think: { provider: { type: 'google', model: 'gemini-3.5-flash-lite' }, prompt: 'x' }, speak: { provider } } }));
    if (m.type === 'Error' || m.type === 'Warning') err = m.description.slice(-60); if (m.type === 'AgentAudioDone' || m.type === 'Error') ws.close(); });
  ws.on('close', () => { clearTimeout(stop); res({ pcm: Buffer.concat(out), err }); }); ws.on('error', e => { err += e.message; });
});
export async function GET(req){
  const u = new URL(req.url).searchParams;
  if (u.get('ask')) return new Response(await new Promise((res) => {
    const qs = ['Do you have a room for tomorrow?', 'Do you have a pool?', 'Is there a bar?', 'Do you have parking?', 'Do you have veg food?', 'Do you have a gym?', 'Any Deluxe Rooms free on the thirtieth?'], out = []; let i = 0;
    const ws = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', { headers: K() }), end = setTimeout(() => ws.close(), 80000); let t;
    const next = () => { if (i >= qs.length) return ws.close(); out.push('GUEST: ' + qs[i]); ws.send(JSON.stringify({ type: 'InjectUserMessage', content: qs[i++] })); };
    ws.on('message', (d, b) => { if (b) return; const m = JSON.parse(d.toString()); if (m.type === 'Welcome') ws.send(JSON.stringify(callSettings({ hotel: 'Grand Horizon Hotel', type: 'hotel', lang: 'en-IN', voice: 'preeti', greeting: 'Hi!' })));
      if (m.type === 'ConversationText' && m.role === 'assistant') out.push('AVA:   ' + m.content); if (m.type === 'Error') out.push(m.description); if (m.type === 'AgentAudioDone'){ clearTimeout(t); t = setTimeout(next, 700); } });
    ws.on('close', () => { clearTimeout(end); res(out.join('\n')); }); ws.on('error', e => out.push(e.message)); }), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  const out = await Promise.all((u.get('j') || '').split(',').slice(0, 8).map(async (job) => { const [v, l, line] = job.split('_'); const r = await speak({ type: 'cartesia', model_id: 'sonic-3.6', voice: { mode: 'id', id: V[v] }, language: l }, LINES[line]);
    let heard = ''; if (r.pcm.length){ const j = await (await fetch('https://api.deepgram.com/v1/listen?model=nova-3&language=' + (l === 'en' ? 'en-IN' : 'multi') + '&encoding=linear16&sample_rate=24000&channels=1', { method: 'POST', headers: K(), body: r.pcm })).json(); const a = j.results && j.results.channels[0].alternatives[0]; heard = a ? a.confidence.toFixed(3) + ' ' + a.transcript : ''; }
    return { job, err: r.err, secs: +(r.pcm.length / 48000).toFixed(2), heard, ...(u.get('audio') ? { pcm: r.pcm.toString('base64') } : {}) }; }));
  return Response.json(out, { headers: { 'Cache-Control': 'no-store' } });
}
