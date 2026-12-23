import { WebSocket } from 'ws';
import { callSettings } from './_call.mjs';
import { GET as say } from './say.mjs';
export const maxDuration = 120;
const K = () => ({ Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY });
const QUICK = ["Sure, happy to help! So, which dates are you looking at, and how many guests?", "Check-in's from 12 noon, and check-out is 11 in the morning. So, what time are you planning to come in?", "So, the Standard Room is 4,500 rupees a night, the Deluxe Room is 7,800, and the Executive Suite is 12,500. Breakfast's included, and tax is extra.", "Yeah, we have both! The pool's open from 7 in the morning till 9 at night, and the spa is 9 in the morning till 8 in the evening.", "Wi-Fi's free, and the password's on the welcome card in your room. If you can't find it, just give us a call, okay?", "Both, veg and non-veg. And if you need Jain food, just tell us, the kitchen can do that too.", "Yeah, sure, we can arrange that. What's your flight number, and when do you land?", "Just a government ID for each guest. Aadhaar, passport, voter ID or driving licence, any of those is fine.", "Yes, there's a bar, and it's open till about 11 at night.", "Oh no, I'm so sorry about that. Which room are you in, and what's going wrong?", "You can cancel for free up to 48 hours before check-in. After that, it's one night's charge.", "Haan ji, kal ke liye room available hai. Kitne din rukna hai aapko?"];
const hear = async (pcm, lang = 'multi') => { const j = await (await fetch('https://api.deepgram.com/v1/listen?model=nova-3&language=' + lang + '&encoding=linear16&sample_rate=24000&channels=1', { method: 'POST', headers: K(), body: pcm })).json(); const a = j.results && j.results.channels[0].alternatives[0]; return a ? a.confidence.toFixed(2) + ' ' + a.transcript : JSON.stringify(j).slice(0, 100); };
export async function GET(req){
  const u = new URL(req.url).searchParams, head = { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } };
  if (u.getAll('t').length) QUICK.splice(0, 99, ...u.getAll('t'));
  if (u.get('quick')){
    const out = []; for (let i = 0; i < QUICK.length; i += 4) out.push(...await Promise.all(QUICK.slice(i, i + 4).map(async (t) => { const t0 = Date.now(), r = await say(new Request('https://x/api/say?v=5&voice=diya&lang=en-IN&text=' + encodeURIComponent(t))); const b = Buffer.from(await r.arrayBuffer()); let clip = 0; for (let k = 0; k + 1 < b.length; k += 2) if (Math.abs(b.readInt16LE(k)) > 32700) clip++; return r.status + ' ' + (b.length / 48000).toFixed(1) + 's in ' + (Date.now() - t0) + 'ms clipped ' + clip + '\n  SAID  ' + t + '\n  HEARD ' + await hear(b.subarray(0, b.length & ~1)); })));
    return new Response(out.join('\n'), head);
  }
  return new Response(await new Promise((res) => {
    const qs = u.getAll('q').length ? u.getAll('q') : ['Do you have a room for tomorrow?', 'What are your rates?', 'Can you do four thousand?', 'What time does the pool close?', 'Accha, breakfast kab milta hai?', 'Aur parking hai kya?', 'Okay. Is there a bar?', 'Can I get a late check-out?'], out = []; let i = 0, pcm = [], sent = 0, first = 0, t;
    const ws = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', { headers: K() }), end = setTimeout(() => ws.close(), 100000);
    const next = async () => { if (pcm.length){ const p = Buffer.concat(pcm); pcm = []; out.push('  HEARD ' + await hear(p) + (sent ? '  [' + (first - sent) + ' ms]' : '')); } if (i >= qs.length) return ws.close(); out.push('GUEST: ' + qs[i]); first = 0; sent = Date.now(); ws.send(JSON.stringify({ type: 'InjectUserMessage', content: qs[i++] })); };
    ws.on('message', (d, b) => { if (b){ if (!first) first = Date.now(); pcm.push(d); return; } const m = JSON.parse(d.toString()); if (m.type === 'Welcome') ws.send(JSON.stringify(callSettings({ hotel: 'Grand Horizon Hotel & Resort', type: 'hotel', lang: 'en-IN', voice: 'diya', greeting: 'Hi, good afternoon! Grand Horizon Hotel & Resort, this is Ava. How can I help you?' })));
      if (m.type === 'ConversationText' && m.role === 'assistant') out.push('AVA:   ' + m.content); if (m.type === 'Error') out.push('ERROR ' + m.description); if (m.type === 'AgentAudioDone'){ clearTimeout(t); t = setTimeout(next, 700); } });
    ws.on('close', () => { clearTimeout(end); res(out.join('\n')); }); ws.on('error', e => out.push(e.message)); }), head);
}
