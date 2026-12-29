// Sini put together from separate parts: Deepgram writes down what the guest says, Gemini Flash-Lite
// decides the reply, Sarvam speaks it. Each is paid for only while it is used, which costs far less
// than one company doing all three.
//
// It is wrapped to look like the Deepgram connection the phone line and the website already use
// (same messages in and out), so everything around it stays the same.

import { EventEmitter } from 'node:events';
import http from 'node:http';
import https from 'node:https';
import { WebSocket } from 'ws';
import { callLanguage, forVoice, saidBye } from './_words.js';
import { toPhone, unpack, pack } from './_sound.js';

const LISTEN = process.env.LISTEN_URL || 'wss://api.deepgram.com/v1/listen';
const THINK = process.env.THINK_URL || 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent?alt=sse';
const SPEAK = (process.env.SARVAM_URL || 'https://api.sarvam.ai') + '/text-to-speech/stream';

export const OWN_VOICES = ['aparna_hi_customer', 'ishita_enhi_companion', 'shalini_enhi_companion', 'aarti_hi_customer', 'simran_enhi_customer'];
export const isOwn = (voice) => OWN_VOICES.includes(voice);
export const hasOwn = () => Boolean(process.env.DEEPGRAM_API_KEY && process.env.GEMINI_API_KEY && process.env.SARVAM_API_KEY);

// Prices in rupees, at 93.5 to the dollar: a minute of listening, a million tokens read and written, a character spoken.
const PRICE = { hear: 0.0048 * 93.5, read: 0.3 * 93.5 / 1e6, again: 0.03 * 93.5 / 1e6, write: 2.5 * 93.5 / 1e6, speak: 20 / 10000 };

const PAUSE_MS = 250;         // silence after which she starts to work out a reply
const QUIET_MS = 1100;        // no new words for this long also counts, for a guest in a noisy place
const RATE = 24000, PER_MS = 48;

// Small noises people make while listening. They don't stop her.
const NODS = new Set('hmm hm mm mhm uh um ah oh ok okay haan han ha ji achha acha accha right theek thik hai yeah हम्म हं हूँ हूं अं ओके हाँ हां जी अच्छा ठीक है ओह'.split(' '));
const plain = (text) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N} ]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
const onlyNods = (text) => plain(text).every(w => NODS.has(w));

// Has the guest stopped in the middle of something? Then she gives them longer.
const NUMBER = { zero: 1, oh: 1, one: 1, two: 1, three: 1, four: 1, five: 1, six: 1, seven: 1, eight: 1, nine: 1, double: 1, triple: 1, 'जीरो': 1, 'ज़ीरो': 1, 'वन': 1, 'टू': 1, 'थ्री': 1, 'फोर': 1, 'फ़ोर': 1, 'फाइव': 1, 'फाइव्ह': 1, 'सिक्स': 1, 'सेवन': 1, 'एट': 1, 'नाइन': 1, 'एक': 1, 'दो': 1, 'तीन': 1, 'चार': 1, 'पांच': 1, 'पाँच': 1, 'छह': 1, 'सात': 1, 'आठ': 1, 'नौ': 1 };
const digitsIn = (text) => plain(text).reduce((n, w) => n + (/^\d+$/.test(w) ? w.length : NUMBER[w] || 0), 0);
const HANGING = /(?:^|\s)(and|or|but|to|the|a|an|for|with|is|my|name is|number is|because|so|from|और|या|लेकिन|मेरा|मेरी|मेरा नाम|नंबर|नंबर है|कि|से|के|की|का|के लिए)[\s,]*$/i;
function patience(text){
  const n = digitsIn(text);
  if (n >= 4 && n < 10) return 1500;
  return HANGING.test(text.replace(/[.।]+$/, '')) ? 1100 : 0;
}

