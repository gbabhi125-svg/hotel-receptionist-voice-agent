// Sini on Gemini Live 1. One model hears the guest and speaks back directly, so she reacts to tone,
// not just words, and it decides by itself when the guest has finished or is cutting in.
//
// It is wrapped to look like the Deepgram connection the phone line and the website already use
// (same messages in and out), so everything around it stays the same.

import { EventEmitter } from 'node:events';
import { WebSocket } from 'ws';
import { toPhone, unpack, pack } from './_sound.js';

const URL_ = process.env.GEMINI_URL || 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
export const hasLive = () => Boolean(process.env.GEMINI_API_KEY);
export const LIVE_VOICE = process.env.LIVE_VOICE || 'Fola';

// Dollars per million tokens. What was already heard in the call is charged again every turn, at the
// "again" price when Google recognises it.
const PRICE = { hearing: 3, speaking: 12, reading: 0.75, writing: 4.5, hearingAgain: 0.15, readingAgain: 0.0375 };

export class LiveAgent extends EventEmitter {
  readyState = 0;
  #ws; #settings = null; #heard = ''; #said = ''; #talking = false; #guest = false; #toLine = (b) => b; #fromLine = (b) => b; #rate = 16000;
  #began = Date.now(); timeline = [];
  cost = 0; usage = { turns: 0, input: 0, again: 0, output: 0 };

  constructor(){
    super();
    this.#ws = new WebSocket(URL_, { headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY || '' } });
    this.#ws.on('open', () => { this.readyState = 1; this.#tell({ type: 'Welcome' }); });
    this.#ws.on('message', (data) => { let m; try { m = JSON.parse(data.toString()); } catch (e) { return; } this.#got(m); });
    this.#ws.on('close', (code, why) => { this.readyState = 3; this.why = code + ' ' + String(why).slice(0, 200); if (code !== 1000 && code !== 1005) console.error('Gemini closed', code, String(why).slice(0, 200)); this.emit('close'); });
    this.#ws.on('error', (e) => this.emit('error', e));
  }

  close(){ this.readyState = 2; try { this.#ws.close(1000); } catch (e) {} }
  #tell(m){ this.emit('message', Buffer.from(JSON.stringify(m)), false); }
  #put(m){ if (this.#ws.readyState === 1) this.#ws.send(JSON.stringify(m)); }
  #ask(text){ this.#put({ realtimeInput: { text } }); }

  send(data, { binary } = {}){
    if (binary){ this.#put({ realtimeInput: { audio: { data: this.#fromLine(data).toString('base64'), mimeType: 'audio/pcm;rate=' + this.#rate } } }); return; }
    const m = JSON.parse(data);
    if (m.type === 'Settings') this.#start(m);
    else if (m.type === 'InjectUserMessage'){ this.#heard = m.content; this.#ask(m.content); }
    else if (m.type === 'InjectAgentMessage') this.#ask(`(Tell the guest this now, in the language of the call: "${m.message}")`);
    else if (m.type === 'FunctionCallResponse') this.#put({ toolResponse: { functionResponses: [{ id: m.id, name: m.name, response: { result: m.content } }] } });
    // UpdateThink isn't needed: she hears which language the guest is speaking.
  }

  #start(s){
    this.#settings = s;
    const { input, output } = s.audio;
    this.#rate = input.sample_rate;
    if (input.encoding === 'mulaw') this.#fromLine = unpack;
    if (output.sample_rate === 8000){ const down = toPhone(); this.#toLine = output.encoding === 'mulaw' ? (b) => pack(down(b)) : down; }
    this.#put({ setup: {
      model: 'models/gemini-live-1',
      generationConfig: { responseModalities: ['AUDIO'], thinkingConfig: { thinkingLevel: 'MINIMAL' }, speechConfig: { languageCode: 'en-IN', voiceConfig: { prebuiltVoiceConfig: { voiceName: s.live.voice || LIVE_VOICE } } } },
      systemInstruction: { parts: [{ text: s.live.prompt }] },
      tools: [{ functionDeclarations: [{ name: 'end_call', behavior: 'BLOCKING', description: 'Hang up the phone. Only when the guest has just said bye or thank you and has nothing more to ask, after you have said goodbye.' }] }],
      realtimeInputConfig: { automaticActivityDetection: { prefixPaddingMs: 40, silenceDurationMs: 500 }, activityHandling: 'START_OF_ACTIVITY_INTERRUPTS' },
      inputAudioTranscription: {}, outputAudioTranscription: {}
    } });
  }

  // Everything the guest said this turn, passed on the moment she starts to answer.
  #passOn(){ const text = this.#heard.trim(); this.#heard = ''; if (text) this.#tell({ type: 'ConversationText', role: 'user', content: text }); }
  #cutIn(){ this.#talking = false; this.#said = ''; this.#guest = true; this.#tell({ type: 'UserStartedSpeaking' }); }
  #line(last){
    const parts = this.#said.match(/[^.!?।]+[.!?।]+["']?\s*|[^.!?।]+$/g) || [], keep = !last && parts.length && !/[.!?।]["']?\s*$/.test(parts[parts.length - 1]) ? parts.pop() : '';
    this.#said = keep;
    for (const p of parts) if (p.trim()) this.#tell({ type: 'ConversationText', role: 'assistant', content: p.trim() });
  }

