import { WebSocket } from 'ws';
export const maxDuration = 90;
const K = () => ({ Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY });
const V = { aarti: '9cebb910-d4b7-4a4a-85a4-12c79137724c', aadhya: 'f91ab3e6-5071-4e15-b016-cde6f2bcd222', priya: 'f6141af3-5f94-418c-80ed-a45d450e7e2e', lady: '3b554273-4299-48b9-9aaf-eefd438e3941', support: 'ff1bb1a9-c582-4570-9670-5f46169d0fc8', narrator: 'c1abd502-9231-4558-a054-10ac950c356d',
  kavita: '56e35e2d-6eb6-4226-ab8b-9776515a7094', disha: '4c00ff98-199c-4967-99ae-7b69125edcff', anika: '5c32dce6-936a-4892-b131-bafe474afe5f', isha: '4590a461-bc68-4a50-8d14-ac04f5923d22', janani: 'fb7d8d97-9730-4165-bd79-36b5ce61b5f2', shanti: '4418bb06-8329-49a1-bb11-53bb64ca0547', preeti: '92da9281-7cf3-4c61-be0f-face03a3312f', shailika: 'b3610b4c-0fd6-4912-89d1-ace6cb6054dd' };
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