// Kept open between replies, so none of them waits for a new connection.
const lines = { 'https:': new https.Agent({ keepAlive: true, maxSockets: 20 }), 'http:': new http.Agent({ keepAlive: true }) };
function ask(url, headers, body, signal, fresh){
  const u = new URL(url), data = body ? JSON.stringify(body) : '';
  return new Promise((ok, no) => {
    const r = (u.protocol === 'http:' ? http : https).request(u, { method: body ? 'POST' : 'HEAD', agent: fresh ? false : lines[u.protocol], signal, headers: { ...headers, ...(body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}) } }, (res) => {
      res.again = r.reusedSocket;
      if (!body || res.statusCode < 300) return ok(res);
      let why = ''; res.on('data', d => { why += d; }); res.on('end', () => no(new Error(res.statusCode + ' ' + why.replace(/\s+/g, ' ').slice(0, 300)))); res.on('error', no);
    });
    r.on('error', no); r.end(data);
  });
}
// Now and then a request just hangs. If nothing has come back in good time, the same thing is asked again on a
// new connection, and whichever answers first is used.
async function askTwice(url, headers, body, signal, after){
  const tries = [], began = Date.now(), one = (fresh) => { const stop = new AbortController(); tries.push(stop); return ask(url, headers, body, AbortSignal.any([signal, stop.signal]), fresh).then(res => ({ res, stop, fresh })); };
  const first = one(false); let timer;
  const second = new Promise((ok, no) => { timer = setTimeout(() => one(true).then(ok, no), after); first.catch(() => { clearTimeout(timer); if (signal.aborted) no(signal.reason); else one(true).then(ok, no); }); });
  second.catch(() => {});
  const won = await Promise.any([first, second]).catch(e => { throw e.errors ? e.errors[0] : e; }).finally(() => clearTimeout(timer));
  for (const t of tries) if (t !== won.stop) t.abort();
  won.res.took = `${won.fresh ? 'second try, ' : ''}${won.res.again ? 'open line, ' : 'new line, '}${Date.now() - began} ms`;
  return won.res;
}
const warm = () => { for (const url of [THINK, SPEAK]) ask(new URL('/', url).href, {}).then(r => r.resume(), () => {}); };

export class OwnAgent extends EventEmitter {
  readyState = 0; quick = true;
  #s = null; #ears = null; #early = []; #sent = 0; #ticker = null; #falls = 0;
  #history = []; #language = 'open'; #toLine = (b) => b; #began = Date.now();
  #done = []; #now = []; #used = 0; #before = ''; #quiet = null; #guest = false; #lastWord = 0;
  #turn = null; #until = 0;
  #count = { turns: 0, read: 0, again: 0, written: 0, spoken: 0 }; #times = []; #hello = '';

