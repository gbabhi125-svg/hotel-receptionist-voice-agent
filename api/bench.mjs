import { WebSocket } from 'ws';
export const maxDuration = 120;
const CALLS = {
  mix: ["Hi, what are your room rates?", "थोड़ा कम कीजिए ना।", "Okay, and is the pool open right now?", "I want the Deluxe Room from twenty eighth December, for two nights, two people.", "My name is Rahul, nine eight seven six five zero one two three four.", "हाँ जी, book कर दीजिए।", "Okay thanks, bye."],
  hi: ["नमस्ते, room का rate क्या है?", "थोड़ा कम कीजिए ना, तीन रात रुकना है।", "ठीक है, twenty-fourth से चाहिए, दो लोग हैं, Deluxe Room.", "मेरा नाम राहुल है, number है नौ आठ सात छह पाँच शून्य एक दो तीन चार.", "हाँ जी, book कर दीजिए।", "ठीक है, धन्यवाद, bye."],
  en: ["Hi, what are your room rates?", "Oh, that is a little expensive. Can you reduce it?", "Another hotel is giving me three thousand only.", "Accha, breakfast kitne baje milta hai?", "Okay, and do you have parking?", "Is the pool open now?", "Okay thanks, bye."]
};
export async function GET(req){
  const u = new URL(req.url).searchParams, host = 'hotel-receptionist-voice-agent.vercel.app', out = [], t0 = Date.now();
  const log = (x) => out.push(((Date.now() - t0) / 1000).toFixed(1) + '  ' + x);
  const lines = [];
  for (const text of CALLS[u.get('c') || 'hi']){
    const r = await fetch('https://api.deepgram.com/v2/speak?' + new URLSearchParams({ model: 'flux-nikhil-hi', encoding: 'linear16', container: 'none', sample_rate: '16000' }), { method: 'POST', headers: { Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
    if (!r.ok) return new Response('guest voice ' + r.status + await r.text());
    lines.push(Buffer.from(await r.arrayBuffer()));
  }
  log('guest lines ready');
  const ws = new WebSocket('wss://' + host + '/api/call', { origin: 'https://' + host });
  let sending = null, spoken = 0, playUntil = 0, turn = 0, ready = false, done = false; const silence = Buffer.alloc(1600);
  await new Promise((res) => {
    const stop = setTimeout(() => { log('timeout'); ws.close(); res(); }, 95000);
    const pump = setInterval(() => {
      if (!ready || ws.readyState !== 1) return;
      if (sending){ ws.send(sending.subarray(0, 1600)); sending = sending.subarray(1600); if (!sending.length){ sending = null; spoken = Date.now(); } }
      else { ws.send(silence); if (turn < lines.length && done && Date.now() > playUntil + 200){ done = false; sending = lines[turn++]; } }
    }, 50);
    ws.on('open', () => ws.send(JSON.stringify({ type: 'Start', hotel: 'Grand Horizon Hotel', lang: 'en-IN', greeting: 'Good evening, Grand Horizon Hotel, this is Ava. How can I help?', model: u.get('m') })));
    ws.on('close', (c, r) => { log('closed ' + c + ' ' + r); clearTimeout(stop); clearInterval(pump); res(); }); ws.on('error', e => log('error ' + e.message));
    ws.on('message', (d, b) => {
      if (b){ if (spoken){ log('   (answered in ' + (Date.now() - spoken) + ' ms)'); spoken = 0; } playUntil = Math.max(playUntil, Date.now()) + d.length / 48; return; }
      const m = JSON.parse(d.toString());
      if (m.type === 'Ready') ready = true; if (m.type === 'AgentAudioDone') done = true;
      if (m.type === 'ConversationText') log((m.role === 'user' ? 'GUEST: ' : 'AVA:   ') + m.content); else if (!['UserStartedSpeaking', 'AgentAudioDone', 'AgentThinking'].includes(m.type)) log(m.type + ' ' + (m.reason || ''));
      if (m.type === 'HangUp') setTimeout(() => ws.close(), 300);
    });
  });
  return new Response(out.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
