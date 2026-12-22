import { WebSocket } from 'ws';
export const maxDuration = 120;
const K = process.env.DEEPGRAM_API_KEY;
const T = {
  en: "Hi, sure! The Deluxe Room is forty-five hundred rupees a night, and breakfast is included. So, when are you planning to come?",
  latin: "Haan ji, Deluxe Room chaar hazaar paanch sau rupaye per night hai, breakfast included hai. Aapko kab ke liye chahiye?",
  dev: "हाँ जी, Deluxe Room चार हज़ार पाँच सौ रुपये per night है, breakfast included है। आपको कब के लिए चाहिए?"
};
const V = { preeti: '92da9281-7cf3-4c61-be0f-face03a3312f', shailika: 'b3610b4c-0fd6-4912-89d1-ace6cb6054dd', arushi: '95d51f79-c397-46f9-b49a-23763d3eaa2d', siya: '4459a9a5-69d6-4680-b970-e13dc51845b6', riva: 'a631bc8b-ea1c-49bb-8dab-7a118afd11b8' };
function say(model, voice, language, text){
  return new Promise((res) => {
    const t0 = Date.now(); let first = 0, note = ''; const parts = [];
    const ws = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', { headers: { Authorization: 'Token ' + K } });
    const end = () => { clearTimeout(lim); try { ws.close(); } catch (e) {} res({ pcm: Buffer.concat(parts), first, note }); };
    const lim = setTimeout(() => { note += ' timeout'; end(); }, 14000);
    ws.on('error', e => { note += ' ' + e.message; end(); });
    ws.on('message', (d, b) => {
      if (b){ if (!first) first = Date.now() - t0; parts.push(d); return; }
      const m = JSON.parse(d.toString());
      if (m.type === 'Welcome') ws.send(JSON.stringify({ type: 'Settings', audio: { input: { encoding: 'linear16', sample_rate: 16000 }, output: { encoding: 'linear16', sample_rate: 24000, container: 'none' } }, agent: { greeting: text, listen: { provider: { type: 'deepgram', model: 'nova-3', version: 'v1' } }, think: { provider: { type: 'google', model: 'gemini-3.5-flash-lite' }, prompt: 'x' }, speak: { provider: { type: 'cartesia', model_id: model, voice: { mode: 'id', id: voice }, ...(language ? { language } : {}) } } } }));
      if (m.type === 'Error' || m.type === 'Warning') { note += ` ${m.type}:${m.code}:${m.description}`; if (m.type === 'Error') end(); }
      if (m.type === 'AgentAudioDone') end();
    });
  });
}
async function hear(pcm, k){
  const r = await fetch('https://api.deepgram.com/v1/listen?' + new URLSearchParams({ model: 'nova-3', language: k === 'en' ? 'en-IN' : 'multi', encoding: 'linear16', sample_rate: '24000' }), { method: 'POST', headers: { Authorization: 'Token ' + K, 'Content-Type': 'application/octet-stream' }, body: pcm });
  const a = (await r.json()).results?.channels[0].alternatives[0]; return `conf=${a?.confidence?.toFixed(2)} ${a?.transcript}`;
}
export async function GET(req){
  const u = new URL(req.url).searchParams, out = [];
  const jobs = u.get('models') ? u.get('models').split(',').flatMap(m => [[m, 'preeti', 'hi', 'latin']]) : (u.get('v') || 'preeti').split(',').flatMap(v => Object.keys(T).map(k => [u.get('m') || 'sonic-3.6', v, u.get('l') === 'none' ? '' : u.get('l') || 'hi', k]));
  for (const [m, v, l, k] of jobs){ const s = await say(m, V[v], l, T[k]); out.push(`${m} ${v} lang=${l} ${k}: first=${s.first}ms len=${(s.pcm.length / 48000).toFixed(1)}s${s.note} | ${s.pcm.length ? await hear(s.pcm, k) : ''}`); }
  return new Response(out.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
