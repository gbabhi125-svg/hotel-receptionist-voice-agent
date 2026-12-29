// Sini's cloned voice. The speaker is a real woman recorded for Rasa by AI4Bharat (CC BY 4.0), a set made for
// building synthetic voices. Her voice is saved once as a private voice on Fish Audio, never on its public list.

import { part } from './human.mjs';

const FISH = process.env.FISH_URL || 'https://api.fish.audio', NAME = 'sini-rasa-hi-f';
const key = () => ({ Authorization: 'Bearer ' + process.env.FISH_API_KEY });
export const hasClone = () => Boolean(process.env.FISH_API_KEY);

const CLIPS = [
  [0, 12466176, 226126, 'कोई बात नहीं, एक बार जब वो हेल्पलाइन पर कॉल कर लेंगे और सब विवरण दे देंगे, तब उन्हें जो भी मदद चाहिए वो उन्हें दी जाएगी।'],
  [0, 16788992, 183236, 'अच्छा, तो अगर मुझे मेरी वैधता अवधि के समाप्त होने तक वापस आने की टिकट ना मिली तो क्या होगा?'],
  [0, 21974528, 164166, 'जब कोई छात्र अपनी पढ़ाई में अच्छा प्रदर्शन करता है तो हम उसे छात्रवृत्ति प्रदान करते हैं।']
];
let clips = null;
export const herClips = () => clips = clips || Promise.all(CLIPS.map(async ([shard, from, size, text]) => ({ audio: await part(shard, from, size), text }))).catch(e => { clips = null; throw e; });

// MessagePack, the only format Fish takes recordings in. Just the kinds of value used here.
export function packed(v){
  const head = (small, limit, kinds, n) => { if (small !== null && n < limit) return Buffer.from([small | n]); const [k8, k16, k32] = kinds; if (k8 && n < 256) return Buffer.from([k8, n]); const b = Buffer.alloc(n < 65536 ? 3 : 5); b[0] = n < 65536 ? k16 : k32; n < 65536 ? b.writeUInt16BE(n, 1) : b.writeUInt32BE(n, 1); return b; };
  if (v === null || v === undefined) return Buffer.from([0xc0]);
  if (typeof v === 'boolean') return Buffer.from([v ? 0xc3 : 0xc2]);
  if (Number.isInteger(v) && v >= 0){ if (v < 128) return Buffer.from([v]); const b = Buffer.alloc(5); b[0] = 0xce; b.writeUInt32BE(v, 1); return b; }
  if (typeof v === 'number'){ const b = Buffer.alloc(9); b[0] = 0xcb; b.writeDoubleBE(v, 1); return b; }
  if (typeof v === 'string'){ const b = Buffer.from(v, 'utf8'); return Buffer.concat([head(0xa0, 32, [0xd9, 0xda, 0xdb], b.length), b]); }
  if (Buffer.isBuffer(v)) return Buffer.concat([head(null, 0, [0xc4, 0xc5, 0xc6], v.length), v]);
  if (Array.isArray(v)) return Buffer.concat([head(0x90, 16, [0, 0xdc, 0xdd], v.length), ...v.map(packed)]);
  const keys = Object.keys(v); return Buffer.concat([head(0x80, 16, [0, 0xde, 0xdf], keys.length), ...keys.flatMap(k => [packed(k), packed(v[k])])]);
}

// Her saved voice: found by name, or made the first time. Only ever private.
let saved = null;
export const herVoice = () => saved = saved || (async () => {
  if (process.env.FISH_VOICE) return process.env.FISH_VOICE;
  const mine = await fetch(FISH + '/model?self=true&page_size=50&title=' + NAME, { headers: key() }).then(r => r.json()).catch(() => ({}));
  const had = (mine.items || []).find(x => x.title === NAME && x.visibility === 'private' && x.state === 'trained');
  if (had) return had._id;
  const form = new FormData(), clips = await herClips();
  for (const [k, v] of Object.entries({ type: 'tts', title: NAME, description: 'Rasa by AI4Bharat, CC BY 4.0', visibility: 'private', train_mode: 'fast', enhance_audio_quality: 'false' })) form.append(k, v);
  clips.forEach((c, i) => { form.append('voices', new Blob([c.audio], { type: 'audio/flac' }), `clip${i}.flac`); form.append('texts', c.text); });
  const r = await fetch(FISH + '/model', { method: 'POST', headers: key(), body: form }), said = await r.text();
  if (!r.ok) throw new Error('Saving her voice: ' + r.status + ' ' + said.replace(/\s+/g, ' ').slice(0, 200));
  const made = JSON.parse(said);
  if (made.visibility && made.visibility !== 'private'){ await fetch(FISH + '/model/' + made._id, { method: 'DELETE', headers: key() }); throw new Error('Fish would not keep her voice private'); }
  console.log('Voice saved', made._id, made.visibility, made.state);
  return made._id;
})().catch(e => { saved = null; throw e; });

export async function speak(text, { format = 'pcm', signal, sent = false, model = process.env.FISH_MODEL || 's3-pro-free' } = {}){
  const who = sent === false ? { reference_id: await herVoice() } : sent ? { references: (await herClips()).slice(0, sent) } : {};
  const r = await fetch(FISH + '/v1/tts', { method: 'POST', signal, headers: { ...key(), 'Content-Type': 'application/msgpack', model },
    body: packed({ text, ...who, format, ...(format === 'mp3' ? {} : { sample_rate: 24000 }), latency: 'balanced', chunk_length: 200, normalize: true }) });
  if (!r.ok) throw new Error('Fish ' + r.status + ' ' + (await r.text()).replace(/\s+/g, ' ').slice(0, 200));
  return r;
}

// The same woman through Sarvam, whose cloning is made for live calls. One clip goes with each request.
export async function speakSarvam(text, { format = 'linear16', rate = 24000, clip = 0, signal } = {}){
  const form = new FormData(), c = (await herClips())[clip];
  for (const [k, v] of Object.entries({ text, language_code: /[\u0900-\u097F]/.test(text) ? 'hi-IN' : 'en-IN', output_audio_codec: format, speech_sample_rate: String(rate) })) form.append(k, v);
  form.append('ref_audio', new Blob([c.audio], { type: 'audio/flac' }), 'her.flac');
  const r = await fetch((process.env.SARVAM_URL || 'https://api.sarvam.ai') + '/voices/clone/stream', { method: 'POST', signal, headers: { 'api-subscription-key': process.env.SARVAM_API_KEY }, body: form });
  if (!r.ok) throw new Error('Sarvam ' + r.status + ' ' + (await r.text()).replace(/\s+/g, ' ').slice(0, 300));
  return r;
}
