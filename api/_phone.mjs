// A phone call with Sini, whichever phone company carries it. Each company wraps the sound in its
// own messages ("way" describes those); the conversation is the same one the website uses.

import { callSettings, followLanguage, openAgent, canLive, isOwn, usual, NOT_YET } from './_call.mjs';
import { saidBye, bothSaidBye } from './_words.js';
import { easeMeera, unpack, pack } from './_sound.js';
import { AVA_VOICES } from './_voices.js';
import { recall, remember, earlier } from './_memory.mjs';

const LIMIT_MS = 280000;          // Vercel closes a connection at five minutes
const AHEAD_MS = 4000;            // how much of her speech to hand over in advance
const VOICE = 'meera', HOTEL = process.env.PHONE_HOTEL || 'Four Leaf Hotels';

const daypart = () => { const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(new Date())); return h < 12 ? 'good morning' : h < 17 ? 'good afternoon' : 'good evening'; };

export function phoneCall(phone, way, live = true, log = false){
  if (live === true) live = usual();
  const voice = isOwn(live) && AVA_VOICES[live] ? live : VOICE;      // the backup's voice
  live = live && canLive('en-IN', live) && live;
  // If the engine can't go on, the backup carries on from the same point, in the same voice when it has it.
  const own = isOwn(live);
  let agent = null, id = '', lastHeard = '', lastSaid = '', leaving = false, spoke = false, busyAt = Date.now(), early = [], turns = 0;
  let rest = Buffer.alloc(0), queue = [], playedTo = 0, pump = null, tail = null;
  let clears = 0, closing = false;
  const ease = voice === VOICE ? easeMeera(8000) : (b) => b;
  const began = Date.now(), language = followLanguage({ hotel: HOTEL, type: 'hotel', lang: 'en-IN' });
  const tell = (m) => { if (phone.readyState === 1 && id) phone.send(JSON.stringify(m)); };
  let caller = '', memo = null, cut = false;
  const close = () => {
    if (!closing && caller && agent && agent.past) remember(caller, agent.past, cut);
    closing = true;
    clearInterval(idle); clearTimeout(limit); clearTimeout(warn); clearTimeout(bye); clearTimeout(pump); clearTimeout(tail);
    if (agent && agent.readyState < 2) agent.close();
    if (phone.readyState < 2) phone.close(1000);
  };

  // Her speech arrives faster than she speaks. Hand it over a few seconds at a time, so the phone
  // company's buffer never overflows and an interruption has little to throw away.
  let fresh = true, first = true, gaps = 0, from = 0; const where = [];
  const send = () => {
    clearTimeout(pump); pump = null;
    while (queue.length && playedTo - Date.now() < AHEAD_MS){
      const next = queue.shift();
      if (typeof next === 'string'){ tell(way.mark(id, next)); continue; }
      // Counted only inside a reply: the silence before she starts one is not a gap.
      if (first) from = Date.now();
      else if (Date.now() - playedTo > 10){ gaps++; if (where.length < 20) where.push(`${Date.now() - playedTo | 0}ms, ${((playedTo - from) / 1000).toFixed(1)}s in`); }
      first = false;
      tell(way.play(id, next));
      playedTo = Math.max(playedTo, Date.now()) + next.length / way.perMs;
    }
    if (queue.length) pump = setTimeout(send, 200);
  };
  // Gemini's voice arrives at talking speed over the internet, so a moment of quiet goes in
  // front of each reply. A late piece then uses that up instead of leaving a gap inside a word.
  const cushion = Buffer.alloc(160 * way.perMs, way.encoding === 'mulaw' ? 255 : 0);
  const play = (sound) => {
    if (live && fresh && !agent.quick) sound = Buffer.concat([cushion, sound]);
    fresh = false;
    rest = rest.length ? Buffer.concat([rest, sound]) : sound;
    while (rest.length >= way.chunk){ queue.push(rest.subarray(0, way.chunk)); rest = rest.subarray(way.chunk); }
    send();
    clearTimeout(tail); if (rest.length >= 320) tail = setTimeout(trickle, Math.max(0, playedTo - Date.now() - 80));
  };
  // The last part of a sentence is often shorter than a full piece. It goes out just before the line
  // runs dry, instead of waiting for word that she has finished, so her last syllable never comes late.
  const trickle = () => { const n = rest.length - rest.length % 320; if (!n || queue.length) return; queue.push(rest.subarray(0, n)); rest = rest.subarray(n); send(); };
  const flush = () => {
    // A sliver that would come after a gap is only a click, so it is left out.
    if (rest.length >= 320 || rest.length && playedTo > Date.now()) queue.push(way.padTail ? Buffer.concat([rest, Buffer.alloc(way.chunk - rest.length)]) : rest);
    rest = Buffer.alloc(0); send(); fresh = first = true;
  };
  // The guest is speaking: stop her. Only when something is still playing, because the phone company can
  // take a moment to act on "clear", and one sent just before she answers wipes out her first word.
  const hush = () => {
    const playing = queue.length || rest.length || playedTo > Date.now() - 300;
    fresh = first = true; clearTimeout(tail); queue = []; rest = Buffer.alloc(0);
    if (playing){ playedTo = Date.now(); clears++; tell(way.clear(id)); }
  };

  // Hang up once the goodbye has been heard: the phone company reports back when playback reaches
  // the mark. If the guest speaks again first, the call carries on.
  let bye = null;
  const finish = () => { clearTimeout(bye); if (leaving){ flush(); queue.push('bye'); send(); bye = setTimeout(close, 12000); } };
  const leave = () => { leaving = true; clearTimeout(bye); bye = setTimeout(finish, 3000); };
  const stay = () => { leaving = false; clearTimeout(bye); };
  const warn = setTimeout(() => { if (agent && agent.readyState === 1) agent.send(JSON.stringify({ type: 'InjectAgentMessage', message: language.now() === 'Hindi' ? 'Ek baat bata doon, yeh call thodi der mein kat jayegi. Aap isi number se mujhe dobara call kar lijiye, hum yahin se aage baat karenge.' : 'Just so you know, this call will drop in a moment. Please call me back from this same number, and we will carry on right from here.' })); }, LIMIT_MS - 35000);
  const limit = setTimeout(() => { cut = true; close(); }, LIMIT_MS);
  // Not a real call, or someone put the phone down without hanging up: don't keep the line open.
  const idle = setInterval(() => { if (Date.now() - busyAt > (agent ? 60000 : 10000)) close(); }, 5000);

  phone.on('message', (data) => {
    let m;
    try { m = JSON.parse(data.toString()); } catch (e) { return; }
    if (m.event === 'start' && !agent){ id = way.id(m); if (!id) return close(); console.log(way.name, 'phone call started'); caller = m.start?.from || m.start?.customParameters?.from || m.start?.caller_id || ''; agent = 1; recall(caller).then(x => { memo = x; agent = null; if (!closing) connect(); }); }
    else if (m.event === 'media' && m.media && m.media.payload){
      const sound = Buffer.from(m.media.payload, 'base64');
      if (agent && agent.ready && agent.readyState === 1) agent.send(sound, { binary: true });
      else if (early.length < 250) early.push(sound);
    }
    else if (m.event === 'stop') close();
    else if (leaving && way.marked(m) === 'bye') close();
  });
  phone.on('close', () => { console.log(way.name, 'phone call ended after', Math.round((Date.now() - began) / 1000), 's, guest turns', turns, `| gaps ${gaps}${where.length ? ' (' + where.join('; ') + ')' : ''}, stopped ${clears} times`, agent && agent.report ? '| ' + agent.report() : ''); close(); });
  phone.on('error', close);

  function connect(past = [], pending = ''){
    const settings = callSettings({ hotel: HOTEL, type: 'hotel', lang: 'en-IN', voice, live, messages: past.length ? past : memo ? memo.past : [], greeting: past.length || pending ? undefined : `Hi, ${daypart()}! Welcome to ${HOTEL}, this is Vara. How can I help you?` });
    settings.audio = { input: { encoding: way.encoding, sample_rate: 8000 }, output: { encoding: way.encoding, sample_rate: 8000, container: 'none' } };
    if (settings.live) settings.live.log = log;
    if (settings.live && memo && !past.length) for (const k in settings.live.prompts) settings.live.prompts[k] += earlier(memo);
    const mine = agent = openAgent(live);
    agent.on('message', (data, binary) => {
      if (binary){ if (!live) data = way.encoding === 'mulaw' ? pack(ease(unpack(data))) : ease(data); spoke = true; busyAt = Math.max(busyAt, Date.now()) + data.length / way.perMs; play(data); return; }
      let m;
      try { m = JSON.parse(data.toString()); } catch (e) { return; }
      if (m.type === 'Welcome') agent.send(JSON.stringify(settings));
      else if (m.type === 'SettingsApplied'){ agent.ready = true; early.forEach(s => agent.send(s, { binary: true })); early = []; if (pending){ agent.send(JSON.stringify({ type: 'InjectUserMessage', content: pending })); pending = ''; } }
      else if (m.type === 'UserStartedSpeaking'){ language.tell(agent); stay(); hush(); }
      else if (m.type === 'AgentAudioDone'){
        language.tell(agent);
        flush();
        // Both have said goodbye, even if she forgot to hang up.
        if (bothSaidBye(lastHeard, lastSaid)) leaving = true;
        if (leaving) finish();
      }
      else if (m.type === 'ConversationText' && m.role === 'user' && m.content){ lastHeard = m.content; lastSaid = ''; busyAt = Date.now(); turns++; language.heard(m.content); }
      else if (m.type === 'ConversationText' && m.role === 'assistant') lastSaid += ' ' + m.content;
      else if (m.type === 'FunctionCallRequest'){
        for (const f of m.functions || []){
          if (f.name !== 'end_call') continue;
          if (saidBye(lastHeard)) leave();
          else agent.send(JSON.stringify({ type: 'FunctionCallResponse', id: f.id, name: f.name, content: NOT_YET }));
        }
      }
      else if (m.type === 'Error'){ console.error('Phone call error', m.code, m.description); close(); }
    });
    agent.on('close', () => {
      // The engine wouldn't take the call, or couldn't go on (its allowance, say): the backup does.
      if (live && (own || !spoke) && !leaving && !closing && mine === agent && phone.readyState === 1){ console.error('New engine unavailable, using the other one', own ? mine.report() : ''); live = false; connect(mine.past, mine.pending); return; }
      if (!leaving) close();
    });
    agent.on('error', (e) => { console.error('Phone call connection failed', e.message); close(); });
  }
}
