import { WebSocket } from 'ws';
import vobiz from './phone.mjs';
import exotel from './exotel.mjs';
export const maxDuration = 200;
const H = () => ({ Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY }), V = { rahul: '393dd459-f8d8-4c3e-a86b-ec43a1113d0b', preeti: '92da9281-7cf3-4c61-be0f-face03a3312f' };
const SCRIPTS = {
  a: ['rahul', ['Hi, do you have a room for tomorrow?', 'What are your rates?', ['cut', 'Wait, wait, only the Deluxe Room please.'], 'अच्छा, breakfast कब मिलता है?', 'Okay, thank you, bye.']],
  b: ['preeti', ['नमस्ते, कल के लिए एक कमरा चाहिए, कितना लगेगा?', ['cut', 'एक मिनट, parking है क्या?'], 'I want to book the Deluxe for two nights from tomorrow.', 'My name is Priya, and my number is nine eight four five zero one two three four five.', "No, that's all, thank you."]] };
const make = (v, text, encoding) => new Promise((res) => { const pcm = [], ws = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', { headers: H() }), end = setTimeout(() => ws.close(), 30000);
  ws.on('message', (d, b) => { if (b) return pcm.push(d); const m = JSON.parse(d.toString()); if (m.type === 'Welcome') ws.send(JSON.stringify({ type: 'Settings', audio: { input: { encoding: 'linear16', sample_rate: 16000 }, output: { encoding, sample_rate: 8000, container: 'none' } }, agent: { greeting: text, listen: { provider: { type: 'deepgram', model: 'nova-3', version: 'v1' } }, think: { provider: { type: 'google', model: 'gemini-3.5-flash-lite' }, prompt: 'Stay silent.' }, speak: { provider: { type: 'cartesia', model_id: 'sonic-3.6', voice: { mode: 'id', id: V[v] }, language: 'hi' } } } })); if (m.type === 'AgentAudioDone' || m.type === 'Error') ws.close(); });
  ws.on('close', () => { clearTimeout(end); res(Buffer.concat(pcm)); }); ws.on('error', () => {}); });
