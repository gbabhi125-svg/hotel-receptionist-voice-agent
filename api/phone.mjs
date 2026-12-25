// Sini on a real phone number. The phone company (Vobiz) asks this address what to do when someone
// calls, gets told to stream the call here, and this passes the sound to and from the same voice
// service the website uses. Phone audio is 8 kHz mu-law in both directions, so nothing is converted.

import http from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { callSettings } from './_call.mjs';
import { saidBye } from './_words.js';

export const maxDuration = 300;
const LIMIT_MS = 280000;
const VOICE = 'meera', HOTEL = process.env.PHONE_HOTEL || 'Grand Horizon Hotel';

// Each call gets its own pass, good for one minute, so nobody can open the audio line without calling.
const sign = (t) => createHmac('sha256', 'sini-phone:' + process.env.DEEPGRAM_API_KEY).update(String(t)).digest('hex').slice(0, 32);
const pass = () => { const t = Date.now(); return `${t}.${sign(t)}`; };
const allowed = (p) => {
  const [t, s] = String(p || '').split('.');
  const want = Buffer.from(sign(t)), got = Buffer.from(String(s || ''));
  return Math.abs(Date.now() - Number(t)) < 60000 && got.length === want.length && timingSafeEqual(got, want);
};

const daypart = () => { const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(new Date())); return h < 12 ? 'good morning' : h < 17 ? 'good afternoon' : 'good evening'; };

const server = http.createServer((req, res) => {
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<Response><Stream bidirectional="true" keepCallAlive="true" contentType="audio/x-mulaw;rate=8000">wss://${host}/api/phone?pass=${pass()}</Stream></Response>`);
});

const wss = new WebSocketServer({
  server, maxPayload: 128 * 1024,
  verifyClient: ({ req }) => allowed(new URL(req.url, 'http://x').searchParams.get('pass'))
});

wss.on('connection', (phone) => {
  let agent = null, id = '', lastHeard = '', lastSaid = '', leaving = false, busyAt = Date.now(), early = [], turns = 0;
  const began = Date.now();
  const tell = (m) => { if (phone.readyState === 1 && id) phone.send(JSON.stringify({ streamId: id, ...m })); };
  const close = () => {
    clearInterval(idle); clearTimeout(limit); clearTimeout(warn); clearTimeout(bye);
    if (agent && agent.readyState < 2) agent.close();
    if (phone.readyState < 2) phone.close(1000);
  };
  // Hang up once the goodbye has been heard: after her last sound is sent, Vobiz reports back when
  // playback reaches this point. If the guest speaks again first, the call carries on.
  let bye = null;
  const finish = () => { clearTimeout(bye); if (leaving){ tell({ event: 'checkpoint', name: 'bye' }); bye = setTimeout(close, 8000); } };
  const leave = () => { leaving = true; clearTimeout(bye); bye = setTimeout(finish, 3000); };
  const stay = () => { leaving = false; clearTimeout(bye); };
  const warn = setTimeout(() => { if (agent && agent.readyState === 1) agent.send(JSON.stringify({ type: 'InjectAgentMessage', message: 'Sorry, this demo line has a five minute limit, so the call will end now. Please ring again if you need anything else.' })); }, LIMIT_MS - 18000);
  const limit = setTimeout(close, LIMIT_MS);
  // Someone put the phone down without hanging up: don't keep an empty line open.
  const idle = setInterval(() => { if (Date.now() - busyAt > 60000) close(); }, 5000);

  phone.on('message', (data) => {
    let m;
    try { m = JSON.parse(data.toString()); } catch (e) { return; }
    if (m.event === 'start' && !agent){ id = m.start && m.start.streamId || m.streamId || ''; console.log('Phone call started'); connect(); }
    else if (m.event === 'media' && m.media && m.media.payload){
      const sound = Buffer.from(m.media.payload, 'base64');
      if (agent && agent.ready && agent.readyState === 1) agent.send(sound, { binary: true });
      else if (early.length < 250) early.push(sound);
    }
    else if (m.event === 'playedStream' && m.name === 'bye' && leaving) close();
  });
  phone.on('close', () => { console.log('Phone call ended after', Math.round((Date.now() - began) / 1000), 's, guest turns', turns); close(); });
  phone.on('error', close);

  function connect(){
    const settings = callSettings({ hotel: HOTEL, type: 'hotel', lang: 'en-IN', voice: VOICE, greeting: `Hi, ${daypart()}! ${HOTEL}, this is Sini. How can I help you?` });
    settings.audio = { input: { encoding: 'mulaw', sample_rate: 8000 }, output: { encoding: 'mulaw', sample_rate: 8000, container: 'none' } };
    agent = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', { headers: { Authorization: `Token ${process.env.DEEPGRAM_API_KEY}` } });
    agent.on('message', (data, binary) => {
      if (binary){
        busyAt = Date.now() + data.length / 8;
        for (let i = 0; i < data.length; i += 480) tell({ event: 'playAudio', media: { contentType: 'audio/x-mulaw', sampleRate: 8000, payload: data.subarray(i, i + 480).toString('base64') } });
        return;
      }
      let m;
      try { m = JSON.parse(data.toString()); } catch (e) { return; }
      if (m.type === 'Welcome') agent.send(JSON.stringify(settings));
      else if (m.type === 'SettingsApplied'){ agent.ready = true; early.forEach(s => agent.send(s, { binary: true })); early = []; }
      else if (m.type === 'UserStartedSpeaking'){ stay(); tell({ event: 'clearAudio' }); }
      else if (m.type === 'AgentAudioDone'){
        // Both have said goodbye, even if she forgot to hang up.
        if (saidBye(lastHeard) && /\b(bye|goodbye|good ?night|have a (great|good|nice|lovely|wonderful)|alvida|shubh)\b/i.test(lastSaid)) leaving = true;
        if (leaving) finish();
      }
      else if (m.type === 'ConversationText' && m.role === 'user' && m.content){ lastHeard = m.content; lastSaid = ''; busyAt = Date.now(); turns++; }
      else if (m.type === 'ConversationText' && m.role === 'assistant') lastSaid += ' ' + m.content;
      else if (m.type === 'FunctionCallRequest'){
        for (const f of m.functions || []){
          if (f.name !== 'end_call') continue;
          if (saidBye(lastHeard)) leave();
          else agent.send(JSON.stringify({ type: 'FunctionCallResponse', id: f.id, name: f.name, content: "Not hung up. The guest hasn't said goodbye yet, so ask if they need anything else." }));
        }
      }
      else if (m.type === 'Error'){ console.error('Phone call error', m.code, m.description); close(); }
    });
    agent.on('close', () => { if (!leaving) close(); });
    agent.on('error', (e) => { console.error('Phone call connection failed', e.message); close(); });
  }
});

export default server;
