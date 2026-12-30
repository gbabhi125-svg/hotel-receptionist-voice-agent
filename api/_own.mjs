// Sini put together from separate parts: Deepgram writes down what the guest says, Gemini Flash-Lite
// decides the reply, _facts.mjs checks it against the hotel's facts, and Murf's Neeta (or Cartesia's
// Aadhya) speaks it. Each is paid for only while it is used, and any of them can be swapped without touching the rest.
//
// It is wrapped to look like the Deepgram connection the phone line and the website already use
// (same messages in and out), so everything around it stays the same.

import { EventEmitter, once } from 'node:events';
import http from 'node:http';
import https from 'node:https';
import { WebSocket } from 'ws';
import { callLanguage, saidBye } from './_words.js';
import { deal } from './_fourleaf.mjs';
import { brief, check, notes, spoken } from './_facts.mjs';
import { AVA_VOICES } from './_voices.js';
import { toPhone, unpack, pack, onlyGuest } from './_sound.js';

const LISTEN = process.env.LISTEN_URL || 'wss://api.deepgram.com/v1/listen';
const THINK = process.env.THINK_URL || 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const MURF = process.env.MURF_URL || 'https://us-east.api.murf.ai/v1/speech/stream';
const SPEAK = process.env.CARTESIA_URL || 'wss://api.cartesia.ai/tts/websocket?cartesia_version=2026-08-14';

// Whose voice each one is, and dollars per million characters spoken.
const MOUTHS = {
  neeta: { from: 'murf', id: 'hi-IN-neeta', price: 10, key: 'MURF_API_KEY' },
  vara: { from: 'murf', id: 'cln_017985489815991Y1_017986178082062EK', price: 10, key: 'MURF_API_KEY' },
  anisha: { from: 'murf', id: 'en-IN-anisha', price: 10, key: 'MURF_API_KEY' },
  aadhya: { from: 'cartesia', id: AVA_VOICES.aadhya, price: 50, key: 'CARTESIA_API_KEY' }
};
export const isOwn = (voice) => Object.hasOwn(MOUTHS, voice);
// Aadhya speaks through the original engine unless OWN_ON is set.
export const hasOwn = (voice) => isOwn(voice) && Boolean(process.env.DEEPGRAM_API_KEY && process.env.GEMINI_API_KEY && process.env[MOUTHS[voice].key]) && (voice !== 'aadhya' || Boolean(process.env.OWN_ON));

// Who does the thinking, best first. Each has its own allowance; when one is used up or slow to answer, the
// next takes that reply. The same checks apply to all of them. Dollars per million tokens read and written.
const BRAINS = [
  { name: 'flash-lite 3.5', model: 'gemini-3.5-flash-lite', read: 0.3, write: 2.5, extra: { reasoning_effort: 'none' } },
  { name: 'flash-lite 3.1', model: 'gemini-3.1-flash-lite', read: 0.25, write: 1.5, extra: { reasoning_effort: 'none' } },
  { name: 'flash 3', model: 'gemini-3-flash-preview', read: 0.5, write: 3, extra: { reasoning_effort: 'minimal' } }
].map(b => ({ ...b, url: THINK, key: 'GEMINI_API_KEY' }));
const FULL = 1900;            // a reply needs about this much of the minute's allowance
const SLOW_MS = 350;          // no answer by then: the next one is asked too, and the first to begin is used

// Rupees, at 93.5 to the dollar, for a minute of listening.
const HEAR = 0.0048 * 93.5;

const PAUSE_MS = 250;         // silence after which she starts to work out a reply
const QUIET_MS = 1100;        // no new words for this long also counts, for a guest in a noisy place
const RATE = 24000, PER_MS = 48;
const SAID = new Map();

// Small noises people make while listening. They don't stop her.
const NODS = new Set('hmm hm mm mhm uh um ah oh ok okay haan han ha ji achha acha accha right theek thik hai yeah हम्म हं हूँ हूं अं ओके हाँ हां जी अच्छा ठीक है ओह'.split(' '));
const plain = (text) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N} ]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
const onlyNods = (text) => plain(text).every(w => NODS.has(w));