const hear = async (b, encoding) => { const j = await (await fetch('https://api.deepgram.com/v1/listen?model=nova-3&language=hi&smart_format=false&encoding=' + encoding + '&sample_rate=8000&channels=1', { method: 'POST', headers: H(), body: b })).json(); return j.results?.channels[0].alternatives[0].transcript ?? JSON.stringify(j).slice(0, 150); };
export async function GET(req){
  const u = new URL(req.url).searchParams, [v, lines] = SCRIPTS[u.get('s') || 'a'], log = [], EX = u.get('via') === 'exotel', enc = EX ? 'linear16' : 'mulaw', line = EX ? exotel : vobiz, port = EX ? 8098 : 8099, F = EX ? 320 : 160, SIL = EX ? 0 : 0xff, PER = EX ? 16 : 8;
  const clips = await Promise.all(lines.map(l => make(v, Array.isArray(l) ? l[1] : l, enc)));
  if (!line.listening) await new Promise(r => line.listen(port, '127.0.0.1', r));
  let ws;
  if (u.get('live')){ const t = Date.now(), site = 'hotel-receptionist-voice-agent.vercel.app';
    if (EX){ log.push(await (await fetch('https://' + site + '/api/exotel')).text()); ws = new WebSocket('wss://' + site + '/api/exotel?sample-rate=8000'); }
    else { const xml = await (await fetch('https://' + site + '/api/phone', { method: 'POST' })).text(); log.push(xml.replace(/pass=[^<]*/, 'pass=...')); ws = new WebSocket(xml.match(/>(wss:[^<]*)</)[1]); }
    ws.on('open', () => log.push('LIVE site answered in ' + (Date.now() - t) + ' ms')); ws.on('unexpected-response', (q, r) => log.push('LIVE site refused ' + r.statusCode)); }
  else if (EX){ log.push(await (await fetch('http://127.0.0.1:' + port + '/api/exotel')).text()); ws = new WebSocket('ws://127.0.0.1:' + port + '/api/exotel'); }
  else { const xml = await (await fetch('http://127.0.0.1:' + port + '/api/phone', { method: 'POST' })).text(); const bad = await new Promise(r => { const w = new WebSocket('ws://127.0.0.1:' + port + '/api/phone?pass=1.x'); w.on('open', () => r('LET IN')); w.on('error', e => r('refused')); }); log.push('stranger without a pass ' + bad); ws = new WebSocket('ws://127.0.0.1:' + port + '/api/phone?' + xml.match(/\?(pass=[^<]*)</)[1]); }
  const t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(1); let over = 0, queueEnd = 0, said = [], turn = 0, sending = null, pos = 0, spokeEnd = 0, waitFirst = false, big = 0, cutAt = 0, closed = false;
  await new Promise((done) => {
    const stop = setTimeout(() => ws.close(), 110000);
    ws.on('open', () => EX ? (ws.send('{"event":"connected"}'), ws.send(JSON.stringify({ event: 'start', sequence_number: '1', stream_sid: 's1', start: { stream_sid: 's1', call_sid: 'c1', account_sid: 'a', from: '0', to: '1', custom_parameters: {}, media_format: { encoding: 'base64', sample_rate: '8000', bit_rate: '128kbps' } } }))) : ws.send(JSON.stringify({ sequenceNumber: 0, event: 'start', start: { callId: 'c1', streamId: 's1', accountId: 'a', tracks: ['inbound'], mediaFormat: { encoding: 'audio/x-mulaw', sampleRate: 8000 } } })));
    ws.on('message', (d) => { const m = JSON.parse(d.toString()); if ((EX ? m.stream_sid : m.streamId) !== 's1') log.push('WRONG STREAM ID'); if (EX && m.media && Buffer.from(m.media.payload, 'base64').length % 320) log.push('BAD CHUNK'); if (queueEnd - Date.now() > 5000) over = Math.max(over, queueEnd - Date.now()); m.event = { media: 'playAudio', clear: 'clearAudio', mark: 'checkpoint' }[m.event] || m.event; if (m.mark) m.name = m.mark.name;
      if (m.event === 'playAudio'){ const b = Buffer.from(m.media.payload, 'base64'); big = Math.max(big, b.length); if (waitFirst){ waitFirst = false; log.push(`   she starts ${Date.now() - spokeEnd} ms after the guest stops`); } queueEnd = Math.max(queueEnd, Date.now()) + b.length / PER; said.push(b); }
      if (m.event === 'clearAudio'){ if (queueEnd > Date.now() + 100){ log.push(`   ${at()}s she is cut off, ${cutAt ? Date.now() - cutAt + ' ms after the guest began' : 'NOBODY SPOKE'}`); } queueEnd = Date.now(); if (!EX) ws.send(JSON.stringify({ event: 'clearedAudio', streamId: 's1' })); }
      if (m.event === 'checkpoint') setTimeout(() => { if (ws.readyState === 1) ws.send(JSON.stringify(EX ? { event: 'mark', stream_sid: 's1', mark: { name: m.name } } : { event: 'playedStream', name: m.name })); }, Math.max(0, queueEnd - Date.now())); });
    ws.on('close', () => { clearTimeout(stop); closed = true; log.push(`${at()}s line closed, sound left unplayed ${Math.max(0, queueEnd - Date.now())} ms`); done(); });
    let quietSince = 0;
    const tick = async () => { let next = Date.now(); while (!closed){
      const talking = queueEnd > Date.now(), cut = Array.isArray(lines[turn]);
      if (talking || waitFirst) quietSince = Date.now();
      if (!sending && turn < lines.length && said.length && (cut ? talking && queueEnd - Date.now() > 1500 && queueEnd > 0 : !talking && !waitFirst && Date.now() - quietSince > 900)){
        const b = Buffer.concat(said); said = []; hear(b, enc).then(t => log.push(`   (she had said: ${t})`)); sending = clips[turn]; pos = 0; cutAt = cut ? Date.now() : 0; log.push(`${at()}s GUEST${cut ? ' cuts in' : ''}: ${cut ? lines[turn][1] : lines[turn]}`); turn++; }
      let f = Buffer.alloc(F, SIL); if (sending){ f = Buffer.concat([sending.subarray(pos, pos + F), Buffer.alloc(F, SIL)]).subarray(0, F); pos += F; if (pos >= sending.length){ sending = null; spokeEnd = Date.now(); waitFirst = true; } }
      if (ws.readyState === 1) ws.send(JSON.stringify(EX ? { event: 'media', sequence_number: '2', stream_sid: 's1', media: { chunk: '1', timestamp: '0', payload: f.toString('base64') } } : { event: 'media', streamId: 's1', media: { track: 'inbound', timestamp: String(Date.now()), chunk: 1, payload: f.toString('base64') } }));
      next += 20; const w = next - Date.now(); if (w > 0) await new Promise(r => setTimeout(r, w)); } };
    tick();
  });
  if (said.length) log.push('   (last words: ' + await hear(Buffer.concat(said), enc) + ')');
  await new Promise(r => setTimeout(r, 1500)); log.push('largest chunk ' + big + ' bytes, most sound waiting ' + over + ' ms over 5 s');
  return new Response(log.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
