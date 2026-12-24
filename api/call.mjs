// The live call. The page opens one connection here for the whole conversation: the guest's
// voice goes up, Nidhi's voice and the transcript come down. This relays to Deepgram's Voice Agent
// so the API key stays on the server.

import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { callSettings } from './_call.mjs';
import { speakProvider, isBilingual } from './_voices.js';
import { hasHindi } from './_words.js';

// The guest is done: a goodbye or thanks anywhere, or just "no" to "anything else?".
const DONE = /\b(bye|goodbye|good ?night|thanks|thank you|that'?s (all|it)|nothing else|hang up|dhanyavaad|shukriya|alvida)\b|बाय|धन्यवाद|शुक्रिया|अलविदा|थैंक|बस इतना/i;
const NO = /^(no|nope|nahi|nahin|नहीं|जी नहीं|नहीं जी|बस)[\s.,!।]*$/i;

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
  let agent = null, ready = false, lastHeard = '', hindi = false;
  const began = Date.now();
  const say = (m) => { if (guest.readyState === 1) guest.send(JSON.stringify(m)); };
  const close = (why) => {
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
  guest.on('close', () => { console.log('Call ended after', Math.round((Date.now() - began) / 1000), 's'); close('guest left'); });
  guest.on('error', () => close('guest error'));

  function connect(start){
    if (!speakProvider(start.lang, start.voice)){ say({ type: 'Failed', reason: 'language' }); close('language'); return; }
    const messages = (Array.isArray(start.messages) ? start.messages : [])
      .filter(h => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string' && h.content.trim())
      .slice(-30).map(h => ({ role: h.role, content: h.content.slice(0, 600) }));
    const settings = callSettings({ hotel: start.hotel, type: start.property, lang: start.lang, voice: start.voice, accent: start.accent, greeting: String(start.greeting || '').slice(0, 300) || undefined, messages, site });
    hindi = start.lang === 'hi-IN';
    agent = new WebSocket('wss://agent.deepgram.com/v1/agent/converse', { headers: { Authorization: `Token ${process.env.DEEPGRAM_API_KEY}` } });
    agent.on('message', (data, binary) => {
      if (guest.readyState !== 1) return;
      if (binary){ guest.send(data, { binary: true }); return; }
      const text = data.toString();
      let m;
      try { m = JSON.parse(text); } catch (e) { return; }
      if (m.type === 'Welcome') agent.send(JSON.stringify(settings));
      else if (m.type === 'SettingsApplied'){ ready = true; say({ type: 'Ready' }); }
      else if (m.type === 'FunctionCallRequest'){
        for (const f of m.functions || []){
          if (f.name !== 'end_call') continue;
          if (DONE.test(lastHeard) || NO.test(lastHeard.trim())) say({ type: 'HangUp' });
          else agent.send(JSON.stringify({ type: 'FunctionCallResponse', id: f.id, name: f.name, content: "Not hung up. The guest hasn't said goodbye yet, so ask if they need anything else." }));
        }
      }
      else if (m.type === 'Error' || m.type === 'Warning'){ console.error('Call', m.type, m.code, m.description); if (m.type === 'Error'){ say({ type: 'Failed', reason: m.code }); close('error'); } }
      if (m.type === 'ConversationText' && m.role === 'user'){
        lastHeard = String(m.content || '');
        // Same voice, but Hindi and English each spoken properly. This lands before her reply is ready.
        if (start.accent === 'light' && isBilingual(start.lang) && hasHindi(lastHeard) !== hindi){
          hindi = !hindi;
          agent.send(JSON.stringify({ type: 'UpdateSpeak', speak: { provider: speakProvider(start.lang, start.voice, { accent: 'light', hindi }) } }));
        }
      }
      if (['ConversationText', 'UserStartedSpeaking', 'AgentThinking', 'AgentAudioDone', 'InjectionRefused'].includes(m.type)) guest.send(text);
    });
    agent.on('close', () => close('agent closed'));
    agent.on('error', (e) => { console.error('Call connection failed', e.message); say({ type: 'Failed', reason: 'connect' }); close('agent error'); });
  }
});

export default server;