// Has the guest stopped in the middle of something? Then she gives them longer.
const NUMBER = { zero: 1, oh: 1, one: 1, two: 1, three: 1, four: 1, five: 1, six: 1, seven: 1, eight: 1, nine: 1, double: 1, triple: 1, 'जीरो': 1, 'ज़ीरो': 1, 'वन': 1, 'टू': 1, 'थ्री': 1, 'फोर': 1, 'फ़ोर': 1, 'फाइव': 1, 'फाइव्ह': 1, 'सिक्स': 1, 'सेवन': 1, 'एट': 1, 'नाइन': 1, 'एक': 1, 'दो': 1, 'तीन': 1, 'चार': 1, 'पांच': 1, 'पाँच': 1, 'छह': 1, 'सात': 1, 'आठ': 1, 'नौ': 1 };
const digitsIn = (text) => plain(text).reduce((n, w) => n + (/^\d+$/.test(w) ? w.length : NUMBER[w] || 0), 0);
const HANGING = /(?:^|\s)(and|or|but|to|the|a|an|for|with|is|my|name is|number is|because|so|from|और|या|लेकिन|मेरा|मेरी|मेरा नाम|नंबर|नंबर है|कि|से|के|की|का|के लिए)[\s,]*$/i;
// A sentence that has come to its end gets a full stop from the speech recognition; one that hasn't, waits.
function patience(text){
  const n = digitsIn(text);
  if (n >= 4 && n < 10) return 1500;
  if (HANGING.test(text.replace(/[.।]+$/, ''))) return 1300;
  if (/^(?:\S+\s+)?(?:that|that's|this|it|it's|i|i'm|i'd|we|so|can|could|what|वो|ये|यह|मैं|मुझे|हम|तो)[.,।\s]*$/i.test(text.trim())) return 1300;      // "That..." ("'s all, thank you")
  return /[.?!।]\s*$/.test(text) ? 300 : 1000;
}

// Kept open between replies, so none of them waits for a new connection.
const lines = { 'https:': new https.Agent({ keepAlive: true, maxSockets: 20 }), 'http:': new http.Agent({ keepAlive: true }) };
function ask(url, headers, body, signal){
  const u = new URL(url), data = body ? JSON.stringify(body) : '';
  return new Promise((ok, no) => {
    const r = (u.protocol === 'http:' ? http : https).request(u, { method: body ? 'POST' : 'HEAD', agent: lines[u.protocol], signal, headers: { ...headers, ...(body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}) } }, (res) => {
      if (!body || res.statusCode < 300) return ok(res);
      let why = ''; res.on('data', d => { why += d; }); res.on('end', () => no(Object.assign(new Error(res.statusCode + ' ' + why.replace(/\s+/g, ' ').slice(0, 300)), { status: res.statusCode, wait: Number(res.headers['retry-after']) || 0 }))); res.on('error', no);
    });
    r.on('error', no); r.end(data);
  });
}
const warm = (url = THINK) => { ask(new URL('/', url).href, {}).then(r => r.resume(), () => {}); };

