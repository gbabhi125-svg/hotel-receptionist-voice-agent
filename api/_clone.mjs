// Sini's cloned voice. The speaker is a real woman recorded for Rasa by AI4Bharat (CC BY 4.0), a set made for
// building synthetic voices. Three of her conversation clips go along with each request to Fish Audio, so the
// voice is never saved on a public list.

import { part } from './human.mjs';

const SPEAK = process.env.FISH_URL || 'https://api.fish.audio/v1/tts';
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

export async function speak(text, { format = 'pcm', signal, model = process.env.FISH_MODEL || 's3-pro-free' } = {}){
  const r = await fetch(SPEAK, { method: 'POST', signal, headers: { Authorization: 'Bearer ' + process.env.FISH_API_KEY, 'Content-Type': 'application/msgpack', model },
    body: packed({ text, references: await herClips(), format, ...(format === 'mp3' ? {} : { sample_rate: 24000 }), latency: 'balanced', chunk_length: 200, normalize: true }) });
  if (!r.ok) throw new Error('Fish ' + r.status + ' ' + (await r.text()).replace(/\s+/g, ' ').slice(0, 200));
  return r;
}
