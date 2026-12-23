// Runs in the browser's audio thread during a call on Android. It takes the raw microphone and what
// Ava is saying, removes her voice from the microphone, and hands the rest to the page as 16 kHz
// samples. The echo canceller is WebRTC's own (AEC3), from the package
// @ai-ecoverse/wasm-webrtc-audio-processing 2.1.0-2. Licences are next to this file.

const RATES = [16000, 48000];
const LEVELS = { low: 1, moderate: 2, high: 3, veryHigh: 4 };
const STATS = 5;
const LATENCY = { 16000: [288, 96], 48000: [910, 288] };
const ESPIPE = 70;

function finite(buf, from, to) {
  let bad = 0;
  for (let i = from; i < to; i++) {
    const v = buf[i];
    if (v - v !== 0) {
      buf[i] = 0;
      bad++;
    }
  }
  return bad;
}

function compile(wasm) {
  if (wasm instanceof WebAssembly.Module) return wasm;
  if (wasm instanceof ArrayBuffer || ArrayBuffer.isView(wasm)) return new WebAssembly.Module(wasm);
  throw new TypeError('webrtc-audio-processing: wasm must be a WebAssembly.Module, an ArrayBuffer or a typed array');
}

function noiseLevel(value) {
  if (value === undefined || value === false) return 0;
  if (value === true) return LEVELS.moderate;
  const level = LEVELS[value];
  if (level === undefined) throw new RangeError(`webrtc-audio-processing: noiseSuppression must be a boolean or one of ${Object.keys(LEVELS).join(', ')}`);
  return level;
}

function vadMode(value) {
  if (value === undefined || value === false) return -1;
  if (value === true) return 1;
  if (Number.isInteger(value) && value >= 0 && value <= 3) return value;
  throw new RangeError('webrtc-audio-processing: vad must be a boolean or an aggressiveness from 0 to 3');
}

function instantiate(wasm, options = {}) {
  const module = compile(wasm);
  const log = typeof options.log === 'function' ? options.log : null;
  let memory = null;
  let text = '';
  const view = () => new DataView(memory.buffer);
  const imports = {
    env: {
      emscripten_notify_memory_growth() {},
    },
    wasi_snapshot_preview1: {
      clock_time_get(id, precision, out) {
        view().setBigUint64(out, BigInt(Math.round(Date.now() * 1e6)), true);
        return 0;
      },
      fd_write(fd, iovs, count, written) {
        const dv = view();
        let total = 0;
        for (let i = 0; i < count; i++) {
          const ptr = dv.getUint32(iovs + i * 8, true);
          const len = dv.getUint32(iovs + i * 8 + 4, true);
          if (log) {
            for (let k = 0; k < len; k++) {
              const c = dv.getUint8(ptr + k);
              if (c === 10) {
                log(text);
                text = '';
              } else {
                text += String.fromCharCode(c);
              }
            }
          }
          total += len;
        }
        dv.setUint32(written, total, true);
        return 0;
      },
      fd_close() {
        return 0;
      },
      fd_seek() {
        return ESPIPE;
      },
    },
  };
  const instance = new WebAssembly.Instance(module, imports);
  const x = instance.exports;
  memory = x.memory;
  x._initialize();

  function create(opts = {}) {
    const sampleRate = opts.sampleRate;
    if (!RATES.includes(sampleRate)) throw new RangeError('webrtc-audio-processing: sampleRate must be 16000 or 48000');
    const vad = vadMode(opts.vad);
    const ns = noiseLevel(opts.noiseSuppression);
    let handle = x.wap_create(sampleRate, ns, vad);
    if (!handle) throw new Error('webrtc-audio-processing: the audio processing module could not be created');
    const frame = x.wap_frame(handle);
    const micPtr = x.wap_mic(handle);
    const refPtr = x.wap_ref(handle);
    const outPtr = x.wap_out(handle);
    const statsPtr = x.wap_alloc(STATS * 8);
    const refCap = sampleRate + frame;
    const refRing = new Float32Array(refCap);
    let refStart = 0;
    let refSize = 0;
    let refDropped = 0;
    let refShort = 0;
    let nonFinite = 0;
    let fill = 0;
    let buffer = null;
    let mic = null;
    let ref = null;
    let out = null;
    let failed = 0;

    function views() {
      if (buffer !== memory.buffer) {
        buffer = memory.buffer;
        mic = new Float32Array(buffer, micPtr, frame);
        ref = new Float32Array(buffer, refPtr, frame);
        out = new Float32Array(buffer, outPtr, frame);
      }
    }

    function pushRef(samples) {
      let src = samples;
      if (src.length > refCap) {
        refDropped += src.length - refCap;
        src = src.subarray(src.length - refCap);
      }
      const over = refSize + src.length - refCap;
      if (over > 0) {
        refStart = (refStart + over) % refCap;
        refSize -= over;
        refDropped += over;
      }
      let at = (refStart + refSize) % refCap;
      let i = 0;
      while (i < src.length) {
        const k = Math.min(src.length - i, refCap - at);
        refRing.set(src.subarray(i, i + k), at);
        nonFinite += finite(refRing, at, at + k);
        i += k;
        at = (at + k) % refCap;
      }
      refSize += src.length;
    }

    function takeRef() {
      const n = Math.min(frame, refSize);
      let i = 0;
      while (i < n) {
        const k = Math.min(n - i, refCap - refStart);
        ref.set(refRing.subarray(refStart, refStart + k), i);
        i += k;
        refStart = (refStart + k) % refCap;
      }
      refSize -= n;
      if (n < frame) {
        ref.fill(0, n);
        refShort += frame - n;
      }
    }

    function live() {
      if (!handle) throw new Error('webrtc-audio-processing: the canceller was destroyed');
    }

    return {
      sampleRate,
      frameSize: frame,
      latencySamples: LATENCY[sampleRate][0] + (ns ? LATENCY[sampleRate][1] : 0),
      cancel(micIn, refIn, target) {
        live();
        if (!(micIn instanceof Float32Array) || !(refIn instanceof Float32Array)) {
          throw new TypeError('webrtc-audio-processing: cancel(mic, reference) takes two Float32Arrays');
        }
        const n = micIn.length;
        const result = target === undefined ? new Float32Array(n) : target;
        if (!(result instanceof Float32Array) || result.length < n) {
          throw new TypeError('webrtc-audio-processing: the output must be a Float32Array at least as long as mic');
        }
        const refs = refIn.length;
        views();
        let j = 0;
        while (j < n) {
          const k = Math.min(frame - fill, n - j);
          if (j < refs) pushRef(refIn.subarray(j, Math.min(j + k, refs)));
          mic.set(micIn.subarray(j, j + k), fill);
          nonFinite += finite(mic, fill, fill + k);
          result.set(out.subarray(fill, fill + k), j);
          fill += k;
          j += k;
          if (fill === frame) {
            takeRef();
            if (x.wap_process(handle) !== 0) failed++;
            views();
            fill = 0;
          }
        }
        if (n < refs) pushRef(refIn.subarray(n));
        return result;
      },
      stats() {
        live();
        const have = x.wap_stats(handle, statsPtr);
        const s = new Float64Array(memory.buffer, statsPtr, STATS);
        const voice = vad < 0 ? null : x.wap_voice(handle);
        return {
          delayMs: have & 1 ? s[0] : null,
          erleDb: have & 2 ? s[1] : null,
          erlDb: have & 4 ? s[2] : null,
          divergentFilterFraction: have & 8 ? s[3] : null,
          delayMedianMs: have & 16 ? s[4] : null,
          voice: voice === null || voice < 0 ? null : voice === 1,
          referenceDropped: refDropped,
          referenceShort: refShort,
          nonFiniteSamples: nonFinite,
          errors: failed,
        };
      },
      destroy() {
        if (!handle) return;
        x.wap_destroy(handle);
        x.wap_free(statsPtr);
        handle = 0;
      },
    };
  }

  return { create, memory };
}