// Murf's voices. Each sentence is a request of its own, and they are handed over in order. It takes and
// gives the same messages as the Cartesia connection, so the rest of the call can't tell them apart.
// Indian names are written in Hindi letters for her voice, so she says them the Indian way.
const NAMES = [[/\bVara\b/g, 'वरा'], [/\bSiddha\b/gi, 'सिद्धा'], [/\bManjh?awali\b/gi, 'मंझावली'], [/\bFaridabad\b/gi, 'फ़रीदाबाद'], [/\bHaryana\b/gi, 'हरियाणा'], [/\bVaranasi\b/gi, 'वाराणसी'], [/\bUttar Pradesh\b/gi, 'उत्तर प्रदेश'], [/\bKashi Vishwanath\b/gi, 'काशी विश्वनाथ'], [/\bJasana\b/gi, 'जसाना'], [/\bAkbarpur\b/gi, 'अकबरपुर'], [/\bNizamuddin\b/gi, 'निज़ामुद्दीन'], [/\bCantonment\b/gi, 'कैंटोनमेंट']];
const SAY = (t) => NAMES.reduce((s, [r, w]) => s.replace(r, w), t);
class MurfMouth extends EventEmitter {
  readyState = 1; #id; #turns = new Map();
  constructor(id){ super(); this.#id = id; warm(MURF); }
  close(){ this.readyState = 3; for (const t of this.#turns.values()) t.stop.abort(); this.#turns.clear(); }
  #tell(m){ if (this.readyState === 1) this.emit('message', JSON.stringify(m)); }
  send(data){
    const m = JSON.parse(data), id = m.context_id;
    if (m.cancel){ const t = this.#turns.get(id); if (t){ t.stop.abort(); this.#turns.delete(id); } return; }
    let t = this.#turns.get(id);
    if (!t) this.#turns.set(id, t = { stop: new AbortController(), line: Promise.resolve() });
    const text = m.transcript.replace('\u2063', '').trim(), gap = m.transcript.startsWith('\u2063');
    if (gap) t.line = t.line.then(() => this.#tell({ type: 'chunk', context_id: id, data: Buffer.alloc(RATE).toString('base64') }));      // half a second before the next hotel
    if (text){ const coming = this.#fetch(text, t.stop.signal); coming.catch(() => {}); t.line = t.line.then(async () => {
      let rest = Buffer.alloc(0);      // a piece can end in the middle of a sample
      for await (let b of await coming){ b = Buffer.concat([rest, b]); const n = b.length & ~1; rest = b.subarray(n); if (n) this.#tell({ type: 'chunk', context_id: id, data: b.subarray(0, n).toString('base64') }); }
    }); }
    if (!m.continue) t.line = t.line.then(() => { this.#turns.delete(id); this.#tell({ type: 'done', context_id: id }); });
    t.line.catch((e) => { if (t.stop.signal.aborted) return; t.stop.abort(); this.#turns.delete(id); this.#tell({ type: 'error', context_id: id, status_code: e.status || 0, title: 'Murf', message: e.message.slice(0, 200) }); });
  }
  // Now and then a request hangs. If no sound has come back in 700 ms the same words are asked for again,
  // and whichever answers first is used.
  #fetch(text, signal){
    const said = SAY(text), body = { text: said, voiceId: this.#id, locale: /[\u0900-\u0963]/.test(said.replace(/वरा/g, '')) ? 'hi-IN' : 'en-IN', model: 'falcon-2.1', format: 'PCM', sampleRate: RATE };
    return new Promise((ok, no) => {
      const tries = []; let open = 0, won = false, timer;
      const go = () => {
        clearTimeout(timer);
        if (won || signal.aborted) return;
        if (tries.length > 2){ timer = setTimeout(() => { if (!won){ tries.forEach(x => x.abort()); no(new Error('no answer')); } }, 2500); return; }
        const stop = new AbortController(); tries.push(stop); open++;
        timer = setTimeout(go, 700);
        ask(MURF, { 'api-key': process.env.MURF_API_KEY }, body, AbortSignal.any([signal, stop.signal])).then(async (res) => {
          res.on('error', () => {}); await once(res, 'readable');
          if (won){ res.destroy(); return; }
          won = true; clearTimeout(timer); tries.forEach(x => { if (x !== stop) x.abort(); });
          if (tries.length > 1) console.log('Voice asked', tries.length, 'times');
          ok(res);
        }).catch((e) => {
          open--;
          if (won) return;
          const final = signal.aborted || e.status && e.status !== 429 && e.status < 500 || tries.length > 2;
          if (final){ if (!open){ clearTimeout(timer); no(e); } return; }
          clearTimeout(timer); timer = setTimeout(go, 150);
        });
      };
      go();
    });
  }
}

export class OwnAgent extends EventEmitter {
  #offer; #held = null;
  readyState = 0; quick = true;
  #s = null; #ears = null; #early = []; #sent = 0; #ticker = null; #falls = 0;
  #history = []; #language = 'open'; #toLine = (b) => b; #began = Date.now();
  #done = []; #now = []; #used = 0; #before = ''; #quiet = null; #guest = false; #lastWord = 0;
  #turn = null; #until = 0;
  #count = { turns: 0, read: 0, written: 0, spoken: 0, fixed: 0 }; #times = []; #hello = ''; #by = {};
  #thought = 0; #lost = ''; #near = null; #mouth = null; #waiting = []; #n = 0; #mouthFalls = 0;

  constructor(){ super(); setImmediate(() => { this.readyState = 1; this.#tell({ type: 'Welcome' }); }); }

  close(){
    if (this.readyState === 3) return;
    if (this.#turn && !this.#turn.out) this.#lost = this.#turn.heard;
    this.readyState = 3; clearInterval(this.#ticker); clearTimeout(this.#quiet); clearTimeout(this.#offer); this.#drop();
    for (const w of [this.#ears, this.#mouth]) if (w) try { w.close(1000); } catch (e) {}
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
    if (output.sample_rate === 8000){ const down = toPhone(0.8); this.#toLine = output.encoding === 'mulaw' ? (b) => pack(down(b)) : down; }
    this.#open(); warm();
    // The first question to each model is always the slowest, so it is asked during the greeting, not when the guest is waiting.
    for (const b of BRAINS.slice(0, 2)) if (!(b.until > Date.now())) ask(b.url, { Authorization: 'Bearer ' + process.env[b.key] }, { model: b.model, stream: true, max_tokens: 1, ...b.extra, messages: [{ role: 'system', content: s.live.prompts.open }, { role: 'user', content: 'Hi' }] }, AbortSignal.timeout(6000)).then(r => { r.on('error', () => {}); r.resume(); this.#thought += s.live.prompts.open.length / 3.3 * b.read * 93.5 / 1e6; }, () => {});
    this.#tell({ type: 'SettingsApplied' });
    if (s.agent.greeting) this.#say(s.agent.greeting);
  }

  // ---- Listening

  #hear(data){
    if (!this.#s) return;
    this.#sent += data.length;
    const mu = this.#s.audio.input.encoding === 'mulaw', near = this.#near ??= this.#s.live.log === 'open' ? (b) => b : onlyGuest(this.#s.audio.input.sample_rate);
    data = near(mu ? unpack(data) : data, this.#until < Date.now()); if (mu) data = pack(data);
    if (!data.length) return;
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
    const words = (best.words || []).filter(w => w.start >= this.#used - 0.02 && (w.confidence ?? 1) >= 0.45);      // faint words are usually the room behind them
    const was = this.#text();
    if (m.is_final){ this.#done.push(...words); this.#now = []; } else this.#now = words;
    const text = this.#text(), talking = this.#until - Date.now();
    if (!text){ if (!was) return; }
    if (text && text !== was){
      this.#lastWord = Date.now();
      if (talking > 600 && (onlyNods(text) || text.split(' ').length < 2 && !/^(?:wait|stop|sorry|hello|no|nahi|nahin|ruko|suniye|excuse)\b/i.test(text))){ if (m.speech_final) this.#take(); return; }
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
  #drop(){ const t = this.#turn; this.#turn = null; if (t){ t.over = true; clearTimeout(t.timer); t.stop.abort(); if (t.id && !t.done) this.#put({ context_id: t.id, cancel: true }); } }
  // The call so far, for the backup to carry on with.
  get past(){ return this.#history.filter(m => m.content && m.content.trim()); }
  get pending(){ return this.#lost; }

  // ---- Thinking

  #new(heard, wait){ return this.#turn = { heard, wait: wait || 0, from: Date.now(), stop: new AbortController(), parts: [], sound: [], kept: [], text: '', ms: 0, out: false, over: false, whole: false, line: null }; }

  async #reply(heard, wait){
    const t = this.#new(heard, wait);
    this.#guest = false; clearTimeout(this.#quiet);
    t.language = callLanguage(heard, this.#language);
    // Can't tell yet: Hindi words arrive in Hindi letters, so anything else is English.
    if (t.language === 'open' && !onlyNods(heard)) t.language = /[\u0900-\u0963]{2}/.test(heard) ? 'Hindi' : 'English';
    // A plain goodbye needs no thinking.
    if (saidBye(heard) && heard.trim().split(/\s+/).length < 7 && !/what|which|how|where|when|क्या|कित|कब|कहाँ|कैसे/i.test(heard) && this.#count.turns){
      t.wait = Math.max(t.wait, this.#lastWord + 700);      // "thank you" is often followed by "bye"
      this.#part(t, (t.language === 'Hindi' ? ['शुक्रिया जी, नमस्ते!', 'शुक्रिया, अपना ख़याल रखिए। नमस्ते!'] : ['Thank you for calling. Bye!', 'Thank you, take care. Bye!'])[this.#count.turns % 2]);
      t.whole = true; this.#end(t); this.#play(t); return;
    }
    // A better price: asked for, agreed to, checked, offered. The lines and the sums are the code's.
    clearTimeout(this.#offer);
    const good = deal([...this.#said('user'), heard], this.#said('assistant'), t.language === 'Hindi');
    if (this.#held && !good){ const after = this.#held; this.#offer = setTimeout(() => this.#give(after), 6000); }
    if (good){
      this.#part(t, good.line); t.whole = true; this.#end(t); this.#play(t);
      if (good.after){ this.#held = { lines: good.after, language: t.language }; this.#offer = setTimeout(() => this.#give(this.#held), 13500); }
      return;
    }
    // Half a phone number: no point in working out a reply until it is clear the rest isn't coming.
    const early = t.wait - Date.now() - 400; if (early > 0) await new Promise(r => setTimeout(r, early)); if (t.over) return;
    // A sentence that doesn't pass the checks is written again, once, with what was wrong. After that she
    // says something that is always true.
    for (let go = 0; go < 3 && !t.over && !t.text; go++){
      try { await this.#think(t); } catch (e) { if (t.over) return; console.error('Thinking failed', e.message); await new Promise(r => setTimeout(r, 150)); }
      if (go && t.again) break;
    }
    if (t.over) return;
    if (!t.text){
      const hindi = t.language === 'Hindi';
      this.#part(t, saidBye(heard) ? (hindi ? 'शुक्रिया, नमस्ते!' : 'Thank you, bye!')
        : t.again && /phone number/.test(t.again.wrong[0]) ? (hindi ? 'Sorry, अपना दस अंकों का phone number एक बार फिर से बताइए?' : 'Sorry, could you tell me your ten-digit phone number once more?')
        : t.again && /date|The guest never said/.test(t.again.wrong[0]) ? (hindi ? 'Sorry, कौन सी date के लिए चाहिए?' : 'Sorry, which date was that for?')
        : t.again ? (hindi ? 'हम्म, इसका मुझे पक्का नहीं पता, मैं team से पूछकर बताती हूँ।' : "Hmm, I'm not sure about that one. Let me check with my team.")
        : (hindi ? 'Sorry, फिर से बोलिए?' : 'Sorry, could you say that again?'));
    }
    t.whole = true; this.#end(t); this.#play(t);
  }

  // The offer, once she has "checked". If the guest is talking just then, it waits a little.
  #give(held){
    if (this.readyState !== 1 || !this.#held) return;
    if (this.#guest || this.#until > Date.now()){ this.#offer = setTimeout(() => this.#give(held), 1500); return; }
    this.#held = null; const t = this.#new('', 0); t.language = held.language;
    held.lines.forEach(x => this.#part(t, x)); t.whole = true; this.#end(t); this.#play(t);
  }

  // What has been said, for the model and for the checks.
  #said(role){ return this.#history.filter(m => m.role === role).map(m => m.content); }

  async #think(t){
    const type = this.#s.live.type || 'hotel', guest = [...this.#said('user'), t.heard], her = this.#said('assistant'), told = notes(guest, her, type);
    const asides = [...told, ...(t.language === 'open' ? [] : [`reply only in ${t.language}`]), ...(t.again ? [`your last try was wrong: "${t.again.text}". ${t.again.wrong.join(' ')} Reply again, correctly, without mentioning this`] : [])];
    const messages = [{ role: 'system', content: this.#s.live.prompts[t.language] || this.#s.live.prompts.open }];
    for (const m of [...this.#history.slice(-24), { role: 'user', content: t.heard + (asides.length ? `\n(For you, not said by the guest: ${asides.join('; ')}.)` : '') }]){
      const before = messages[messages.length - 1];
      if (before.role === m.role) before.content += ' ' + m.content; else messages.push({ role: m.role, content: m.content });
    }
    const stop = new AbortController(), res = await this.#brain(messages, AbortSignal.any([t.stop.signal, stop.signal]));
    let rest = '', waiting = '', usage = null, text = '', finish = '';
    // One sentence at a time: checked, put right, and only then sent to be spoken.
    const pass = (sentence) => {
      if (t.parts.length > (t.parts.some(x => /siddh|sapphire|सिद्ध/i.test(x.text)) ? 5 : 2)) return true;      // three sentences is plenty on a phone, six when naming both hotels
      if (!saidBye(t.heard) && /शुभ (?:रात्रि|दिन|यात्रा)|good ?night|have a (?:good|great|nice|lovely|wonderful|pleasant)|see(?:ing)? you|look forward|take care|नमस्ते|अलविदा|फिर मिल|देखेंगे|मिलते हैं/i.test(sentence) && t.text) return true;      // no goodbye before the guest's
      if (t.asked) return true;      // one question, then it's the guest's turn
      sentence = brief(sentence.replace(/[([]?\bend_call\b(?:\(\))?[)\]]?\.?/g, '').replace(/\[?\bignore\b\]?\.?/gi, ''));      // [ignore]: talk that wasn't meant for her, so nothing is said
      if (!sentence) return true;
      // Never the same line twice in a call, the welcome above all, unless the guest asked to hear it again.
      if (!/repeat|again|once more|फिर से|dobara|दोबारा|phir se|samjha nahi|समझ नहीं/i.test(t.heard)){
        const key = (x) => x.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim(), k = key(sentence), past = her.join(' ');
        if (/welcome to|स्वागत|swagat/i.test(sentence)) return true;
        // A "hello?" in the middle of a call means "are you there?": no second greeting, just show you are listening.
        if (her.length && /^\s*(?:hi|hello|namaste|नमस्ते|हैलो|हेलो)\b|how (?:can|may) i help|किस प्रकार (?:आपकी )?सहायता|कैसे मदद|क्या मदद कर/i.test(sentence)){
          if (t.parts.length) return true;
          sentence = /[\u0900-\u0963]/.test(sentence + t.heard) || t.language === 'Hindi' ? 'हाँ जी, बोलिए, मैं सुन रहा हूँ।' : "Yes, I'm listening, please go ahead.";
        }      // the welcome is only in the greeting
        if (k.split(' ').length >= 5 && her.some(x => key(x).includes(k))) return true;
      }
      const { text: right, wrong, again } = check(sentence, { type, guest, her: [...her, t.text] });
      const hindi = /[\u0900-\u0963]{2}/.test(right);
      if (t.language === 'English' && hindi || t.language === 'Hindi' && !hindi && right.split(' ').length > 3) again.push(`The guest is speaking ${t.language}. Reply only in ${t.language}.`);
      if (!t.twice && again.length && !t.text){ t.twice = true; wrong.push(...again); }
      if (!wrong.length){ if (right !== sentence.trim() && right.replace(/\s/g, '') !== sentence.replace(/\s/g, '')) this.#count.fixed++; this.#part(t, right); t.asked = /\?\s*$/.test(right); return true; }
      if (this.#s.live.log) console.log('Not said:', sentence.trim().slice(0, 160), '|', wrong.join(' ').slice(0, 200)); this.#count.fixed++;
      // The first sentence was fine and is already on its way: she just leaves the wrong one out.
      if (!t.text) t.again = { text: sentence.trim(), wrong };
      return false;
    };
    res.setEncoding('utf8');
    // It began to answer and then went quiet: the other one is asked instead.
    let stall; const alive = () => { clearTimeout(stall); stall = setTimeout(() => { if (!t.text && !t.over){ console.log('Went quiet:', res.brain.name); res.brain.until = Date.now() + 30000; stop.abort(); } }, 900); };
    alive();
    try { for await (const d of res){
      alive(); rest += d;
      const got = rest.split(/\r?\n/); rest = got.pop();
      for (const line of got){
        if (!line.startsWith('data:') || line.includes('[DONE]')) continue;
        let m; try { m = JSON.parse(line.slice(5)); } catch (e) { continue; }
        usage = m.usage || m.x_groq && m.x_groq.usage || usage;
        if (m.error) console.error('Thinking', res.brain.name, 'broke off:', JSON.stringify(m.error).slice(0, 200));
        finish = m.choices && m.choices[0] && m.choices[0].finish_reason || finish;
        const add = m.choices && m.choices[0] && m.choices[0].delta && m.choices[0].delta.content;
        if (!add) continue;
        if (!t.thought) t.thought = Date.now() - t.from;
        waiting += add; text += add;
        for (;;){
          const one = waiting.match(/^([\s\S]{6,}?(?<!\b(?:a|p|Rs|Mr|Dr|Mrs|No|a\.m|p\.m))[.!?।]+)\s+(?=\S)/);
          if (!one || t.over) break;
          waiting = waiting.slice(one[0].length);
          if (!pass(one[1]) && t.again && !t.text){ stop.abort(); this.#spent(usage, messages, text, res.brain); return; }
        }
      }
    } } finally { clearTimeout(stall); }
    this.#spent(usage, messages, text, res.brain); if (this.#s.live.log) console.log('TURN', t.language, t.heard, '=>', text);
    // An answer that broke off in the middle is never spoken: the next one is asked instead.
    if (finish !== 'stop' && !t.over){
      console.log('Broke off:', res.brain.name, finish || 'no end'); res.brain.until = Date.now() + 60000;
      if (!t.text) throw new Error('broke off');
      return;
    }
    if (waiting.trim() && !t.over) pass(waiting);
  }
  #spent(usage, messages, text, b){
    const read = usage ? usage.prompt_tokens : Math.round(messages.reduce((a, m) => a + m.content.length, 0) / 3.3), wrote = usage ? usage.completion_tokens : 40 + Math.round(text.length / 3);
    this.#count.read += read; this.#count.written += wrote; this.#thought += (read * b.read + wrote * b.write) * 93.5 / 1e6;
  }

  // Asks the first brain that has room, and the next one too if that is slow or says no.
  #brain(messages, signal){
    const now = Date.now(), able = BRAINS.filter(b => process.env[b.key]), free = able.filter(b => !(b.until > now));
    const line = free.length ? free : able.slice(-1), stops = [];
    return new Promise((ok, no) => {
      let at = -1, open = 0, won = false, timer, last;
      const next = () => {
        clearTimeout(timer);
        if (won || signal.aborted) return;
        if (++at >= line.length){ if (!open) no(last || new Error('nobody to ask')); return; }
        const b = line[at], stop = new AbortController(), from = Date.now(); stops.push(stop); open++;
        if (at) this.#thought += messages.reduce((a, m) => a + m.content.length, 0) / 3.3 * line[at - 1].read * 93.5 / 1e6;      // asking twice is paid for twice
        timer = setTimeout(next, SLOW_MS);
        ask(b.url, { Authorization: 'Bearer ' + process.env[b.key] }, { model: b.model, messages, stream: true, stream_options: { include_usage: true }, temperature: 0.4, max_tokens: 250, ...b.extra }, AbortSignal.any([signal, stop.signal])).then(async (res) => {
          res.on('error', () => {}); await once(res, 'readable');      // it has really begun, not just picked up
          open--;
          const left = Number(res.headers['x-ratelimit-remaining-tokens']), of = Number(res.headers['x-ratelimit-limit-tokens']);
          if (left < FULL && of) b.until = Date.now() + (FULL - left) / of * 60000;
          if (won){ res.destroy(); return; }
          won = true; clearTimeout(timer); stops.forEach(x => { if (x !== stop) x.abort(); });
          this.#by[b.name] = (this.#by[b.name] || 0) + 1; if (at) console.log('Thinking:', b.name, Date.now() - from, 'ms');
          res.brain = b; ok(res);
        }).catch(e => {
          open--; if (won || signal.aborted){ if (signal.aborted && !won) no(e); return; }
          last = e; if (e.status === 429 || e.status >= 500 || e.status === 403) b.until = Date.now() + (e.wait ? e.wait * 1000 : 20000);
          console.error('Thinking', b.name, e.message.slice(0, 200)); next();
        });
      };
      signal.addEventListener('abort', () => { clearTimeout(timer); no(signal.reason); }, { once: true });
      next();
    });
  }

  // ---- Speaking

  // One connection to her voice for the whole call. Every reply is one context on it, so her tone carries
  // over from one sentence to the next.
  #open(){
    const mouth = MOUTHS[this.#s.live.voice];
    if (mouth.from === 'murf'){ const m = this.#mouth = new MurfMouth(mouth.id); m.on('message', (d) => { if (m === this.#mouth) this.#voice(JSON.parse(d)); }); return; }
    const ws = this.#mouth = new WebSocket(SPEAK, { headers: { 'X-API-Key': process.env.CARTESIA_API_KEY || '' } });
    ws.on('open', () => { if (ws === this.#mouth){ this.#waiting.forEach(m => ws.send(m)); this.#waiting = []; } });
    ws.on('message', (d) => { let m; try { m = JSON.parse(d.toString()); } catch (e) { return; } if (ws === this.#mouth) this.#voice(m); });
    ws.on('error', (e) => { console.error('Voice failed', e.message); });
    ws.on('close', (code) => {
      if (this.readyState !== 1 || ws !== this.#mouth) return;
      this.#mouth = null;
      if (this.#mouthFalls++ > 2){ console.error('Voice stopped', code); this.close(); return; }
      // The line dropped. If she was in the middle of a reply, that reply is asked for again.
      const t = this.#turn; this.#waiting = []; this.#open();
      if (t && !t.done && t.parts.length){ t.id = ''; if (t.out) t.done = true; else t.parts.forEach(p => this.#ask(t, p.spoken)); if (t.whole) this.#end(t); this.#play(t); }
    });
  }
  #put(m){ m = JSON.stringify(m); if (this.#mouth && this.#mouth.readyState === 1) this.#mouth.send(m); else this.#waiting.push(m); }
  // Whole replies she has given before on this server (the greeting, above all) are played again as they
  // were: no wait and nothing to pay.
  #known(t, p){
    const key = this.#s.live.voice + ' ' + p.spoken, was = SAID.get(key);
    if (!was || t.parts.length > 1 || t.id) return false;
    SAID.delete(key); SAID.set(key, was); t.started = true; t.sound.push(...was); this.#count.spoken -= p.spoken.length; return true;
  }
  #ask(t, transcript, more = true){
    if (!t.id) t.id = 'r' + ++this.#n;
    this.#put({ model_id: 'sonic-3.6', voice: MOUTHS[this.#s.live.voice].id, language: 'hi', output_format: { container: 'raw', encoding: 'pcm_s16le', sample_rate: RATE }, max_buffer_delay_ms: 0, context_id: t.id, transcript, continue: more });
  }
  #end(t){ if (!t.id) t.done = true; if (t.id && !t.ended){ t.ended = true; this.#ask(t, '', false); } }

  // A line that isn't an answer: the greeting, or a notice.
  #say(text){ const t = this.#new('', 0); t.language = this.#language; this.#part(t, text); t.whole = true; this.#end(t); this.#play(t); }

  #part(t, text){
    text = text.replace(/[*_#`"“”()[\]]/g, '').replace(/\s+/g, ' ').trim();
    if (!text || t.over) return;
    const HOTELS = /siddh|sapphire|सिद्ध|सफ़?ायर|सैफ़?ायर/i, gap = HOTELS.test(text) && t.parts.some(x => HOTELS.test(x.text));
    const p = { text, spoken: (gap ? '\u2063' : '') + spoken(text) + ' ' }; t.written ||= Date.now() - t.from;
    t.text += (t.text ? ' ' : '') + text; t.parts.push(p);
    this.#count.spoken += p.spoken.length;
    if (!this.#known(t, p)) this.#ask(t, p.spoken);
    this.#play(t);
  }

  #voice(m){
    const t = this.#turn;
    if (m.type === 'error' && m.context_id && !(t && t.id === m.context_id)) return;      // about a reply she has already dropped
    if (m.type === 'error'){
      console.error('Voice', m.status_code, m.title || '', m.message || m.error || '');
      // Out of credit or not allowed: the backup takes the call from here, in the same voice.
      if (t && !t.sound.length && !t.out) this.close(); else if (t){ t.done = true; this.#play(t); }
      return;
    }
    if (!t || t.id !== m.context_id || t.over) return;
    if (m.type === 'chunk' && m.data){
      let b = Buffer.from(m.data, 'base64');
      if (!t.started){
        // The quiet before her first word is only a delay.
        let i = 0; while (i < b.length - 1 && Math.abs(b.readInt16LE(i)) < 400) i += 2;
        if (i >= b.length - 1) return;
        t.started = true; b = b.subarray(Math.max(0, i - 40 * PER_MS));
      }
      t.kept.push(b); t.sound.push(b); this.#play(t);
    }
    else if (m.type === 'done'){
      if (t.parts.length === 1 && t.kept.length){ SAID.set(this.#s.live.voice + ' ' + t.parts[0].spoken, t.kept); if (SAID.size > 40) SAID.delete(SAID.keys().next().value); }
      t.done = true; this.#play(t);
    }
  }

  // Hands over whatever is ready. Nothing goes out before the guest has clearly finished.
  #play(t){
    if (t.over || t !== this.#turn || t.finished) return;
    // A little in hand before she starts, so a late piece leaves no gap.
    if (!t.out && !t.done && t.sound.reduce((n, b) => n + b.length, 0) < 300 * PER_MS) return;
    if (!t.out && t.wait > Date.now()){ clearTimeout(t.timer); t.timer = setTimeout(() => this.#play(t), t.wait - Date.now() + 5); return; }
    while (t.sound.length){
      const b = t.sound.shift();
      if (!t.out) this.#begin(t);
      const ms = b.length / PER_MS; t.ms += ms; this.#until = Math.max(this.#until, Date.now()) + ms;
      const out = this.#toLine(b); if (out.length) this.emit('message', out, true);
      if (t.over) return;
    }
    if (t.out) for (const p of t.parts) if (!p.told){ p.told = true; this.#tell({ type: 'ConversationText', role: 'assistant', content: p.text }); }
    if (!t.whole || !t.done) return;
    if (!t.out) this.#begin(t);
    t.finished = true;
    if (t.line) t.line.content = t.text;
    this.#tell({ type: 'AgentAudioDone' });
  }
  #begin(t){
    t.out = true; this.#until = 0;
    if (t.heard){
      this.#count.turns++; this.#language = t.language;
      this.#times.push(`${t.thought || 0}/${t.written || 0}/${Date.now() - t.from}`);
      this.#history.push({ role: 'user', content: t.heard });
      this.#tell({ type: 'ConversationText', role: 'user', content: t.heard });
    } else if (!this.#hello) this.#hello = `${Date.now() - t.from} ms`;
    this.#history.push(t.line = { role: 'assistant', content: t.text });
  }

  // What the call cost and how long she took: to her first word written / her first sentence checked / her first sound.
  report(){
    const a = this.#s ? this.#s.audio.input : { sample_rate: 16000 }, minutes = this.#sent / (a.sample_rate * (a.encoding === 'mulaw' ? 1 : 2)) / 60, c = this.#count;
    const hear = minutes * HEAR, think = this.#thought, speak = c.spoken * (this.#s ? MOUTHS[this.#s.live.voice].price : 0) * 93.5 / 1e6, all = hear + think + speak, long = (Date.now() - this.#began) / 60000;
    return `Own ₹${all.toFixed(2)} = ₹${(all / long).toFixed(2)}/min (hearing ${hear.toFixed(2)}, thinking ${think.toFixed(2)}, speaking ${speak.toFixed(2)}) ${JSON.stringify(c)} by ${JSON.stringify(this.#by)} greeting ${this.#hello} replies ${this.#times.join(' ')}`;
  }
}
