import { WebSocket } from 'ws';
export const maxDuration = 120;
const K = () => ({ Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY });
const V = { preeti: '92da9281-7cf3-4c61-be0f-face03a3312f', shailika: 'b3610b4c-0fd6-4912-89d1-ace6cb6054dd', arushi: '95d51f79-c397-46f9-b49a-23763d3eaa2d', siya: '4459a9a5-69d6-4680-b970-e13dc51845b6',
  lavanya: 'c6bbc7d5-4b35-4d49-b1c6-4417019a61c1', kavita: '56e35e2d-6eb6-4226-ab8b-9776515a7094', kiara: 'f8f5f1b2-f02d-4d8e-a40d-fd850a487b3d', janvi: '7ea5e9c2-b719-4dc3-b870-5ba5f14d31d8' };
const LINES = {
  en: "Hi, good evening! Yeah, we do have rooms for tomorrow. The Deluxe is forty-five hundred a night, and breakfast's included. So, how many nights are you staying?",
  sorry: "Oh no, I'm so sorry about that. Let me send someone up right away, okay? Could you tell me your room number?",
  laugh: "[laughter] I wish I could! The rates are fixed, but breakfast and Wi-Fi are on us.",
  haha: "Haha, I wish I could! The rates are fixed, but breakfast and Wi-Fi are on us.",
  hi: "Haan ji, kal ke liye room available hai. Deluxe Room saadhe chaar hazaar rupaye ka hai, aur breakfast included hai. Kitne din rukna hai aapko?",
  dev: "हाँ जी, कल के लिए room available है। Deluxe Room साढ़े चार हज़ार रुपये का है, और breakfast included है। कितने दिन रुकना है आपको?"
};
function speak(provider, text, rate){
  return new Promise((res) => {
    const out = []; const t0 = Date.now(); let first = 0, err = '';
    const ws = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', { headers: K() });
    const stop = setTimeout(() => ws.close(), 25000);
    ws.on('message', (d, b) => {
      if (b){ first = first || Date.now() - t0; out.push(d); return; }
      const m = JSON.parse(d.toString());
      if (m.type === 'Welcome') ws.send(JSON.stringify({ type: 'Settings', audio: { input: { encoding: 'linear16', sample_rate: 16000 }, output: { encoding: 'linear16', sample_rate: rate, container: 'none' } },
        agent: { greeting: text, listen: { provider: { type: 'deepgram', model: 'nova-3', version: 'v1' } }, think: { provider: { type: 'google', model: 'gemini-3.5-flash-lite' }, prompt: 'x' }, speak: { provider } } }));
      if (m.type === 'Error' || m.type === 'Warning') err += m.code + ' ' + m.description + '; ';
      if (m.type === 'AgentAudioDone' || m.type === 'Error') ws.close();
    });
    ws.on('close', () => { clearTimeout(stop); res({ pcm: Buffer.concat(out), first, err }); }); ws.on('error', e => { err += e.message; });
  });
}
async function heard(pcm, rate){
  const r = await fetch(`https://api.deepgram.com/v1/listen?model=nova-3&language=multi&encoding=linear16&sample_rate=${rate}&channels=1`, { method: 'POST', headers: K(), body: pcm });
  const j = await r.json(); return j.results ? j.results.channels[0].alternatives[0].transcript : JSON.stringify(j).slice(0, 200);
}
export async function GET(req){
  const u = new URL(req.url).searchParams;
  if (u.get('guest')){      // a different person's voice, for the talk-over test page
    const r = await fetch('https://api.deepgram.com/v2/speak?' + new URLSearchParams({ model: 'flux-nikhil-hi', encoding: 'linear16', container: 'none', sample_rate: '24000' }), { method: 'POST', headers: { ...K(), 'Content-Type': 'application/json' }, body: JSON.stringify({ text: u.get('guest').slice(0, 200) }) });
    return new Response(r.body, { headers: { 'Cache-Control': 'public, s-maxage=86400' } });
  }
  // jobs: voice.lang.line.rate.speed, comma separated
  const jobs = (u.get('j') || '').split(',').filter(Boolean).slice(0, 8);
  const out = await Promise.all(jobs.map(async (job) => {
    const [v, l, line, rate = '24000', speed] = job.split('_');
    const p = { type: 'cartesia', model_id: 'sonic-3.6', voice: { mode: 'id', id: V[v] } };
    if (l !== 'none') p.language = l; if (speed) p.speed = Number(speed);
    const r = await speak(p, LINES[line], Number(rate));
    return { job, first: r.first, err: r.err, secs: +(r.pcm.length / 2 / rate).toFixed(2), heard: r.pcm.length ? await heard(r.pcm, rate) : '', ...(u.get('audio') ? { pcm: r.pcm.toString('base64') } : {}) };
  }));
  return Response.json(out, { headers: { 'Cache-Control': 'no-store' } });
}