  constructor(){ super(); setImmediate(() => { this.readyState = 1; this.#tell({ type: 'Welcome' }); }); }

  close(){
    if (this.readyState === 3) return;
    this.readyState = 3; clearInterval(this.#ticker); clearTimeout(this.#quiet); this.#drop();
    if (this.#ears) try { this.#ears.close(1000); } catch (e) {}
    this.emit('close');
  }
  #tell(m){ this.emit('message', Buffer.from(JSON.stringify(m)), false); }

  send(data, { binary } = {}){
    if (binary) return this.#hear(data);
    const m = JSON.parse(data);
    if (m.type === 'Settings') this.#start(m);
    else if (m.type === 'InjectUserMessage'){ this.#cutIn(); this.#take(); this.#before = ''; this.#reply(m.content, 0); }
    else if (m.type === 'InjectAgentMessage'){ this.#cutIn(); this.#say(m.message); }
  }

  #start(s){
    this.#s = s; this.#language = s.live.language || 'open';
    this.#history = (s.live.messages || []).map(m => ({ role: m.role, content: m.content }));
    const { output } = s.audio;
    if (output.sample_rate === 8000){ const down = toPhone(); this.#toLine = output.encoding === 'mulaw' ? (b) => pack(down(b)) : down; }
    this.#tell({ type: 'SettingsApplied' });
    if (s.agent.greeting) this.#say(s.agent.greeting); else warm();
  }

  // ---- Listening

  #hear(data){
    if (!this.#s) return;
    this.#sent += data.length;
    if (!this.#ears) this.#listen();
    if (this.#ears.readyState === 1) this.#ears.send(data); else if (this.#early.length < 500) this.#early.push(data);
    this.#last = Date.now();
  }
  #last = 0;
  #listen(){
    const { input } = this.#s.audio, q = new URLSearchParams({ model: 'nova-3', language: 'hi', encoding: input.encoding, sample_rate: input.sample_rate, channels: 1, interim_results: true, endpointing: PAUSE_MS, punctuate: true });
    for (const w of this.#s.agent.listen.provider.keyterms || []) q.append('keyterm', w);
    const ws = this.#ears = new WebSocket(LISTEN + '?' + q, { headers: { Authorization: 'Token ' + process.env.DEEPGRAM_API_KEY } });
    this.#used = 0; this.#done = []; this.#now = [];
    ws.on('open', () => { this.#early.forEach(b => ws.send(b)); this.#early = []; });
    ws.on('message', (d) => { let m; try { m = JSON.parse(d.toString()); } catch (e) { return; } if (m.type === 'Results' && ws === this.#ears) this.#heard(m); });
    ws.on('error', (e) => { console.error('Listening failed', e.message); });
    ws.on('close', (code) => {
      if (this.readyState !== 1 || ws !== this.#ears) return;
      this.#ears = null;
      console.error('Listening stopped', code);
      if (this.#falls++ > 3) this.close();
    });
    clearInterval(this.#ticker);
    this.#ticker = setInterval(() => { if (this.#ears && this.#ears.readyState === 1 && Date.now() - this.#last > 4000) this.#ears.send('{"type":"KeepAlive"}'); }, 4000);
  }

  // Words come with the moment they were said. Any she has already answered are skipped when they
  // come round again.
  #heard(m){
    const best = m.channel && m.channel.alternatives && m.channel.alternatives[0] || {};
    const words = (best.words || []).filter(w => w.start >= this.#used - 0.02);
    const was = this.#text();
    if (m.is_final){ this.#done.push(...words); this.#now = []; } else this.#now = words;
    const text = this.#text(), talking = this.#until - Date.now();
    if (!text){ if (!was) return; }
    if (text && text !== was){
      this.#lastWord = Date.now();
      if (talking > 600 && onlyNods(text)){ if (m.speech_final) this.#take(); return; }
      if (!this.#guest){ this.#guest = true; this.#cutIn(); warm(); }
      // Still talking: whatever she was about to answer was not the whole of it.
      else if (this.#turn && !this.#turn.out){ this.#before = this.#turn.heard; this.#drop(); }
      clearTimeout(this.#quiet); this.#quiet = setTimeout(() => this.#answer(), QUIET_MS);
    }
    if (m.speech_final && text) this.#answer();
  }
  #text(){ return [...this.#done, ...this.#now].map(w => w.punctuated_word || w.word).join(' ').trim(); }
  #take(){
    const all = [...this.#done, ...this.#now], text = this.#text();
    if (all.length) this.#used = all[all.length - 1].end;
    this.#done = []; this.#now = []; clearTimeout(this.#quiet);
    return text;
  }
  #answer(){
    const text = [this.#before, this.#take()].filter(Boolean).join(' ').trim();
    this.#before = '';
    if (!text) return;
    if (this.#until - Date.now() > 600 && onlyNods(text)) return;
    this.#drop();
    this.#reply(text, patience(text) && this.#lastWord + patience(text));
  }

  // The guest is speaking. If she was, she stops there and remembers how far she got.
  #cutIn(){
    const t = this.#turn, left = this.#until - Date.now();
    if (t && t.out && left > 0){
      const part = Math.max(0, 1 - left / Math.max(1, t.ms)), said = t.text.trim().split(/\s+/);
      const upto = said.slice(0, Math.round(said.length * part)).join(' ');
      if (t.line){ if (upto) t.line.content = upto + '...'; else this.#history = this.#history.filter(x => x !== t.line); }
    }
    if (t && !t.out && t.heard) this.#before = t.heard;
    this.#drop(); this.#until = 0;
    this.#tell({ type: 'UserStartedSpeaking' });
  }
  #drop(){ const t = this.#turn; this.#turn = null; if (t){ t.over = true; t.stop.abort(); } }

  // ---- Thinking

  #new(heard, wait){ return this.#turn = { heard, wait: wait || 0, from: Date.now(), stop: new AbortController(), parts: [], text: '', ms: 0, out: false, over: false, whole: false, line: null, bye: false }; }

  async #reply(heard, wait){
    const t = this.#new(heard, wait);
    this.#guest = false; clearTimeout(this.#quiet);
    t.language = callLanguage(heard, this.#language);
    for (let go = 0; go < 3 && !t.over; go++){
      try { await this.#think(t, go > 0 && t.bye); } catch (e) { if (t.over) return; console.error('Thinking failed', e.message); await new Promise(r => setTimeout(r, 250)); }
      if (t.over) return;
      // She wanted to hang up, but the guest hasn't said goodbye: ask for a proper reply.
      if (t.text.trim() || (t.bye && saidBye(heard))) break;
    }
    if (t.over) return;
    if (!t.text.trim()) this.#part(t, t.bye && saidBye(heard) ? (t.language === 'Hindi' ? 'शुक्रिया, नमस्ते!' : 'Thank you, bye!') : (t.language === 'Hindi' ? 'Sorry, फिर से बोलिए?' : 'Sorry, could you say that again?'));
    t.whole = true; this.#play(t);
  }

  async #think(t, noBye){
    const contents = [];
    for (const m of [...this.#history, { role: 'user', content: t.heard }]){
      const role = m.role === 'user' ? 'user' : 'model';
      if (!contents.length && role === 'model') contents.push({ role: 'user', parts: [{ text: '(The phone rings and you pick up.)' }] });
      if (contents.length && contents[contents.length - 1].role === role) contents[contents.length - 1].parts[0].text += ' ' + m.content;
      else contents.push({ role, parts: [{ text: m.content }] });
    }
    const res = await askTwice(THINK, { 'x-goog-api-key': process.env.GEMINI_API_KEY }, {
      systemInstruction: { parts: [{ text: this.#s.live.prompts[t.language] }] }, contents,
      ...(noBye ? {} : { tools: [{ functionDeclarations: [{ name: 'end_call', description: 'Hang up the phone. Only when the guest has just said bye or thank you and has nothing more to ask. Say your goodbye in the same turn.' }] }] }),
      generationConfig: { temperature: 0.4, maxOutputTokens: 400, thinkingConfig: { thinkingLevel: 'MINIMAL' } }
    }, t.stop.signal, 900);
    if (/second/.test(res.took)) console.log('Thinking:', res.took);
    let rest = '', waiting = '', usage = null;
    res.setEncoding('utf8');
    for await (const d of res){
      rest += d;
      const got = rest.split(/\r?\n/); rest = got.pop();
      for (const line of got){
        if (!line.startsWith('data:')) continue;
        let m; try { m = JSON.parse(line.slice(5)); } catch (e) { continue; }
        if (m.usageMetadata) usage = m.usageMetadata;
        for (const p of m.candidates && m.candidates[0] && m.candidates[0].content && m.candidates[0].content.parts || []){
          if (p.functionCall && p.functionCall.name === 'end_call') t.bye = true;
          if (!p.text || p.thought) continue;
          if (!t.thought) t.thought = Date.now() - t.from;
          waiting += p.text;
        }
        // Her first sentence goes to be spoken as soon as it is there; the rest follows in one piece.
        const first = !t.parts.length && waiting.match(/^([\s\S]{10,}?(?<!\b(?:a|p|Rs|Mr|Dr|Mrs|No))[.!?।]+)\s+\S/);
        if (first && !t.over){ this.#part(t, first[1]); waiting = waiting.slice(first[1].length); }
      }
    }
    if (usage){ const again = usage.cachedContentTokenCount || 0; this.#count.read += (usage.promptTokenCount || 0) - again; this.#count.again += again; this.#count.written += (usage.candidatesTokenCount || 0) + (usage.thoughtsTokenCount || 0); }
    if (waiting.trim() && !t.over) this.#part(t, waiting);
  }

  // ---- Speaking

  // A line that isn't an answer: the greeting, or a notice.
  #say(text){ const t = this.#new('', 0); t.language = this.#language; this.#part(t, text); t.whole = true; this.#play(t); }

  #part(t, text){
    text = text.replace(/[*_#`"“”()[\]]/g, '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    const p = { text, sound: [], end: false, bad: false };
    t.text += (t.text ? ' ' : '') + text; t.parts.push(p);
    const spoken = forVoice(text);
    this.#count.spoken += spoken.length;
    (async () => {
      for (let go = 0; go < 2 && !t.over; go++){
        try {
          const res = await askTwice(SPEAK, { 'api-subscription-key': process.env.SARVAM_API_KEY }, { text: spoken, language_code: /[\u0900-\u097F]/.test(spoken) ? 'hi-IN' : 'en-IN', model: 'bulbul:v4-flash', speaker: this.#s.live.voice, enable_preprocessing: true, output_audio_codec: 'linear16', speech_sample_rate: RATE }, t.stop.signal, 1200);
          if (/second/.test(res.took)) console.log('Speaking:', res.took);
          let odd = null, started = false;
          for await (let b of res){
            if (odd){ b = Buffer.concat([odd, b]); odd = null; }
            if (b.length & 1){ odd = Buffer.from(b.subarray(b.length - 1)); b = b.subarray(0, b.length - 1); }
            if (!started){
              // The quiet before her first word is only a delay.
              let i = 0; while (i < b.length && Math.abs(b.readInt16LE(i)) < 500) i += 2;
              if (i >= b.length) continue;
              started = true; b = b.subarray(Math.max(0, i - (p === t.parts[0] ? 40 : 160) * PER_MS));
            }
            p.sound.push(b); this.#play(t);
          }
          break;
        } catch (e) { if (t.over) return; console.error('Speaking failed', e.message); if (p.sound.length) break; if (go) p.bad = true; }
      }
      p.end = true; this.#play(t);
    })();
  }

  // Hands over whatever is ready, in order. Nothing goes out before the guest has clearly finished.
  #play(t){
    if (t.over || t !== this.#turn || t.finished) return;
    if (!t.out && t.wait > Date.now()){ clearTimeout(t.timer); t.timer = setTimeout(() => this.#play(t), t.wait - Date.now() + 5); return; }
    if (!t.out && t.parts.length && t.parts.every(p => p.bad) && t.whole){ this.close(); return; }
    for (const p of t.parts){
      while (p.sound.length){
        const b = p.sound.shift();
        if (!t.out) this.#begin(t);
        if (!p.told){ p.told = true; this.#tell({ type: 'ConversationText', role: 'assistant', content: p.text }); }
        const ms = b.length / PER_MS; t.ms += ms; this.#until = Math.max(this.#until, Date.now()) + ms;
        const out = this.#toLine(b); if (out.length) this.emit('message', out, true);
        if (t.over) return;
      }
      if (!p.end) return;
    }
    if (!t.whole) return;
    if (!t.out) this.#begin(t);
    t.finished = true;
    if (t.line) t.line.content = t.text;
    if (t.bye && saidBye(t.heard)) this.#tell({ type: 'FunctionCallRequest', functions: [{ id: 'bye', name: 'end_call', arguments: '{}' }] });
    this.#tell({ type: 'AgentAudioDone' });
  }
  #begin(t){
    t.out = true; this.#until = 0;
    if (t.heard){
      this.#count.turns++; this.#language = t.language;
      this.#times.push(`${t.thought || 0}/${Date.now() - t.from}`);
      this.#history.push({ role: 'user', content: t.heard });
      this.#tell({ type: 'ConversationText', role: 'user', content: t.heard });
    } else if (!this.#hello) this.#hello = `${Date.now() - t.from} ms`;
    this.#history.push(t.line = { role: 'assistant', content: t.text });
  }

  // What the call cost and how long she took: to her first word written / to her first sound.
  report(){
    const a = this.#s ? this.#s.audio.input : { sample_rate: 16000 }, minutes = this.#sent / (a.sample_rate * (a.encoding === 'mulaw' ? 1 : 2)) / 60, c = this.#count;
    const hear = minutes * PRICE.hear, think = c.read * PRICE.read + c.again * PRICE.again + c.written * PRICE.write, speak = c.spoken * PRICE.speak, all = hear + think + speak, long = (Date.now() - this.#began) / 60000;
    return `Own ₹${all.toFixed(2)} = ₹${(all / long).toFixed(2)}/min (hearing ${hear.toFixed(2)}, thinking ${think.toFixed(2)}, speaking ${speak.toFixed(2)}) ${JSON.stringify(c)} greeting ${this.#hello} replies ${this.#times.join(' ')}`;
  }
}
