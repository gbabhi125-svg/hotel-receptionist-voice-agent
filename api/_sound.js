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

// 24 kHz down to 8 kHz, made to sound close and clear on a phone:
// 1. Everything a phone can't carry is filtered out first, otherwise it folds back in as a harsh edge.
// 2. The low rumble a phone only muddies is taken off, and the part of the voice that makes words
//    clear (around 2.6 kHz) is lifted a little, because a phone line dulls it.
// 3. Her level is kept even from one sentence to the next.
// 4. Peaks are turned down just before they arrive instead of being cut off, so nothing crackles.
const TAPS = 96, CUT = 3700 / 24000, RATE = 8000;
const FILTER = Float32Array.from({ length: TAPS }, (_, i) => { const x = i - (TAPS - 1) / 2; return Math.sin(2 * Math.PI * CUT * x) / (Math.PI * x) * (0.54 - 0.46 * Math.cos(2 * Math.PI * i / (TAPS - 1))); });
const SUM = FILTER.reduce((a, b) => a + b, 0);

function biquad(b0, b1, b2, a0, a1, a2){
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => { const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}
function highPass(f, q){ const w = 2 * Math.PI * f / RATE, c = Math.cos(w), a = Math.sin(w) / (2 * q); return biquad((1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + a, -2 * c, 1 - a); }
function lift(f, q, db){ const A = 10 ** (db / 40), w = 2 * Math.PI * f / RATE, c = Math.cos(w), a = Math.sin(w) / (2 * q); return biquad(1 + a * A, -2 * c, 1 - a * A, 1 + a / A, -2 * c, 1 - a / A); }

const TARGET = 0.15, LOUDEST = 2.8, QUIETEST = 0.6, CEILING = 0.89, LOOK = 24, FRAME = 160;   // LOOK: 3 ms ahead
export function toPhone(){
  let past = new Float32Array(TAPS - 1), step = 0, odd = null;
  const low = highPass(170, 0.707), clear = lift(2600, 0.9, 3.5);
  let power = 0, count = 0, want = 1.5, level = 1.5;
  const wait = new Float32Array(LOOK); let at = 0, hold = 0, down = 1;
  const finish = (y) => {
    y = clear(low(y));
    power += y * y;
    if (++count === FRAME){                       // every 20 ms, only while she is actually speaking
      const loud = Math.sqrt(power / FRAME);
      if (loud > 0.02) want += (Math.min(LOUDEST, Math.max(QUIETEST, TARGET / loud)) - want) * 0.04;
      power = 0; count = 0;
    }
    level += (want - level) * 0.002;
    y *= level;
    const need = Math.min(1, CEILING / Math.max(1e-6, Math.abs(y)));
    if (need <= down){ down += (need - down) * 0.25; hold = LOOK; } else if (hold > 0) hold--; else down += (1 - down) * 0.002;
    const out = wait[at]; wait[at] = y; at = (at + 1) % LOOK;
    return Math.max(-0.97, Math.min(0.97, out * down));
  };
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
      out.push(finish(y / SUM));
    }
    past = all.slice(all.length - past.length);
    const res = Buffer.alloc(out.length * 2);
    out.forEach((v, i) => res.writeInt16LE(Math.round(v * 32767), i * 2));
    return res;
  };
}
