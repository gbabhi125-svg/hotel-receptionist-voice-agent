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

function biquad(b0, b1, b2, a0, a1, a2){
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => { const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}
function highPass(rate, f){ const w = 2 * Math.PI * f / rate, c = Math.cos(w), a = Math.sin(w) / 1.414; return biquad((1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + a, -2 * c, 1 - a); }
function lift(rate, f, q, db){ const A = 10 ** (db / 40), w = 2 * Math.PI * f / rate, c = Math.cos(w), a = Math.sin(w) / (2 * q); return biquad(1 + a * A, -2 * c, 1 - a * A, 1 + a / A, -2 * c, 1 - a / A); }
function lows(rate, f, db){ const A = 10 ** (db / 40), w = 2 * Math.PI * f / rate, c = Math.cos(w), a = Math.sin(w) / 1.414, r = 2 * Math.sqrt(A) * a; return biquad(A * (A + 1 - (A - 1) * c + r), 2 * A * (A - 1 - (A + 1) * c), A * (A + 1 - (A - 1) * c - r), A + 1 + (A - 1) * c + r, -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - r); }

// Nothing ever goes above the ceiling: the level is eased down over the 3 ms before a peak arrives,
// so peaks are never cut flat. That cutting is what sounds like a voice breaking.
function ceiling(rate, top){
  const L = Math.round(rate * 0.003), sound = new Float32Array(L), need = new Float32Array(L).fill(1), least = new Float32Array(L).fill(1), back = 1 / (rate * 0.12);
  let at = 0, sum = L, last = 1;
  return (x) => {
    const out = sound[at];
    sound[at] = x; need[at] = Math.min(1, top / Math.max(1e-6, Math.abs(x)));
    let m = 1; for (let i = 0; i < L; i++) if (need[i] < m) m = need[i];
    m = last = Math.min(m, last + back);
    sum += m - least[at]; least[at] = m; at = (at + 1) % L;
    return out * Math.min(1, sum / L);
  };
}

const samples = (list) => { const b = Buffer.alloc(list.length * 2); list.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2)); return b; };

// 24 kHz down to 8 kHz for a phone line. Everything a phone can't carry is filtered out first,
// otherwise it folds back in as a harsh edge. The rumble goes, and the part of a voice that makes
// words clear, which a phone line dulls, is lifted slightly. Her level stays close to how it was made.
const TAPS = 96, CUT = 3700 / 24000;
const FILTER = Float32Array.from({ length: TAPS }, (_, i) => { const x = i - (TAPS - 1) / 2; return Math.sin(2 * Math.PI * CUT * x) / (Math.PI * x) * (0.54 - 0.46 * Math.cos(2 * Math.PI * i / (TAPS - 1))); });
const SUM = FILTER.reduce((a, b) => a + b, 0);
export function toPhone(loudness = 1){
  let past = new Float32Array(TAPS - 1), step = 0, odd = null;
  const low = highPass(8000, 130), clear = lift(8000, 2600, 0.9, 2.5), top = ceiling(8000, 0.8);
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
      out.push(top(clear(low(y / SUM)) * loudness));
    }
    past = all.slice(all.length - past.length);
    return samples(out);
  };
}

// The backup voice, Meera, is made about 8 dB louder than the usual one and a third of her sound is
// deep bass, which booms and breaks up on a phone or a small speaker. This brings her to the same
// level and balance.
export function easeMeera(rate){
  let odd = null;
  const low = highPass(rate, 130), bass = lows(rate, 300, -9), top = ceiling(rate, 0.8);
  return (bytes) => {
    if (odd){ bytes = Buffer.concat([odd, bytes]); odd = null; }
    if (bytes.length & 1){ odd = bytes.subarray(bytes.length - 1); bytes = bytes.subarray(0, bytes.length - 1); }
    const out = [];
    for (let i = 0; i < bytes.length; i += 2) out.push(top(bass(low(bytes.readInt16LE(i) / 32768)) * 0.85));
    return samples(out);
  };
}

// Lets through the person holding the phone and turns down people talking further away. It learns how loud
// the guest is; anything much quieter than that is somebody else. Sound is held back 60 ms, so the soft start
// of a word isn't lost. "quiet" is true while Sini isn't speaking: a guest who has gone quieter is then
// followed down after a few seconds, never shut out.
export function onlyGuest(rate, first = 1100){
  const F = Math.round(rate / 50), AHEAD = 3, KEEP = 10;
  let left = Buffer.alloc(0), near = first, open = 0, shut = 0; const held = [], a = highPass(rate, 280), b = highPass(rate, 280);      // judged without the hum of a fan or a road
  return (sound, quiet = true) => {
    left = left.length ? Buffer.concat([left, sound]) : sound; const out = [];
    while (left.length >= F * 2){
      const f = Buffer.from(left.subarray(0, F * 2)); left = left.subarray(F * 2);
      let sum = 0; for (let i = 0; i < f.length; i += 2){ const x = b(a(f.readInt16LE(i))); sum += x * x; }
      const r = Math.sqrt(sum / F);
      if (r > near) near = Math.min(9000, near + (r - near) * 0.1);
      if (r > near * 0.28){ open = AHEAD + KEEP; shut = 0; }
      else { if (open) open--; if (quiet && ++shut > 200) near = Math.max(400, near * 0.9954); }
      held.push(f);
      if (held.length <= AHEAD) continue;
      const g = held.shift();
      if (!open) g.fill(0);
      out.push(g);
    }
    return out.length === 1 ? out[0] : Buffer.concat(out);
  };
}
