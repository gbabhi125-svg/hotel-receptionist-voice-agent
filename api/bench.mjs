import { WebSocket } from 'ws';
import { callSettings } from './_call.mjs';
import { GET as say } from './say.mjs';
import { POST as chat } from './chat.mjs';
export const maxDuration = 120;
const K = () => ({ Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY });
const CALLS = {
  a: ["Hi, what are your room rates?", "Is there a bar? Till what time?", "What time is breakfast?", "Accha, and pool timing?", "Breakfast kitne baje milta hai?", "Okay, and what is the check-out time?", "I want the Deluxe Room from twenty eighth December, for two nights, two people.", "My name is Rahul, nine eight seven six five zero one two three four."],
  c: ["Namaste ji, what is the room rate?", "Accha, is breakfast included?", "Ek night ka price kya hai?", "Okay ji, and do you have a gym?", "Hello, namaste, I want to book a room for tomorrow.", "Arre, room service hai kya?", "Accha okay. How far is the airport?", "Namaste, is the bar open now?"],
  d: ["Room ka rate kya hai?", "Gym kab tak khula hai?", "Is the bar open right now?", "Room service hai kya abhi?", "Okay, what time is check-in?"],
  e: ["Breakfast kitne baje milta hai?", "Accha, and pool timing?", "Accha, spa timing?", "Thoda kam karo na.", "Accha okay, parking?", "Theek hai, and check-out time?", "Bar timing?", "Kab khulta hai bar?"],
  b: ["Namaste, do you have rooms available for tomorrow?", "Can you do it for less?", "Is the spa open now?", "थोड़ा कम कीजिए ना, तीन रात रुकना है।", "Is airport pickup there?", "What is your cancellation policy?", "Okay thanks, bye."]
};
const Q = ["Check-in is from 12 noon, and check-out is at 11 in the morning. What time do you expect to arrive?", "The Deluxe Room is 4,500 rupees a night, the Premier Suite is 7,800 rupees, and the Executive Suite is 12,500 rupees. That's plus tax, with breakfast included.", "Yes, we have both. The pool is open from 7 in the morning till 9 at night, and the spa from 9 in the morning till 8 in the evening.", "Yes, we have a bar, and it's open till about 11 at night.", "You can cancel free of charge up to 48 hours before check-in. After that, we charge one night."];
async function hear(pcm){
  const r = await fetch('https://api.deepgram.com/v1/listen?model=nova-3&language=multi&encoding=linear16&sample_rate=24000&channels=1&numerals=false', { method: 'POST', headers: K(), body: pcm });
  const j = await r.json(); return j.results ? j.results.channels[0].alternatives[0].transcript : JSON.stringify(j);
}
export async function GET(req){
  const u = new URL(req.url).searchParams, c = u.get('c'), out = [];
  const done = () => new Response(out.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  if (c === 'q'){
    out.push(...await Promise.all(Q.map(async t => { const r = await say(new Request('https://x/api/say?lang=en-IN&voice=preeti&text=' + encodeURIComponent(t))); return 'HEARD: ' + await hear(Buffer.from(await r.arrayBuffer())); })));
    return done();
  }
  if (c === 't'){
    const past = [{ role: 'user', content: 'breakfast kab milta hai?' }, { role: 'assistant', content: 'Subah saat se saadhe das tak.' }];
    for (const t of ["Is there a bar on-site?", "What time is check-in?", "kitna hai room ka?", "executive suite ka rate batao", "gym kab khulta hai?", "When does the bar open?", "cancel karna ho toh?", "acha, and the pool?", "Can you reduce it?"]){
      const r = await chat(new Request('https://x/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', origin: 'https://x', host: 'x', 'x-forwarded-host': 'x' }, body: JSON.stringify({ hotel: 'Grand Horizon Hotel', type: 'hotel', lang: 'en-IN', messages: [...past, { role: 'user', content: t }] }) }));
      const j = await r.json(); out.push(t + '  =>  ' + (j.reply || JSON.stringify(j)));
    }
    return done();
  }
  const lines = await Promise.all(CALLS[c].map(async text => Buffer.from(await (await fetch('https://api.deepgram.com/v2/speak?' + new URLSearchParams({ model: 'flux-nikhil-hi', encoding: 'linear16', container: 'none', sample_rate: '16000' }), { method: 'POST', headers: { ...K(), 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) })).arrayBuffer())));
  const ws = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', { headers: K() });
  const voice = []; let sending = null, spoken = 0, playUntil = 0, turn = 0, ready = false, over = false; const silence = Buffer.alloc(1600);
  await new Promise(res => {
    const stop = setTimeout(() => ws.close(), 95000);
    const pump = setInterval(() => {
      if (!ready || ws.readyState !== 1) return;
      if (sending){ ws.send(sending.subarray(0, 1600)); sending = sending.subarray(1600); if (!sending.length){ sending = null; spoken = Date.now(); } }
      else { ws.send(silence); if (over && Date.now() > playUntil + 200){ if (turn < lines.length){ over = false; sending = lines[turn++]; } else ws.close(); } }
    }, 50);
    ws.on('close', () => { clearTimeout(stop); clearInterval(pump); res(); }); ws.on('error', e => out.push('error ' + e.message));
    ws.on('message', (d, b) => {
      if (b){ if (spoken){ out.push('   (' + (Date.now() - spoken) + ' ms)'); spoken = 0; } voice.push(d); playUntil = Math.max(playUntil, Date.now()) + d.length / 48; return; }
      const m = JSON.parse(d.toString());
      if (m.type === 'Welcome') ws.send(JSON.stringify(callSettings({ hotel: 'Grand Horizon Hotel', type: 'hotel', lang: 'en-IN', greeting: 'Good evening, Grand Horizon Hotel, this is Ava. How can I help?' })));
      if (m.type === 'SettingsApplied') ready = true; if (m.type === 'AgentAudioDone') over = true;
      if (m.type === 'ConversationText') out.push((m.role === 'user' ? 'GUEST: ' : 'AVA:   ') + m.content); if (m.type === 'FunctionCallRequest' || m.type === 'Error'){ out.push(m.type); ws.close(); }
    });
  });
  out.push('HEARD: ' + await hear(Buffer.concat(voice)));
  return done();
}
