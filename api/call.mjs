// The live call. The page opens one connection here for the whole conversation: the guest's
// voice goes up, Sini's voice and the transcript come down. This relays to Deepgram's Voice Agent
// so the API key stays on the server.

import http from 'node:http';
import { WebSocketServer } from 'ws';
import { callSettings, followLanguage, openAgent, canLive, isOwn, usual, NOT_YET } from './_call.mjs';
import { speakProvider, isBilingual, AVA_VOICES } from './_voices.js';
import { easeMeera } from './_sound.js';
import { hasHindi, saidBye, bothSaidBye } from './_words.js';

export const maxDuration = 300;
const LIMIT_MS = 285000;          // the page reconnects with the history if a call runs longer

const server = http.createServer((req, res) => { res.statusCode = 426; res.end('WebSocket only'); });

const wss = new WebSocketServer({
  server,
  maxPayload: 128 * 1024,
  verifyClient: ({ req }) => {
    try { return new URL(req.headers.origin).host === (req.headers['x-forwarded-host'] || req.headers.host); } catch (e) { return false; }
  }
});

wss.on('connection', (guest, req) => {
  const site = req.headers['x-forwarded-host'] || req.headers.host;
  let agent = null, ready = false, lastHeard = '', lastSaid = '', hindi = false, language = null;
  const began = Date.now();
  const say = (m) => { if (guest.readyState === 1) guest.send(JSON.stringify(m)); };
  let closing = false;
  const close = (why) => {
    closing = true;
    clearTimeout(limit);
    clearTimeout(waiting);
    if (agent && agent.readyState < 2) agent.close();
    if (guest.readyState < 2) guest.close(1000, why);
  };
  const limit = setTimeout(() => { say({ type: 'Renew' }); close('renew'); }, LIMIT_MS);
  const waiting = setTimeout(() => close('no start'), 10000);

  guest.on('message', (data, binary) => {
    if (binary){ if (ready && agent.readyState === 1) agent.send(data, { binary: true }); return; }
    let m;
    try { m = JSON.parse(data.toString()); } catch (e) { return; }
    if (m.type === 'Start' && !agent){ clearTimeout(waiting); connect(m); return; }
    if (m.type === 'Say' && ready && typeof m.text === 'string'){
      agent.send(JSON.stringify({ type: 'InjectUserMessage', content: m.text.slice(0, 600) }));
    }
  });
  guest.on('close', () => { console.log('Call ended after', Math.round((Date.now() - began) / 1000), 's', agent && agent.report ? '| ' + agent.report() : ''); close('guest left'); });
  guest.on('error', () => close('guest error'));

  function connect(start, backup = false){
    if (!speakProvider(start.lang, start.voice)){ say({ type: 'Failed', reason: 'language' }); close('language'); return; }
    const messages = (Array.isArray(start.messages) ? start.messages : [])
      .filter(h => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string' && h.content.trim())
      .slice(-30).map(h => ({ role: h.role, content: h.content.slice(0, 600) }));
    // "1" means her usual voice; anything else is a voice to try.
    const wish = String(start.live || '').replace(/[^\w-]/g, '').slice(0, 80), asked = wish === '1' ? usual() : wish, live = !backup && asked && canLive(start.lang, asked) ? asked : false;
    if (!live && isOwn(asked)) start = { ...start, voice: asked };
    const settings = callSettings({ live, hotel: start.hotel, type: start.property, lang: start.lang, voice: start.voice, accent: start.accent, greeting: String(start.greeting || '').slice(0, 300) || undefined, messages, site });
    hindi = start.lang === 'hi-IN';
    language = followLanguage({ hotel: start.hotel, type: start.property, lang: start.lang, messages });
    agent = openAgent(live);
    let spoke = false;
    const ease = !live && isBilingual(start.lang) && !(start.voice in AVA_VOICES && start.voice !== 'meera') ? easeMeera(24000) : null;
    agent.on('message', (data, binary) => {
      if (guest.readyState !== 1) return;
      if (binary){ spoke = true; guest.send(ease ? ease(data) : data, { binary: true }); return; }
      const text = data.toString();
      let m;
      try { m = JSON.parse(text); } catch (e) { return; }
      if (m.type === 'Welcome') agent.send(JSON.stringify(settings));
      else if (m.type === 'SettingsApplied'){ say({ type: ready ? 'Voice' : 'Ready', voice: live ? 'live' : 'usual' }); ready = true; if (start.pending) agent.send(JSON.stringify({ type: 'InjectUserMessage', content: start.pending })); }
      else if (m.type === 'FunctionCallRequest'){
        for (const f of m.functions || []){
          if (f.name !== 'end_call') continue;
          if (saidBye(lastHeard)) say({ type: 'HangUp' });
          else agent.send(JSON.stringify({ type: 'FunctionCallResponse', id: f.id, name: f.name, content: NOT_YET }));
        }
      }
      else if (m.type === 'Error' || m.type === 'Warning'){ console.error('Call', m.type, m.code, m.description); if (m.type === 'Error'){ say({ type: 'Failed', reason: m.code }); close('error'); } }
      if (m.type === 'AgentAudioDone' || m.type === 'UserStartedSpeaking') language.tell(agent);
      if (m.type === 'ConversationText' && m.role === 'assistant') lastSaid += ' ' + m.content;
      if (m.type === 'AgentAudioDone' && bothSaidBye(lastHeard, lastSaid)) say({ type: 'HangUp' });
      if (m.type === 'ConversationText' && m.role === 'user'){
        lastHeard = String(m.content || '');
        lastSaid = '';
        language.heard(lastHeard);
        // Same voice, but Hindi and English each spoken properly. This lands before her reply is ready.
        if (start.accent === 'light' && isBilingual(start.lang) && hasHindi(lastHeard) !== hindi){
          hindi = !hindi;
          agent.send(JSON.stringify({ type: 'UpdateSpeak', speak: { provider: speakProvider(start.lang, start.voice, { accent: 'light', hindi }) } }));
        }
      }
      if (['ConversationText', 'UserStartedSpeaking', 'AgentThinking', 'AgentAudioDone', 'InjectionRefused'].includes(m.type)) guest.send(text);
    });
    agent.on('close', () => {
      // Google wouldn't take the call (its daily limit, say): the other engine answers instead.
      if (isOwn(live) && !closing && guest.readyState === 1){
        // The backup carries on from the same point in the same voice.
        console.error('New engine unavailable, using the other one', agent.report());
        connect({ ...start, voice: live, messages: agent.past, greeting: agent.past.length || agent.pending ? '' : start.greeting, pending: agent.pending }, true); return;
      }
      if (live && !spoke && guest.readyState === 1){
        if (start.typed || start.only){ say({ type: 'Failed', reason: 'voice busy' }); close('voice busy'); return; }
        console.error('New engine unavailable, using the other one'); connect(start, true); return;
      }
      close('agent closed');
    });
    agent.on('error', (e) => { console.error('Call connection failed', e.message); say({ type: 'Failed', reason: 'connect' }); close('agent error'); });
  }
});

export default server;