  #got(m){
    if (m.setupComplete){
      this.#tell({ type: 'SettingsApplied' });
      const hello = this.#settings.agent.greeting;
      if (hello) this.#ask(`(The guest is on the line. Greet them now, warmly, with exactly these words: "${hello}")`);
    }
    const c = m.serverContent;
    if (c){
      this.#note(c);
      if (c.interrupted) this.#cutIn();
      if (c.inputTranscription && c.inputTranscription.text){
        // The written form of what the guest said can arrive after she has begun to answer it, so it
        // never cuts her off by itself while she is talking. "interrupted" does that.
        if (!this.#talking && !this.#guest && c.inputTranscription.text.trim()) this.#cutIn();
        this.#heard += c.inputTranscription.text;
      }
      if (c.outputTranscription && c.outputTranscription.text){ this.#passOn(); this.#said += c.outputTranscription.text; this.#line(false); }
      for (const p of c.modelTurn && c.modelTurn.parts || []){
        if (!p.inlineData || !p.inlineData.data) continue;
        this.#passOn();
        this.#talking = true; this.#guest = false;
        const sound = this.#toLine(Buffer.from(p.inlineData.data, 'base64'));
        if (sound.length) this.emit('message', sound, true);
      }
      if (c.turnComplete){ this.#passOn(); this.#line(true); if (this.#talking){ this.#talking = false; this.#tell({ type: 'AgentAudioDone' }); } }
    }
    if (m.voiceActivity && /START/.test(m.voiceActivity.type || m.voiceActivity.voiceActivityType || '')) this.#cutIn();
    if (m.toolCall){
      this.#passOn();
      this.#tell({ type: 'FunctionCallRequest', functions: (m.toolCall.functionCalls || []).map(f => ({ id: f.id, name: f.name, arguments: JSON.stringify(f.args || {}) })) });
    }
    if (m.usageMetadata) this.#count(m.usageMetadata);
    if (m.goAway) console.log('Gemini will close the line in', JSON.stringify(m.goAway.timeLeft));
  }

  // What happened when, for checking her timing in the logs.
  #note(c){
    const k = c.interrupted ? 'CUT' : c.inputTranscription ? 'heard' : c.modelTurn ? 'voice' : c.outputTranscription ? 'text' : c.generationComplete ? 'made' : c.turnComplete ? 'done' : Object.keys(c)[0];
    const last = this.timeline[this.timeline.length - 1];
    if (last && last.k === k) last.n++; else if (this.timeline.length < 400) this.timeline.push({ k, t: Date.now() - this.#began, n: 1 });
  }

  #count(u){
    const by = (list, kind) => (list || []).filter(x => (x.modality || '').toUpperCase() === kind).reduce((a, x) => a + (x.tokenCount || 0), 0);
    const hear = by(u.promptTokensDetails, 'AUDIO'), hearAgain = by(u.cacheTokensDetails, 'AUDIO'), read = (u.promptTokenCount || 0) - hear, again = u.cachedContentTokenCount || 0, readAgain = Math.max(0, again - hearAgain);
    const out = u.responseTokenCount || u.candidatesTokenCount || 0, speak = by(u.responseTokensDetails, 'AUDIO'), write = Math.max(0, out - speak) + (u.thoughtsTokenCount || 0);
    this.cost += ((hear - hearAgain) * PRICE.hearing + hearAgain * PRICE.hearingAgain + (read - readAgain) * PRICE.reading + readAgain * PRICE.readingAgain + speak * PRICE.speaking + write * PRICE.writing) / 1e6;
    this.usage.turns++; this.usage.input += u.promptTokenCount || 0; this.usage.again += again; this.usage.output += out;
  }
}
