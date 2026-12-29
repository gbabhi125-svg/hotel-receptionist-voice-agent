// Sini on Gemini Live 1. One model hears the guest and speaks back directly, so she reacts to tone,
// not just words, and it decides by itself when the guest has finished or is cutting in.
//
// It is wrapped to look like the Deepgram connection the phone line and the website already use
// (same messages in and out), so everything around it stays the same.
//
// Google charges for the whole call again with every reply, and past speech costs 20 times more kept
// as sound than as text. So every few replies, in a quiet moment, she moves to a fresh connection
// that has the call so far in writing (set GEMINI_PAID to turn this on). The guest hears nothing of it.

import { EventEmitter } from 'node:events';
import { WebSocket } from 'ws';
import { soFar } from './_receptionist.mjs';
import { toPhone, unpack, pack } from './_sound.js';

const URL_ = process.env.GEMINI_URL || 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
export const hasLive = () => Boolean(process.env.GEMINI_API_KEY) && !process.env.LIVE_OFF;   // LIVE_OFF puts every call back on the other engine
export const LIVE_VOICE = process.env.LIVE_VOICE || 'hi-in-tutor-7';

// Sound tokens held before moving, 400 being about 14 seconds of talk. The free plan costs nothing but
// allows few connections a day, so there she never moves.
const MOVE_AFTER = process.env.GEMINI_PAID ? 400 : Infinity;
// Now and then the model adds a remark about its own reply ("--- (Note: the user asked in Hindi...)") and
// starts to read it out. From that point on nothing more of the reply is played or shown.
const REMARK = /\s*(?:-{2,}|\*{2,}|[([]\s*(?:note|the (?:user|guest|caller)|responding|reply|response|translation|in (?:hindi|english))\b|\bnote:)/i;

const REPLAY_MS = 1000;       // sound heard again by the new connection, so no first word is lost

// Dollars per million tokens. "Again" is Google's price for what it recognises from the last reply.
const PRICE = { hearing: 3, speaking: 12, reading: 0.75, writing: 4.5, hearingAgain: 0.15, readingAgain: 0.0375 };

export class LiveAgent extends EventEmitter {
  readyState = 0;
  #ws = null; #next = null; #settings = null; #calls = []; #recent = []; #closing = false; #stuck = false; #rescues = 0;
  #heard = ''; #said = ''; #line = ''; #talking = false; #guest = false; #cut = false; #tool = false; #hushed = false; #aside = false; #held = 0; #language = 'open'; #using = 'open';
  #first = null; #toLine = (b) => b; #fromLine = (b) => b; #rate = 16000; #began = Date.now();
  timeline = []; cost = 0; moves = 0; usage = { turns: 0, input: 0, again: 0, output: 0, thinking: 0 };

  constructor(){ super(); setImmediate(() => { this.readyState = 1; this.#tell({ type: 'Welcome' }); }); }

  close(){ this.#closing = true; this.readyState = 2; for (const w of [this.#next && this.#next.ws, this.#ws]) try { w && w.close(1000); } catch (e) {} this.#gone(); }
  #gone(){ if (this.readyState === 3) return; this.readyState = 3; this.emit('close'); }
  #tell(m){ this.emit('message', Buffer.from(JSON.stringify(m)), false); }
  #put(m, ws = this.#ws){ if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
  #ask(text){ this.#stay(); this.#put({ realtimeInput: { text } }); }
  #sound(b, ws){ this.#put({ realtimeInput: { audio: { data: b.toString('base64'), mimeType: 'audio/pcm;rate=' + this.#rate } } }, ws); }

  send(data, { binary } = {}){
    if (binary){
      const b = this.#fromLine(data), now = Date.now();
      this.#recent.push([now, b]);
      while (this.#recent.length && !this.#next && now - this.#recent[0][0] > REPLAY_MS) this.#recent.shift();
      this.#sound(b);
      return;
    }
    const m = JSON.parse(data);
    if (m.type === 'Settings') this.#start(m);
    else if (m.type === 'InjectUserMessage'){
      // Typed or tapped during the call. If she is talking, the rest of that is not wanted any more.
      if (this.#talking){ this.#cutIn(); this.#hushed = true; }
      this.#heard = m.content; this.#passOn(); this.#ask(m.content);
    }
    else if (m.type === 'InjectAgentMessage') this.#ask(`(Tell the guest this now, in the language of the call: "${m.message}")`);
    else if (m.type === 'FunctionCallResponse'){ this.#tool = false; this.#put({ toolResponse: { functionResponses: [{ id: m.id, name: m.name, response: { result: m.content } }] } }); }
    else if (m.type === 'UpdateThink'){ this.#language = m.language; this.#tune(); }
  }

  #start(s){
    this.#settings = s; this.#language = this.#using = s.live.language || 'open'; this.#calls = (s.live.messages || []).slice();
    const { input, output } = s.audio;
    this.#rate = input.sample_rate;
    if (input.encoding === 'mulaw') this.#fromLine = unpack;
    if (output.sample_rate === 8000){ const down = toPhone(); this.#toLine = output.encoding === 'mulaw' ? (b) => pack(down(b)) : down; }
    this.#first = () => {
      this.#tell({ type: 'SettingsApplied' });
      const hello = s.agent.greeting;
      if (hello) this.#ask(`(The call has just connected. Say your opening line, these exact words and nothing else: "${hello}")`);
    };
    this.#ws = this.#connect(this.#first);
  }

  #connect(ready){
    const s = this.#settings, ws = new WebSocket(URL_, { headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY || '' } });
    ws.past = soFar(this.#calls);
    ws.on('open', () => this.#put({ setup: {
      model: 'models/gemini-live-1',
      generationConfig: { responseModalities: ['AUDIO'], thinkingConfig: { thinkingLevel: 'MINIMAL' }, speechConfig: { languageCode: this.#language === 'Hindi' ? 'hi-IN' : 'en-IN', voiceConfig: { prebuiltVoiceConfig: { voiceName: s.live.voice || LIVE_VOICE } } } },
      systemInstruction: this.#rules(ws),
      tools: [{ functionDeclarations: [{ name: 'end_call', behavior: 'BLOCKING', description: 'Hang up the phone. Only when the guest has just said bye or thank you and has nothing more to ask, after you have said goodbye.' }] }],
      realtimeInputConfig: { automaticActivityDetection: { startOfSpeechSensitivity: 'START_SENSITIVITY_LOW', endOfSpeechSensitivity: 'END_SENSITIVITY_HIGH', prefixPaddingMs: 60, silenceDurationMs: 500 }, activityHandling: 'START_OF_ACTIVITY_INTERRUPTS' },
      inputAudioTranscription: {}, outputAudioTranscription: {}
    } }, ws));
    ws.on('message', (data) => {
      let m; try { m = JSON.parse(data.toString()); } catch (e) { return; }
      if (m.setupComplete) ready(ws);
      else if (ws === this.#ws) this.#got(m);
    });
    ws.on('error', (e) => { ws.why = e.message; });
    ws.on('close', (code, why) => {
      if (this.#closing) return;
      const reason = `${code} ${String(why).slice(0, 200)} ${ws.why || ''}`.trim();
      if (this.#next && ws === this.#next.ws){
        this.#next = null; this.#stuck = true; console.error('Could not move the call, staying put:', reason); if (this.#ws.readyState > 1) this.#gone(); return; }
      if (ws !== this.#ws) return;
      this.why = reason; console.error('Gemini closed the line:', reason);
      // The line dropped in the middle of a call: pick it up again where it was.
      if (this.usage.turns && !/inactivity/.test(reason) && this.#rescues++ < 3) this.#move(true); else this.#gone();
    });
    return ws;
  }

  // On to a fresh connection. What the guest says meanwhile goes to both, and only the one she is
  // on answers.
  #move(rescue){
    if (this.#next) return;
    const from = Date.now(), language = this.#language;
    this.#note('move');
    const ready = (ws) => {
      if (!this.#next || this.#next.ws !== ws) return;
      const old = this.#ws;
      this.#ws = ws; this.#next = null; this.#held = 0; this.#using = language; this.moves++;
      this.#heard = ''; this.#said = ''; this.#line = ''; this.#guest = false; this.#tool = false; this.#hushed = false;
      for (const [t, b] of this.#recent) if (t >= from - REPLAY_MS) this.#sound(b, ws);
      this.#note('moved-' + language);
      if (old && old.readyState < 2) old.close(1000);
      if (rescue){ this.#talking = false; this.#ask('(The line dropped for a second. Say a quick sorry and ask them to say that again, in the language of the call.)'); }
    };
    this.#next = { ready };
    this.#next.ws = this.#connect(ready);
  }
  #rules(ws){ const s = this.#settings; return { parts: [{ text: (s.live.prompts ? s.live.prompts[this.#language] : s.live.prompt) + ws.past }] }; }
  // The guest has changed language: her instructions are swapped in the middle of the call, so a short
  // answer in the other language ("two nights") doesn't pull her back.
  #tune(){
    if (this.#language === this.#using || this.#next || !this.#ws || this.#ws.readyState !== 1) return;
    this.#using = this.#language; this.#note('now-' + this.#language);
    this.#put({ contextUpdate: { systemInstruction: this.#rules(this.#ws) } });
  }
  #stay(){ if (this.#next){ const w = this.#next.ws; this.#next = null; w.close(1000); this.#note('stayed'); } }

  // Everything the guest said this turn, passed on the moment she starts to answer.
  #passOn(){ const text = this.#heard.trim(); this.#heard = ''; if (text){ this.#calls.push({ role: 'user', content: text }); this.#tell({ type: 'ConversationText', role: 'user', content: text }); } }
  #keep(cut){ const text = this.#line.trim(); this.#line = ''; if (text) this.#calls.push({ role: 'assistant', content: text + (cut ? '... (the guest cut in here)' : '') }); }
  #cutIn(){ this.#aside = false; this.#keep(this.#talking); this.#talking = false; this.#said = ''; this.#guest = true; this.#tell({ type: 'UserStartedSpeaking' }); }
  #sentences(last){
    const parts = this.#said.match(/[^.!?।]+[.!?।]+["']?\s*|[^.!?।]+$/g) || [], keep = !last && parts.length && !/[.!?।]["']?\s*$/.test(parts[parts.length - 1]) ? parts.pop() : '';
    this.#said = keep;
    for (const p of parts) if (p.trim()) this.#tell({ type: 'ConversationText', role: 'assistant', content: p.trim() });
  }

  #got(m){
    let c = m.serverContent, done = false;
    if (c && this.#hushed){
      if (c.interrupted || c.turnComplete) this.#hushed = false;
      this.#note('hushed'); c = null;
    }
    if (c){
      this.#note(c.interrupted ? 'CUT' : c.inputTranscription ? 'heard' : c.modelTurn ? 'voice' : c.outputTranscription ? 'text' : c.generationComplete ? 'made' : c.turnComplete ? 'done' : Object.keys(c)[0]);
      if (c.interrupted || c.inputTranscription || c.modelTurn) this.#stay();
      if (c.interrupted){ this.#cut = true; this.#cutIn(); }
      if (c.inputTranscription && c.inputTranscription.text){
        // The written form of what the guest said can arrive after she has begun to answer it, so it
        // never cuts her off by itself while she is talking. "interrupted" does that.
        if (!this.#talking && !this.#guest && c.inputTranscription.text.trim()) this.#cutIn();
        this.#heard += c.inputTranscription.text;
      }
      if (c.outputTranscription && c.outputTranscription.text && !this.#aside){
        this.#passOn();
        const was = this.#line, all = was + c.outputTranscription.text, at = all.search(REMARK);
        if (at >= 0){ this.#aside = true; this.#note('ASIDE'); console.log('Left out a remark:', all.slice(at, at + 80)); }
        const add = (at < 0 ? all : all.slice(0, Math.max(at, was.length))).slice(was.length);
        this.#line = was + add; this.#said += add; this.#sentences(false);
      }
      for (const p of c.modelTurn && c.modelTurn.parts || []){
        if (!p.inlineData || !p.inlineData.data || this.#aside) continue;
        this.#passOn();
        this.#talking = true; this.#guest = false;
        const sound = this.#toLine(Buffer.from(p.inlineData.data, 'base64'));
        if (sound.length) this.emit('message', sound, true);
      }
      if (c.turnComplete){
        if (!this.hello) this.hello = this.#line.trim();
        this.#passOn(); this.#sentences(true); this.#keep(false); this.#aside = false;
        done = this.#talking && !this.#cut; this.#cut = false;
        if (this.#talking){ this.#talking = false; this.#tell({ type: 'AgentAudioDone' }); }
      }
    }
    if (m.toolCall){
      this.#tool = true; this.#passOn(); this.#note('tool');
      this.#tell({ type: 'FunctionCallRequest', functions: (m.toolCall.functionCalls || []).map(f => ({ id: f.id, name: f.name, arguments: JSON.stringify(f.args || {}) })) });
    }
    if (m.usageMetadata) this.#count(m.usageMetadata);
    if (m.goAway) this.#held = 1e9;
    if (done && !this.#tool && !this.#stuck && !this.#next && this.#held > MOVE_AFTER && this.readyState === 1) this.#move();
  }

  // What happened when, for checking her timing in the logs.
  #note(k){
    const last = this.timeline[this.timeline.length - 1];
    if (last && last.k === k) last.n++; else if (this.timeline.length < 500) this.timeline.push({ k, t: Date.now() - this.#began, n: 1 });
  }
  report(){ return `Gemini $${this.cost.toFixed(4)} ${JSON.stringify({ ...this.usage, moves: this.moves })} "${this.hello || ''}" ${this.timeline.map(x => x.k + (x.n > 1 ? '*' + x.n : '') + '@' + (x.t / 1000).toFixed(1)).join(' ')}`; }

  #count(u){
    const by = (list, kind) => (list || []).filter(x => (x.modality || '').toUpperCase() === kind).reduce((a, x) => a + (x.tokenCount || 0), 0);
    const hear = by(u.promptTokensDetails, 'AUDIO'), hearAgain = by(u.cacheTokensDetails, 'AUDIO'), read = (u.promptTokenCount || 0) - hear, again = u.cachedContentTokenCount || 0, readAgain = Math.max(0, again - hearAgain);
    const out = u.responseTokenCount || u.candidatesTokenCount || 0, speak = by(u.responseTokensDetails, 'AUDIO'), think = u.thoughtsTokenCount || 0;
    this.cost += ((hear - hearAgain) * PRICE.hearing + hearAgain * PRICE.hearingAgain + (read - readAgain) * PRICE.reading + readAgain * PRICE.readingAgain + speak * PRICE.speaking + (Math.max(0, out - speak) + think) * PRICE.writing) / 1e6;
    if (this.#held < 1e9) this.#held = hear + speak;
    this.usage.turns++; this.usage.input += u.promptTokenCount || 0; this.usage.again += again; this.usage.output += out; this.usage.thinking += think;
  }
}
