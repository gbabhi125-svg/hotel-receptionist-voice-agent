import { WebSocket } from 'ws';
import { makeEar } from './_ear.js';
import { callSettings } from './_call.mjs';
import { speakProvider } from './_voices.js';
import { hasHindi } from './_words.js';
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
const guestClip = async (text) => { const b = Buffer.from(await (await fetch('https://api.deepgram.com/v2/speak?' + new URLSearchParams({ model: 'flux-nikhil-hi', encoding: 'linear16', container: 'none', sample_rate: '16000' }), { method: 'POST', headers: { ...K(), 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) })).arrayBuffer());
  const a = new Int16Array(b.buffer, b.byteOffset, b.length >> 1); let p = 0; for (const x of a) p += (x / 32768) ** 2; return { a, rms: Math.sqrt(p / a.length) }; };
const oldEar = ({ send }) => { const q = new Int16Array(800); return { rest(){}, since: 0, note: '', hear(pcm, level, mine, talking){ send(talking && level < 0.02 ? q : pcm); } }; };
// A call where the guest talks over Ava, with her voice leaking back into the microphone.
async function overtalk(kind, leak, plan){
  const out = [], t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(1) + 's ';
  for (const p of plan){ p.ask = await guestClip(p[0]); p.cut = p[1] ? await guestClip(p[1]) : null; }
  const ws = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', { headers: K() });
  const S = callSettings({ hotel: 'Grand Horizon Hotel', type: 'hotel', lang: 'en-IN', voice: 'lavanya', greeting: 'Good evening, Grand Horizon Hotel, this is Ava. How can I help?' });
  let ready = false, hindi = false, playEnd = 0, gain = 1, played = [], playStart = 0, guest = null, cutAt = 0, stoppedAt = 0, ducks = 0, selfCuts = 0, done = false, heard = [], asked = 0;
  const ear = (kind === 'old' ? oldEar : makeEar)({ send: (p) => ws.readyState === 1 && ws.send(Buffer.from(p.buffer, p.byteOffset, p.byteLength)), duck: (l) => { gain = l ? 0.18 : 1; if (l) ducks++; } });
  const talking = () => playEnd > Date.now();
  ws.on('message', (d, bin) => {
    if (bin){ if (asked && !talking()) out.push(T() + '   reply starts ' + (Date.now() - asked) + ' ms after the guest'); asked = 0; if (!talking()){ playStart = Date.now() + 120; playEnd = playStart; played = []; } played.push(new Int16Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.length))); playEnd += d.length / 48; return; }
    const m = JSON.parse(d.toString());
    if (m.type === 'Welcome') ws.send(JSON.stringify(S));
    if (m.type === 'SettingsApplied') ready = true;
    if (m.type === 'SpeakUpdated') out.push(T() + '   voice language updated');
    if (m.type === 'UserStartedSpeaking'){ if (talking()){ if (cutAt && !stoppedAt) stoppedAt = Date.now(); else if (!cutAt) { selfCuts++; out.push(T() + '   !! she stopped with nobody talking'); } } playEnd = 0; played = []; ear.rest(); }
    if (m.type === 'ConversationText'){ out.push(T() + (m.role === 'user' ? 'GUEST: ' : 'AVA:   ') + m.content); if (m.role === 'user'){ heard.push(m.content); if (hasHindi(m.content) !== hindi){ hindi = !hindi; ws.send(JSON.stringify({ type: 'UpdateSpeak', speak: { provider: speakProvider('en-IN', 'lavanya', hindi) } })); } } }
    if (m.type === 'Error' || m.type === 'Warning') out.push(m.type + ' ' + m.code + ' ' + m.description);
  });
  ws.on('close', () => { done = true; }); ws.on('error', e => out.push(e.message));
  const flat = () => { const n = played.reduce((a, b) => a + b.length, 0), f = new Int16Array(n); let o = 0; for (const p of played){ f.set(p, o); o += p.length; } return f; };
  let cache = null, cacheN = 0;
  const frame = () => {
    if (!ready || done) return;
    const f = new Int16Array(800); let pow = 0; const now = Date.now(), t = talking();
    if (t && played.length !== cacheN){ cache = flat(); cacheN = played.length; }
    for (let i = 0; i < 800; i++){
      let v = (Math.random() - 0.5) * 0.0008;
      if (guest){ const x = guest.a[guest.i++]; if (x === undefined){ if (!guest.isCut) asked = now; else asked = now; guest = null; } else v += x / 32768 * guest.g; }
      if (t && cache){ const k = Math.floor((now - playStart) * 24 + i * 1.5); if (k >= 0 && k < cache.length) v += cache[k] / 32768 * leak * gain; }
      f[i] = Math.max(-1, Math.min(1, v)) * 32767; pow += v * v;
    }
    let mine = 0; if (t && cache) for (let b = 0; b < 11; b++){ const s = Math.floor((now - playStart - b * 50) * 24); let q = 0, c = 0; for (let k = Math.max(0, s); k < Math.min(cache.length, s + 1200); k++){ q += (cache[k] / 32768) ** 2; c++; } if (c) mine = Math.max(mine, Math.sqrt(q / c)); }
    ear.hear(f, Math.sqrt(pow / 800), mine, t, now);
  };
  let next = Date.now(); const loop = setInterval(() => { while (Date.now() >= next){ frame(); next += 50; } }, 10);
  const until = async (fn, ms) => { const s = Date.now(); while (Date.now() - s < ms && !done){ if (fn()) return true; await new Promise(r => setTimeout(r, 15)); } return false; };
  const nap = (ms) => new Promise(r => setTimeout(r, ms));
  await until(() => talking(), 8000); await until(() => !talking(), 12000); await nap(500);
  for (const p of plan){
    guest = { a: p.ask.a, i: 0, g: 0.06 / p.ask.rms }; await until(() => !guest, 9000);
    await until(() => talking(), 8000);
    if (p.cut){ await nap(1300); cutAt = Date.now(); stoppedAt = 0; const was = talking(); guest = { a: p.cut.a, i: 0, g: p[2] / p.cut.rms, isCut: 1 }; out.push(T() + 'GUEST CUTS IN at level ' + p[2] + (was ? '' : ' (she was already quiet)'));
      await until(() => !talking(), 9000); out.push(T() + (stoppedAt ? '>>> stopped ' + (stoppedAt - cutAt) + ' ms after the guest began (their line lasts ' + Math.round(p.cut.a.length / 16) + ' ms)' : '>>> NEVER STOPPED, she finished her line')); await until(() => !guest, 6000); await until(() => talking(), 6000); cutAt = 0; }
    await until(() => !talking(), 15000); await nap(500);
  }
  clearInterval(loop); ws.close();
  out.push('ducked ' + ducks + ' times, stopped for no reason ' + selfCuts + ' times');
  return out.join('\n');
}
export async function GET(req){
  { const u = new URL(req.url).searchParams; if (u.get('cut')){ const lv = (u.get('lv') || '0.05,0.012,0.008').split(',').map(Number);
    const plans = { a: [["What are your room rates?", "Wait wait, is breakfast included?", lv[0]], ["Tell me about the pool and the spa timings.", "Okay stop. Do you have parking?", lv[1]], ["What is your cancellation policy?", "Excuse me, can I book for tomorrow?", lv[2]]],
      b: [["Tell me about all your rooms."], ["Room ka rate kya hai?", "Nahi nahi, breakfast kab milta hai?", lv[1]], ["Can you reduce the price?"], ["What are the pool, spa and gym timings?"]] };
    return new Response(await overtalk(u.get('cut'), Number(u.get('leak') || 0.02), plans[u.get('p') || 'a']), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } }); } }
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