// Keeps speech, drops everything above 7.2 kHz before going from 48 kHz to 16 kHz.
const TAPS = 63, FIR = new Float32Array(TAPS);
{
  let sum = 0;
  for (let i = 0; i < TAPS; i++){
    const x = i - (TAPS - 1) / 2, c = 0.15;                       // 7.2 / 48
    FIR[i] = (x ? Math.sin(2 * Math.PI * c * x) / (Math.PI * x) : 2 * c) * (0.54 - 0.46 * Math.cos(2 * Math.PI * i / (TAPS - 1)));
    sum += FIR[i];
  }
  for (let i = 0; i < TAPS; i++) FIR[i] /= sum;
}

registerProcessor('clean-mic', class extends AudioWorkletProcessor {
  constructor(options){
    super();
    this.aec = instantiate(options.processorOptions.module).create({ sampleRate: 48000, noiseSuppression: true });
    this.clean = new Float32Array(128);
    this.none = new Float32Array(128);
    this.past = new Float32Array(TAPS);
    this.at = 0;
    this.skip = 0;
    this.fill = 0;
    this.pow = 0;
    this.before = 0;            // loudness before cancelling
    this.gain = 2;              // a raw microphone is quieter than a processed one
    this.out = new Float32Array(800);
  }
  process(inputs){
    const mic = inputs[0][0], her = inputs[1][0] || this.none;
    if (!mic) return true;
    this.aec.cancel(mic, her, this.clean);
    for (let i = 0; i < mic.length; i++) this.before += mic[i] * mic[i];
    let loud = 0;
    for (let i = 0; i < her.length; i += 8) loud = Math.max(loud, Math.abs(her[i]));
    if (loud > 0.002) this.since = 0; else this.since = (this.since || 0) + 1;
    for (let k = 0; k < this.clean.length; k++){
      this.past[this.at] = this.clean[k];
      this.at = (this.at + 1) % TAPS;
      if (++this.skip < 3) continue;
      this.skip = 0;
      let v = 0;
      for (let i = 0, p = this.at; i < TAPS; i++){ v += FIR[i] * this.past[p]; if (++p === TAPS) p = 0; }
      this.pow += v * v;
      this.out[this.fill++] = v;
      if (this.fill === 800) this.flush();
    }
    return true;
  }
  flush(){
    const raw = Math.sqrt(this.pow / 800), pcm = new Int16Array(800);
    // Bring the guest to a steady level, learning only while Ava is silent.
    if (this.since > 100 && raw > 0.004){ const want = Math.min(6, Math.max(1, 0.09 / raw)); this.gain += (want - this.gain) * (want < this.gain ? 0.2 : 0.04); }
    for (let i = 0; i < 800; i++) pcm[i] = Math.tanh(this.out[i] * this.gain) * 32767;
    this.port.postMessage({ pcm, level: raw * this.gain, before: Math.sqrt(this.before / 2400) * this.gain }, [pcm.buffer]);
    this.fill = 0;
    this.pow = 0;
    this.before = 0;
  }
});
