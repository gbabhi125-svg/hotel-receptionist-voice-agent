import { WebSocket } from 'ws';
export const maxDuration = 90;
const K = () => ({ Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY });
const V = { riya: 'faf0731e-dfb9-4cfc-8119-259a79b27e12', palak: '28ca2041-5dda-42df-8123-f58ea9c3da00', parvati: 'bec003e2-3cb3-429c-8468-206a393c67ad', anita: '209d9a43-03eb-40d8-a7b7-51a6d54c052f', lakshmi: '7f98e662-142d-41ba-89a2-12452640ce6d', divya: '7c6219d2-e8d2-462c-89d8-7ecba7c75d65', sindhu: '07bc462a-c644-49f1-baf7-82d5599131be', sarika: '330c4fa0-1da3-4c55-8e97-951bfd724e20', kavya: '25d2c432-139c-4035-bfd6-9baaabcdd006', pooja: '59ba7dee-8f9a-432f-a6c0-ffb33666b654', latha: 'b426013c-002b-4e89-8874-8cd20b68373a', jaspreet: '991c62ce-631f-48b0-8060-2a0ebecbd15b', navjot: '9bf2ddcd-bb35-4e90-81b3-21c8183b24f4', smruti: '0046dfd7-171b-4442-9eb7-0712fa712a7a', preeti: '92da9281-7cf3-4c61-be0f-face03a3312f', arushi: '95d51f79-c397-46f9-b49a-23763d3eaa2d', siya: '4459a9a5-69d6-4680-b970-e13dc51845b6' };
const LINES = {
  en: "Hi, good evening! Yeah, we do have rooms for tomorrow. The Deluxe is forty-five hundred a night, and breakfast's included. So, how many nights are you staying?",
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
  const out = await Promise.all((u.get('j') || '').split(',').slice(0, 8).map(async (job) => { const [v, l, line] = job.split('_'); const r = await speak({ type: 'cartesia', model_id: 'sonic-3.6', voice: { mode: 'id', id: V[v] }, language: l }, LINES[line]);
    let heard = ''; if (r.pcm.length){ const j = await (await fetch('https://api.deepgram.com/v1/listen?model=nova-3&language=' + (l === 'en' ? 'en-IN' : 'multi') + '&encoding=linear16&sample_rate=24000&channels=1', { method: 'POST', headers: K(), body: r.pcm })).json(); const a = j.results && j.results.channels[0].alternatives[0]; heard = a ? a.confidence.toFixed(3) + ' ' + a.transcript : ''; }
    return { job, err: r.err, secs: +(r.pcm.length / 48000).toFixed(2), heard, ...(u.get('audio') ? { pcm: r.pcm.toString('base64') } : {}) }; }));
  return Response.json(out, { headers: { 'Cache-Control': 'no-store' } });
}
