import { WebSocket } from 'ws';
import { callSettings } from './_call.mjs';
export const maxDuration = 120;
const K = () => ({ Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY });
const V = { diya: 'd2d3584d-1b44-428e-aab1-30255d28d978', riya: 'faf0731e-dfb9-4cfc-8119-259a79b27e12', meera: 'a81fccdc-5595-4dfc-ae76-4de6a515b8a2', sneha: '6b02ffe5-e3cb-48c0-a023-c72f85953375', swati: '126a0835-beea-4e77-a883-f66eabcf6dd4', nisha: '0f14d8cb-f039-41fe-a813-a9b4bee7eed8', kriti: '5283efe8-07d1-4e3a-b615-2ae4a81c1b73', sana: 'e6b71342-48f1-4c70-a13a-d197b176ff24', ishani: '14008c51-fbf4-418e-ae23-9316a03dcfa2', esha: '72656902-fb4b-4c31-af52-c3b68e2cae26', neha: '47f3bbb1-e98f-4e0c-92c5-5f0325e1e206', riva: 'a631bc8b-ea1c-49bb-8dab-7a118afd11b8', mehak: '911d97fc-e9f5-4249-bf11-50d4edb7b8d8', sanya: '432fc642-6a83-4975-b77a-c605903b5ba6', anikah: '32b0f12b-67c3-421d-8850-b46c019ced91', kavyah: 'ce45ddca-5f4b-4047-ada3-3fce2bc78acd', parvati: 'bec003e2-3cb3-429c-8468-206a393c67ad', ramya: 'cf061d8b-a752-4865-81a2-57570a6e0565', latha: 'b426013c-002b-4e89-8874-8cd20b68373a', sindhu: '07bc462a-c644-49f1-baf7-82d5599131be', preeti: '92da9281-7cf3-4c61-be0f-face03a3312f', arushi: '95d51f79-c397-46f9-b49a-23763d3eaa2d', siya: '4459a9a5-69d6-4680-b970-e13dc51845b6', narrator: 'c1abd502-9231-4558-a054-10ac950c356d', shailika: 'b3610b4c-0fd6-4912-89d1-ace6cb6054dd', kavita: '56e35e2d-6eb6-4226-ab8b-9776515a7094', janani: 'fb7d8d97-9730-4165-bd79-36b5ce61b5f2', disha: '4c00ff98-199c-4967-99ae-7b69125edcff', shanti: '4418bb06-8329-49a1-bb11-53bb64ca0547', indianlady: '3b554273-4299-48b9-9aaf-eefd438e3941', support: 'ff1bb1a9-c582-4570-9670-5f46169d0fc8' };
const T = {
  a: "Hi, good evening! Yes, we have rooms for tomorrow. The Deluxe is forty-five hundred a night, and breakfast's included. So, how many nights are you staying?",
  b: 'Good evening! Yes, rooms are available for tomorrow. Deluxe Room is four thousand five hundred rupees per night, with breakfast. How many nights will you be staying?',
  d: 'गुड ईवनिंग! येस, रूम्स आर अवेलेबल फॉर टुमॉरो. डीलक्स रूम इज़ फोर थाउज़ेंड फाइव हंड्रेड रुपीज़ पर नाइट, विद ब्रेकफास्ट. हाउ मेनी नाइट्स विल यू बी स्टेइंग?'
};
const JOBS = ['diya_en_b', 'diya_hi_a', 'diya_hi_b', 'diya_hi_d', 'preeti_en_b', 'preeti_hi_d', ...Object.keys(V).filter(v => v !== 'diya').map(v => v + '_hi_b')];
const make = (v, language, text, speed) => new Promise((res) => {
  const pcm = []; let err = ''; const ws = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', { headers: K() }), end = setTimeout(() => ws.close(), 40000);
  ws.on('message', (d, b) => { if (b) return pcm.push(d); const m = JSON.parse(d.toString());
    if (m.type === 'Welcome') ws.send(JSON.stringify({ type: 'Settings', audio: { input: { encoding: 'linear16', sample_rate: 16000 }, output: { encoding: 'linear16', sample_rate: 24000, container: 'none' } }, agent: { greeting: text, listen: { provider: { type: 'deepgram', model: 'nova-3', version: 'v1' } }, think: { provider: { type: 'google', model: 'gemini-3.5-flash-lite' }, prompt: 'Stay silent.' }, speak: { provider: { type: 'cartesia', model_id: 'sonic-3.6', voice: { mode: 'id', id: V[v] || v }, language, ...(speed ? { speed: +speed } : {}) } } } }));
    if (m.type === 'Error') { err = m.description; ws.close(); } if (m.type === 'AgentAudioDone') ws.close(); });
  ws.on('close', () => { clearTimeout(end); res({ b: Buffer.concat(pcm), err }); }); ws.on('error', e => { err = e.message; });
});
const hear = async (b, lang) => { const j = await (await fetch('https://api.deepgram.com/v1/listen?model=nova-3&language=' + lang + '&encoding=linear16&sample_rate=24000&channels=1', { method: 'POST', headers: K(), body: b })).json(); const a = j.results?.channels[0].alternatives[0]; return a ? a.confidence.toFixed(3) + ' ' + a.transcript : JSON.stringify(j).slice(0, 100); };
export async function GET(req){
  const u = new URL(req.url).searchParams, n = +(u.get('n') || 0);
  if (u.getAll('q').length) return new Response(await new Promise((res) => {
    const qs = u.getAll('q'), out = []; let i = 0, t; const ws = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', { headers: K() }), end = setTimeout(() => ws.close(), 100000);
    const next = () => { if (i >= qs.length) return ws.close(); out.push('GUEST: ' + qs[i]); ws.send(JSON.stringify({ type: 'InjectUserMessage', content: qs[i++] })); };
    ws.on('message', (d, b) => { if (b) return; const m = JSON.parse(d.toString()); if (m.type === 'Welcome') ws.send(JSON.stringify(callSettings({ hotel: 'Grand Horizon Hotel & Resort', type: u.get('type') || 'hotel', lang: 'en-IN', voice: 'diya', greeting: 'Hi!' })));
      if (m.type === 'ConversationText' && m.role === 'assistant') out.push('AVA:   ' + m.content); if (m.type === 'Error') out.push('ERROR ' + m.description); if (m.type === 'AgentAudioDone'){ clearTimeout(t); t = setTimeout(next, 600); } });
    ws.on('close', () => { clearTimeout(end); res(out.join('\n')); }); ws.on('error', e => out.push(e.message)); }), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  const list = u.getAll('t').length ? u.getAll('t').map((t, i) => ({ job: 't' + i, v: u.get('v') || 'diya', l: u.get('l') || 'hi', t })) : (u.get('j') ? u.get('j').split(',') : JOBS.slice(n * 6, n * 6 + 6)).map(job => { const [v, l, t] = job.split('_'); return { job, v, l, t: T[t] }; });
  const out = await Promise.all(list.map(async ({ job, v, l, t }) => { const { b, err } = await make(v, l, t, u.get('s')); return b.length ? { job, secs: +(b.length / 48000).toFixed(2), us: await hear(b, 'en-US'), ind: await hear(b, 'en-IN'), ...(u.get('quiet') ? {} : { pcm: b.toString('base64') }) } : { job, err: err || 'no sound' }; }));
  return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
