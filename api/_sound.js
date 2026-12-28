// Sound conversions for phone lines. Phones carry 8,000 samples a second; her voice is made at 24,000.

// Samples to and from the packed format some phone companies use (G.711 mu-law).
const UNPACK = new Int16Array(256);
for (let i = 0; i < 256; i++){ const u = ~i & 255, t = (((u & 15) << 3) + 132 << ((u & 112) >> 4)) - 132; UNPACK[i] = u & 128 ? -t : t; }
const packOne = (s) => {
  const sign = s < 0 ? 128 : 0;
  let m = Math.min(Math.abs(s), 32635) + 132, e = 7;
  for (let mask = 0x4000; e > 0 && !(m & mask); e--, mask >>= 1);
  return ~(sign | e << 4 | m >> e + 3 & 15) & 255;
};
export function unpack(bytes){ const out = Buffer.alloc(bytes.length * 2); for (let i = 0; i < bytes.length; i++) out.writeInt16LE(UNPACK[bytes[i]], i * 2); return out; }
export function pack(samples){ const out = Buffer.alloc(samples.length >> 1); for (let i = 0; i < out.length; i++) out[i] = packOne(samples.readInt16LE(i * 2)); return out; }

// 24 kHz down to 8 kHz. Everything a phone can't carry is filtered out first, otherwise it folds
// back in as a harsh, metallic edge. Then a little louder, with a soft ceiling so nothing crackles.
const TAPS = 96, CUT = 3700 / 24000;
const FILTER = Float32Array.from({ length: TAPS }, (_, i) => { const x = i - (TAPS - 1) / 2; return Math.sin(2 * Math.PI * CUT * x) / (Math.PI * x) * (0.54 - 0.46 * Math.cos(2 * Math.PI * i / (TAPS - 1))); });
const SUM = FILTER.reduce((a, b) => a + b, 0);
export function toPhone(loudness = 1.35){
  let past = new Float32Array(TAPS - 1), step = 0, odd = null;
  return (bytes) => {
    if (odd){ bytes = Buffer.concat([odd, bytes]); odd = null; }
    if (bytes.length & 1){ odd = bytes.subarray(bytes.length - 1); bytes = bytes.subarray(0, bytes.length - 1); }
    const n = bytes.length >> 1, all = new Float32Array(past.length + n), out = [];
    all.set(past);
    for (let i = 0; i < n; i++) all[past.length + i] = bytes.readInt16LE(i * 2) / 32768;
    for (let i = 0; i < n; i++, step = (step + 1) % 3){
      if (step) continue;
      let y = 0;
      for (let k = 0; k < TAPS; k++) y += all[i + k] * FILTER[k];
      y *= loudness / SUM;
      const a = Math.abs(y);
      if (a > 0.7) y = Math.sign(y) * (0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28));
      out.push(y);
    }
    past = all.slice(all.length - past.length);
    const res = Buffer.alloc(out.length * 2);
    out.forEach((v, i) => res.writeInt16LE(Math.round(v * 32767), i * 2));
    return res;
  };
}
