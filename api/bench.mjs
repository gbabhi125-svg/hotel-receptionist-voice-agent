import { WebSocket } from 'ws';
import { cleaner } from './_clean.mjs'; import { makeEar } from './_ear.mjs'; import { callSettings } from './_call.mjs'; import { speakProvider } from './_voices.js'; import { hasHindi } from './_words.js';
export const maxDuration = 120;
const K = () => ({ Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY });
const clip = async (text) => { const b = Buffer.from(await (await fetch('https://api.deepgram.com/v2/speak?' + new URLSearchParams({ model: 'flux-nikhil-hi', encoding: 'linear16', container: 'none', sample_rate: '48000' }), { method: 'POST', headers: { ...K(), 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) })).arrayBuffer()); const n = b.length >> 1, a = new Float32Array(n); let p = 0; for (let i = 0; i < n; i++){ a[i] = b.readInt16LE(i * 2) / 32768; p += a[i] ** 2; } a.rms = Math.sqrt(p / n); return a; };
export async function GET(req){
  const u = new URL(req.url).searchParams, leak = Number(u.get('leak') || 0.35), lv = Number(u.get('lv') || 0.04), delay = Math.round(Number(u.get('d') || 180) * 48), out = [], t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(1) + 's ';
  const PLAN = [["What are your room rates?", "Wait wait, is breakfast included?"], ["Tell me about the pool and the spa timings.", "Okay stop. Do you have parking?"], ["Room ka rate kya hai?", "Nahi nahi, breakfast kab milta hai?"], ["I want the Deluxe Room from twenty eighth December, for two nights, two people."], ["My name is Rahul, nine eight seven six five zero one two three four."]];
  for (const p of PLAN){ p.ask = await clip(p[0]); p.cut = p[1] ? await clip(p[1]) : null; }
  const ws = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', { headers: K() });
  let ready = false, done = false, hindi = false, gain = 1.25, cutAt = 0, stopped = 0, self = 0, guest = null, asked = 0, played = 0;
  let voice = new Float32Array(48000 * 60), vEnd = 0, pos = 0; const back = new Float32Array(48000), levels = [];       // what she plays, and the way back to the mic
  const talking = () => vEnd > pos;
  const ear = makeEar({ learning: true, send: (p) => ws.readyState === 1 && ws.send(Buffer.from(p.buffer, p.byteOffset, p.byteLength)), duck: (l) => { gain = l ? 0.31 : 1.25; } });
  const mic = cleaner(); mic.got = (m) => { const t = talking(); let top = 0; for (const x of levels.slice(-11)) top = Math.max(top, x); ear.hear(m.pcm, m.level, t ? top : 0, t, Date.now(), m.before); };
  ws.on('message', (d, bin) => {
    if (bin){ if (!talking()){ vEnd = pos + 7680; if (asked){ out.push(T() + '   reply after ' + (Date.now() - asked) + ' ms'); asked = 0; } } const n = d.length >> 1; for (let i = 0; i < n; i++){ const v = d.readInt16LE(i * 2) / 32768, k = vEnd % voice.length; voice[k] = v; voice[(k + 1) % voice.length] = v; vEnd += 2; } return; }
    const m = JSON.parse(d.toString());
    if (m.type === 'Welcome') ws.send(JSON.stringify(callSettings({ hotel: 'Grand Horizon Hotel', type: 'hotel', lang: 'en-IN', voice: 'narrator', greeting: 'Hi, good afternoon! Grand Horizon Hotel, this is Ava. How can I help you?' })));
    if (m.type === 'SettingsApplied') ready = true;
    if (m.type === 'UserStartedSpeaking'){ if (talking()){ if (cutAt && !stopped) stopped = Date.now(); else if (!cutAt){ self++; out.push(T() + '!! stopped with nobody talking'); } } vEnd = pos; ear.rest(); }
    if (m.type === 'ConversationText'){ out.push(T() + (m.role === 'user' ? 'GUEST: ' : 'AVA:   ') + m.content); if (m.role === 'user' && hasHindi(m.content) !== hindi){ hindi = !hindi; ws.send(JSON.stringify({ type: 'UpdateSpeak', speak: { provider: speakProvider('en-IN', 'narrator', hindi) } })); } }
    if (m.type === 'Error' || m.type === 'Warning') out.push(m.type + ' ' + m.code + ' ' + m.description);
  });
  ws.on('close', () => { done = true; }); ws.on('error', e => out.push(e.message));
  const quantum = () => { const ref = new Float32Array(128), m = new Float32Array(128);
    for (let i = 0; i < 128; i++){ const k = pos % voice.length, v = pos < vEnd ? voice[k] * gain : 0; ref[i] = v; const w = pos % back.length; back[w] = Math.tanh(v * 1.4) / 1.4; const e = (x) => back[(w - delay - x + back.length * 2) % back.length]; let s = (e(0) + e(211) * .4 - e(467) * .3 + e(1013) * .2) * leak + (Math.random() - .5) * .002;
      if (guest){ const g = guest.a[guest.i++]; if (g === undefined){ guest = null; asked = Date.now(); } else s += g * guest.g; } m[i] = Math.max(-1, Math.min(1, s)); pos++; }
    if (pos % 2400 < 128){ let p = 0; for (let i = 1; i <= 2400; i++){ const q = pos - i; if (q >= 0 && q < vEnd) p += voice[q % voice.length] ** 2; } levels.push(Math.sqrt(p / 2400)); }
    mic.process([[m], [ref]]); };
  let next = 0; const loop = setInterval(() => { if (!ready || done) return; if (!next) next = Date.now(); while (Date.now() >= next){ quantum(); next += 128 / 48; } }, 8);
  const until = async (f, ms) => { const s = Date.now(); while (Date.now() - s < ms && !done){ if (f()) return true; await new Promise(r => setTimeout(r, 12)); } return false; }, nap = (ms) => new Promise(r => setTimeout(r, ms));
  await until(talking, 8000); await until(() => !talking(), 12000); await nap(500);
  for (const p of PLAN){ guest = { a: p.ask, i: 0, g: lv / p.ask.rms }; await until(() => !guest, 9000); await until(talking, 8000);
    if (p.cut){ await nap(1300); cutAt = Date.now(); stopped = 0; out.push(T() + 'GUEST CUTS IN' + (talking() ? '' : ' (she was already quiet)')); guest = { a: p.cut, i: 0, g: lv / p.cut.rms }; await until(() => !talking(), 9000); out.push(T() + (stopped ? '>>> stopped ' + (stopped - cutAt) + ' ms after the guest began' : '>>> DID NOT STOP')); await until(() => !guest, 6000); await until(talking, 6000); cutAt = 0; }
    await until(() => !talking(), 16000); await nap(500); }
  clearInterval(loop); ws.close(); const st = mic.aec.stats(); out.push('stopped for no reason: ' + self + ' | cancelling: ' + JSON.stringify({ delayMs: st.delayMs, erleDb: st.erleDb && +st.erleDb.toFixed(1) }) + ' mic gain ' + mic.gain.toFixed(1));
  return new Response(out.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
